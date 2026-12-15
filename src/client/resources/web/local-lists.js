const PINS = 'litweb.pins';
const TICKS = 'litweb.gathered';
export const MAX_PINS = 50;

const sourcePin = Symbol();
const localRows = new WeakSet();

export function shiftPins(notes, offset) {
  return notes.map((pin) => ({
    at: pin.at.map((value, axis) => value + offset[axis]),
    text: pin.text,
    [sourcePin]: pin,
  }));
}

function list(records, id) {
  return Array.isArray(records[id]) ? records[id] : [];
}

function queue(pending, id) {
  if (!pending.changes.has(id)) pending.changes.set(id, { actions: [] });
  return pending.changes.get(id);
}

function samePin(pin, original) {
  return pin.text === original.text && String(pin.at) === String(original.at);
}

function matchingRows(notes, original) {
  const rows = [];
  notes.forEach((pin, index) => {
    if (samePin(pin, original)) rows.push(index);
  });
  return rows;
}

function position(notes, index) {
  const rows = matchingRows(notes, notes[index]);
  return { occurrence: rows.indexOf(index), count: rows.length };
}

export function pinTarget(notes, index) {
  const pin = notes[index];
  return pin ? { at: pin.at, text: pin.text, ref: pin[sourcePin] ?? pin, ...position(notes, index) } : null;
}

export function pinIndex(notes, original) {
  const index = notes.findIndex((pin) => (pin[sourcePin] ?? pin) === original.ref);
  if (index >= 0 || localRows.has(original.ref)) return index;
  const rows = matchingRows(notes, original);
  const { count, occurrence } = original;
  if (rows.length < count) return -1;
  return rows[occurrence ?? 0] ?? -1;
}

function validPin(pin) {
  return (
    typeof pin?.text === 'string' && Array.isArray(pin.at) && pin.at.length === 3 && pin.at.every(Number.isInteger)
  );
}

function pinList(records, id) {
  return list(records, id).filter(validPin);
}

function groups(notes) {
  const rows = new Map();
  notes.forEach((pin, index) => {
    const key = `${pin.at}:${pin.text}`;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(index);
  });
  return rows;
}

function fileName(id) {
  return /^file:(.+):[a-f0-9]{64}$/s.exec(id)?.[1];
}

function sameNotes(a, b) {
  return a.length === b.length && a.every((pin, i) => samePin(pin, b[i]));
}

// A move appends a complete older record and removes its key in one write.
// Only a complete append to another file with the same name rules out that source.
function missingSources(previous, records, id) {
  const name = fileName(id);
  if (!name) return [];
  const sources = Object.keys(previous).filter(
    (key) => !records[key] && /^file:(.+):\d+:-?\d+$/s.exec(key)?.[1] === name,
  );
  if (!sources.length) return [];
  const others = Object.keys(records)
    .filter((key) => key !== id && fileName(key) === name)
    .map((key) => ({ saved: pinList(previous, key), current: pinList(records, key) }))
    .filter(({ saved, current }) => !sameNotes(saved, current));
  const missing = [];
  for (const from of sources) {
    const rows = pinList(previous, from);
    if (!rows.length) continue;
    const repeated = sources.some((key) => key !== from && sameNotes(rows, pinList(previous, key)));
    if (!repeated && others.some(({ saved, current }) => sameNotes([...saved, ...rows], current))) continue;
    // Keep the content for snapshot comparisons, but never reuse a reference
    // that another changed build can also claim.
    const disputed = (pin) => others.some(({ current }) => current.some((row) => samePin(row, pin)));
    missing.push({ from, rows: rows.map((pin) => (disputed(pin) ? { ...pin } : pin)) });
  }
  return missing;
}

// Verify whole snapshots. Every record must have exactly one disjoint match.
// A repeated row or the order in which moves were requested cannot prove identity.
function completeMoves(saved, sources, current) {
  if (saved.length + sources.reduce((n, rows) => n + rows.length, 0) !== current.length) return;
  if (!sameNotes(saved, current.slice(0, saved.length))) return;
  const result = saved.slice();
  for (const rows of sources) {
    const starts = matchingRows(current, rows[0]).filter((i) => sameNotes(rows, current.slice(i, i + rows.length)));
    if (starts.length !== 1 || rows.some((_, i) => result[starts[0] + i])) return;
    rows.forEach((row, i) => {
      result[starts[0] + i] = row;
    });
  }
  return result;
}

function refreshNotes(previous, records, id, current, changes, removed) {
  const saved = pinList(previous, id);
  const missing = missingSources(previous, records, id);
  const sources = missing.map(({ rows }) => rows);
  const original = [...saved, ...sources.flat()];
  // A disappearing record made up entirely of existing copies may have moved elsewhere.
  const singleMove =
    sources.length === 1 &&
    (changes.some(({ from }) => from === missing[0].from) ||
      sources[0].some((pin) => !saved.some((row) => samePin(pin, row))));
  if (!sources.length || singleMove) {
    if (sameNotes(original, current)) return original;
    // A unique, exact deletion explains the entire change, including any shifted rows.
    if (original.length === current.length + 1) {
      const without = (pin) => original.filter((row) => row !== pin);
      const matches = original.filter((pin) => sameNotes(without(pin), current));
      if (matches.length === 1) {
        removed.add(matches[0]);
        return without(matches[0]);
      }
    }
  }
  if (sources.length > 1) {
    const complete = completeMoves(saved, sources, current);
    if (complete) return complete;
  }

  // Outside a verified transition, reuse only independent, unique targets.
  const deleted = new Set(changes.filter((change) => !change.after).map((change) => change.before?.ref));
  const prior = groups(original);
  for (const [key, rows] of groups(current)) {
    const old = prior.get(key)?.map((i) => original[i]) ?? [];
    if (old.length === 1 && rows.length === 1) current[rows[0]] = old[0];
    else if (rows.length <= old.length && old.every((pin) => deleted.has(pin))) {
      rows.forEach((row, i) => {
        current[row] = old[i];
      });
      for (const pin of old) removed.add(pin);
    }
  }
  return current;
}

function reconcilePins(previous, records, pending) {
  const removed = new Set();
  for (const [id, rows] of Object.entries(records)) {
    if (!Array.isArray(rows)) continue;
    const notes = refreshNotes(
      previous,
      records,
      id,
      rows.filter(validPin),
      pending.changes.get(id)?.actions ?? [],
      removed,
    );
    for (const row of notes) localRows.add(row);
    let index = 0;
    records[id] = rows.length === notes.length ? notes : rows.map((row) => (validPin(row) ? notes[index++] : row));
  }
  for (const [id, build] of pending.changes) {
    if (!build.conflict && !withPins(records, id, pending, removed)) build.conflict = true;
  }
}

function applyPin(notes, { before, after, from, source }, records) {
  if (from) {
    if (!records[from]) return true; // A completed move is already reflected in the destination snapshot.
    if (!sameNotes(source, pinList(records, from))) return false;
    notes.push(...source);
  } else if (!before) notes.push(after);
  else {
    const index = notes.indexOf(before.ref);
    if (index < 0) return false;
    notes.splice(index, 1, ...(after ? [after] : []));
  }
  return true;
}

// The last local action owns the session snapshot. Reads may rebase safe
// actions onto fresher storage, but never replace that snapshot on conflict.
function queuePin(records, id, pending, action) {
  const local = withPins(records, id, pending);
  if (action.before && !action.before.ref) {
    const index = pinIndex(local, action.before);
    if (index < 0) return;
    action.before = pinTarget(local, index);
  }
  if (!applyPin(local, action, records)) return;
  const build = queue(pending, id);
  build.local = local;
  if (!build.conflict) build.actions.push(action);
}

function withPins(records, id, { changes, moving }, removed) {
  if (moving.has(id)) return [];
  const build = changes.get(id);
  if (build?.conflict) return build.local.slice();
  const notes = pinList(records, id);
  if (!build) return notes;
  const missing = new Set();
  for (const action of build.actions) {
    if (applyPin(notes, action, records)) continue;
    if (action.after || action.from) return null;
    missing.add(action);
  }
  for (const { before } of missing) {
    if (!removed?.has(before.ref) && notes.some((pin) => samePin(pin, before))) return null;
  }
  // A deletion already made in another window must never target a later addition.
  if (missing.size) build.actions = build.actions.filter((action) => !missing.has(action));
  return notes;
}

function reconcileTicks(previous, records, pending) {
  for (const [id, { actions: changes }] of pending.changes) {
    for (const move of changes) {
      if (!move.from || records[move.from] || !previous[move.from]) continue;
      const moved = new Set(list(previous, move.from));
      const gained = (key) => {
        const prior = new Set(list(previous, key));
        return list(records, key).some((item) => moved.has(item) && !prior.has(item));
      };
      if (!gained(id) && Object.keys(records).some((key) => fileName(key) === fileName(id) && gained(key))) continue;
      // Another window already merged the ticks. Earlier unticks must not undo that move.
      for (const change of changes) {
        if (change === move) break;
        if (!change.items) continue;
        for (const item of moved) if (change.items.get(item) === false) change.items.delete(item);
      }
    }
  }
}

function withTicks(records, id, { changes, moving }) {
  const result = new Set();
  if (moving.has(id)) return result;
  const add = (key) => {
    for (const item of list(records, key)) if (typeof item === 'string') result.add(item);
  };
  add(id);
  for (const { from, items } of changes.get(id)?.actions || []) {
    if (from) {
      add(from);
      continue;
    }
    for (const [item, on] of items) {
      if (on) result.add(item);
      else result.delete(item);
    }
  }
  return result;
}

export function localLists(warn, storage = () => localStorage) {
  const pins = { changes: new Map(), moving: new Set() };
  const ticks = { changes: new Map(), moving: new Set() };
  const last = { [PINS]: {}, [TICKS]: {} };
  const snapshots = {};
  let warning;
  const drafts = new Map();

  function parse(raw) {
    if (!raw) return {};
    let records;
    try {
      records = JSON.parse(raw);
    } catch {}
    return records && typeof records === 'object' && !Array.isArray(records) ? records : {};
  }

  function read(key) {
    const raw = storage().getItem(key);
    if (raw !== snapshots[key]) {
      const records = parse(raw);
      if (key === PINS) reconcilePins(last[key], records, pins);
      else if (ticks.moving.size) reconcileTicks(last[key], records, ticks);
      last[key] = records;
      snapshots[key] = raw;
    }
    return last[key];
  }

  function latest(key) {
    try {
      return read(key);
    } catch {
      return last[key];
    }
  }

  function flush(key, pending, apply) {
    if (!pending.changes.size) return;
    try {
      const records = { ...read(key) };
      const saved = [];
      const moved = [];
      for (const [id, { actions, conflict }] of pending.changes) {
        if (conflict) continue;
        const items = [...apply(records, id, pending)];
        if (key === PINS && items.length > MAX_PINS) continue;
        if (items.length) records[id] = items;
        else delete records[id];
        saved.push(id);
        for (const { from } of actions) if (from) moved.push(from);
      }
      if (!saved.length) return;
      for (const from of moved) delete records[from];
      const raw = JSON.stringify(records);
      storage().setItem(key, raw);
      snapshots[key] = raw;
      last[key] = records;
      for (const id of saved) pending.changes.delete(id);
      for (const from of moved) pending.moving.delete(from);
    } catch {}
  }

  function save() {
    flush(PINS, pins, withPins);
    flush(TICKS, ticks, withTicks);
    updateWarning();
  }

  function updateWarning() {
    if (drafts.size || pins.changes.size || ticks.changes.size) warning ??= warn();
    else {
      warning?.remove();
      warning = null;
    }
  }

  return {
    pins: (id) => withPins(latest(PINS), id, pins),
    heldDraft: (id) => drafts.get(id),
    holdDraft(id, draft) {
      if (draft) drafts.set(id, draft);
      else drafts.delete(id);
      updateWarning();
    },
    pinsForTransfer(id) {
      if (drafts.has(id)) return [];
      try {
        const records = read(PINS);
        return pins.changes.get(id)?.conflict ? [] : withPins(records, id, pins);
      } catch {
        if (pins.changes.get(id)?.conflict) return [];
        const pending = new Set(pins.changes.get(id)?.actions.map(({ after }) => after));
        return withPins(last[PINS], id, pins).filter((pin) => pending.has(pin));
      }
    },
    changePin(id, before, after) {
      if ((before || after) && before?.text !== after?.text) {
        const next = after && { at: before?.at ?? after.at, text: after.text };
        if (next) localRows.add(next);
        queuePin(before?.ref ? last[PINS] : latest(PINS), id, pins, { before, after: next });
      }
      save();
    },
    gathered: (id) => withTicks(latest(TICKS), id, ticks),
    setGathered(id, item, on) {
      const changes = queue(ticks, id).actions;
      if (!changes.at(-1)?.items) changes.push({ items: new Map() });
      changes.at(-1).items.set(item, on);
      save();
    },
    move(from, to) {
      const records = latest(PINS);
      const source = withPins(records, from, pins);
      if (source.length) {
        pins.moving.add(from);
        queuePin(records, to, pins, { from, source });
      }
      if (withTicks(latest(TICKS), from, ticks).size) {
        ticks.moving.add(from);
        queue(ticks, to).actions.push({ from });
      }
      save();
    },
  };
}

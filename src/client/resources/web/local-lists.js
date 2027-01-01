const PINS = 'litweb.pins';
const TICKS = 'litweb.gathered';
export const MAX_PINS = 50;

const sourcePin = Symbol();
const localRows = new WeakMap(); // storage ID, or null for an unidentified local row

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
  if (!pin) return null;
  const ref = pin[sourcePin] ?? pin;
  const target = { at: pin.at, text: pin.text, ref };
  return localRows.has(ref) ? target : { ...target, ...position(notes, index) };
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

function publicPin({ at, text }) {
  return { at: [...at], text };
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// A row reference denotes one version of one local note. Reuse it across
// changes only for a unique ID with the same coordinates and text, even on moves.
function reconcilePins(previous, rawPrevious, records, pending) {
  const known = new Map();
  const missingFiles = new Set();
  const seen = new Set();
  const duplicates = new Set();
  for (const key of Object.keys(previous)) {
    const file = /^file:(.+):\d+:-?\d+$/s.exec(key);
    if (file && !records[key]) missingFiles.add(file[1]);
    for (const row of pinList(previous, key)) {
      const id = localRows.get(row);
      if (id) known.set(id, row);
    }
  }
  for (const key of Object.keys(records)) {
    for (const { localId } of pinList(records, key)) {
      if (seen.has(localId)) duplicates.add(localId);
      seen.add(localId);
    }
  }
  for (const key of Object.keys(records)) {
    // An old tab can move an identical replacement into a file. A vanished
    // source invalidates unidentified rows in that file family, even at equal content.
    const file = /^file:(.+):[a-f0-9]{64}$/s.exec(key);
    const unchanged = !missingFiles.has(file?.[1]) && JSON.stringify(records[key]) === JSON.stringify(rawPrevious[key]);
    const prior = pinList(previous, key);
    records[key] = pinList(records, key).map((pin, i) => {
      const id = pin.localId;
      const unique = typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) && !duplicates.has(id);
      const old = unique ? known.get(id) : null;
      if (old && samePin(old, pin)) return old;
      if (!unique && unchanged && !localRows.get(prior[i])) return prior[i];
      const row = publicPin(pin);
      localRows.set(row, unique ? id : null);
      return row;
    });
  }
  for (const [id, build] of pending.changes) {
    if (!build.conflict && !withPins(records, id, pending)) build.conflict = true;
  }
}

function applyPin(notes, { before, after, from, source }, records) {
  if (from) {
    if (!records[from]) return source.every((pin) => localRows.get(pin));
    const current = pinList(records, from);
    if (source.length !== current.length || source.some((row, i) => row !== current[i])) return false;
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
    const rows = matchingRows(local, action.before);
    if (rows.length !== 1) return;
    action.before = pinTarget(local, rows[0]);
  }
  if (action.after) localRows.set(action.after, localRows.get(action.before?.ref) ?? null);
  if (!applyPin(local, action, records)) return;
  const build = queue(pending, id);
  build.local = local;
  if (!build.conflict) build.actions.push(action);
}

function withPins(records, id, { changes, moving }) {
  if (moving.has(id)) return [];
  const build = changes.get(id);
  if (build?.conflict) return build.local.slice();
  const notes = pinList(records, id);
  if (!build) return notes;
  const completed = new Set();
  for (const action of build.actions) {
    if (applyPin(notes, action, records)) continue;
    if (action.after || action.from) return null;
    // Only an identified deletion can be confirmed by absence. An older
    // writer may have stripped an ID, or edited the target in place.
    const target = localRows.get(action.before.ref);
    if (!target || list(records, id).some((pin) => !localRows.get(pin) || localRows.get(pin) === target)) return null;
    completed.add(action);
  }
  if (completed.size) build.actions = build.actions.filter((action) => !completed.has(action));
  return notes;
}

// Once another window completes a move, retire the actions it superseded.
// A later change to one moved item must not revive an earlier untick of another.
function reconcileTicks(records, { changes, moving }) {
  for (const [id, { actions }] of changes) {
    const saved = new Set(list(records, id));
    const resolved = new Set();
    for (let i = actions.length - 1; i >= 0; i--) {
      const { items, from, source } = actions[i];
      if (items) {
        for (const item of resolved) items.delete(item);
      } else if (!records[from] && source.every((item) => saved.has(item))) {
        for (const item of source) resolved.add(item);
        moving.delete(from);
        actions.splice(i, 1);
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

const confirmation = (item, group) => `sponge|${item}|${group.total}|${group.sources}`;

// A qualified mark alone may cover only part of a combined row. Even both old
// marks can fall short when a bare cell now needs more items (e.g. a double slab).
export function materialChecked(ticks, item, legacy, group) {
  const checked = ticks.has(item) || ticks.has(legacy);
  if (!group || (!group.qualified && checked)) return checked;
  if (group.recheck && (!checked || !ticks.has(confirmation(item, group)))) return false;
  if (group.qualified && !checked) return false;
  for (const n of group.aliases) if (!ticks.has(`block|${n}`) && !ticks.has(n)) return false;
  return true;
}

export function localLists(warn, storage = () => localStorage) {
  const pins = { changes: new Map(), moving: new Set() };
  const ticks = { changes: new Map(), moving: new Set() };
  const last = { [PINS]: {}, [TICKS]: {} };
  const snapshots = {};
  const drafts = new Map();
  let warning;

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
      if (key === PINS) reconcilePins(last[key], parse(snapshots[key]), records, pins);
      else reconcileTicks(records, ticks);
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
      // Assign IDs only to the records being saved and trust them only after setItem succeeds.
      const output = key === PINS ? parse(snapshots[key]) : records;
      const assigned = new Map();
      if (key === PINS) {
        for (const id of saved) {
          if (!records[id]) delete output[id];
          else
            output[id] = records[id].map((pin) => {
              const localId = localRows.get(pin) ?? newId();
              assigned.set(pin, localId);
              return { ...publicPin(pin), localId };
            });
        }
      }
      for (const from of moved) {
        delete records[from];
        delete output[from];
      }
      const raw = JSON.stringify(output);
      storage().setItem(key, raw);
      for (const [pin, localId] of assigned) localRows.set(pin, localId);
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

  function hasPending() {
    return drafts.size > 0 || pins.changes.size > 0 || ticks.changes.size > 0;
  }

  function updateWarning() {
    if (hasPending()) warning ??= warn();
    else {
      warning?.remove();
      warning = null;
    }
  }

  return {
    hasPending,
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
        return pins.changes.get(id)?.conflict ? [] : withPins(records, id, pins).map(publicPin);
      } catch {
        if (pins.changes.get(id)?.conflict) return [];
        const pending = new Set(pins.changes.get(id)?.actions.map(({ after }) => after));
        return withPins(last[PINS], id, pins)
          .filter((pin) => pending.has(pin))
          .map(publicPin);
      }
    },
    changePin(id, before, after) {
      if ((before || after) && before?.text !== after?.text) {
        const next = after && { at: before?.at ?? after.at, text: after.text };
        queuePin(before?.ref ? last[PINS] : latest(PINS), id, pins, { before, after: next });
      }
      save();
    },
    gathered: (id) => withTicks(latest(TICKS), id, ticks),
    // A successful read of an empty store leaves a null snapshot.
    hasReadTicks: () => Object.hasOwn(snapshots, TICKS),
    setGathered(id, item, on, legacy, group) {
      const changes = queue(ticks, id).actions;
      if (!changes.at(-1)?.items) changes.push({ items: new Map() });
      const { items } = changes.at(-1);
      items.set(item, on);
      if (!on && legacy) items.set(legacy, false);
      if (on && group?.qualified && group.recheck) items.set(confirmation(item, group), true);
      // Clearing the row also clears confirmations made with another table.
      if (!on && group) {
        for (const key of withTicks(latest(TICKS), id, ticks)) {
          if (key.startsWith(`sponge|${item}|`)) items.set(key, false);
        }
      }
      for (const n of group?.aliases ?? []) {
        items.set(`block|${n}`, on);
        if (!on) items.set(n, false);
      }
      save();
    },
    move(from, to) {
      const records = latest(PINS);
      const source = withPins(records, from, pins);
      if (source.length) {
        pins.moving.add(from);
        queuePin(records, to, pins, { from, source });
      }
      const items = [...withTicks(latest(TICKS), from, ticks)];
      if (items.length) {
        ticks.moving.add(from);
        queue(ticks, to).actions.push({ from, source: items });
      }
      save();
    },
  };
}

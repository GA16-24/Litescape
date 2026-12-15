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
  if (!pending.changes.has(id)) pending.changes.set(id, []);
  return pending.changes.get(id);
}

function queueMove(pending, from, to) {
  pending.moving.add(from);
  queue(pending, to).push({ from });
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

function pinKey(pin) {
  return `${pin.at}:${pin.text}`;
}

function groups(notes) {
  const rows = new Map();
  notes.forEach((pin, index) => {
    if (!validPin(pin)) return;
    const key = pinKey(pin);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(index);
  });
  return rows;
}

// A null entry means more than one build gained this note.
function gains(previous, records) {
  const result = new Map();
  for (const [id, notes] of Object.entries(records)) {
    if (!Array.isArray(notes)) continue;
    const prior = groups(list(previous, id));
    for (const [key, rows] of groups(notes)) {
      const index = rows[prior.get(key)?.length ?? 0];
      if (index !== undefined) result.set(key, result.has(key) ? null : { id, index });
    }
  }
  return result;
}

// Another window can finish several moves and edit their results before our next read.
// Notes unique to one source and destination identify the move even when other notes repeat.
function includeCompletedMoves(previous, records, pending, uncertain, unassigned) {
  if (!pending.changes.size || !Object.keys(previous).some((id) => !records[id])) return previous;
  const gained = gains(previous, records);
  const lost = gains(records, previous);
  const requested = new Map();
  for (const [id, changes] of pending.changes) {
    for (const { from } of changes) if (from && !records[from]) requested.set(from, id);
  }
  // A destination can also receive records moved only by the other window.
  // Restore their observed order before comparing duplicate occurrences.
  const arrivals = new Map([...pending.changes.keys()].map((id) => [id, []]));
  for (const from of new Set([...requested.keys(), ...Object.keys(previous)])) {
    if (records[from] || !previous[from]) continue;
    const moved = list(previous, from).filter(validPin);
    const targets = new Map();
    for (const pin of moved) {
      const key = pinKey(pin);
      const target = gained.get(key);
      if (target && lost.get(key)?.id === from) targets.set(target.id, target.index);
    }
    const confirmed = targets.size === 1 ? targets.keys().next().value : null;
    const id = confirmed ?? requested.get(from);
    if (id === undefined) {
      // A vanished record could have replaced an identical note without changing its count.
      for (const pin of moved) unassigned.add(pinKey(pin));
    }
    if (!arrivals.has(id)) continue;
    const rows = moved.filter((pin) => {
      if (confirmed) return true;
      const key = pinKey(pin);
      if (gained.get(key) === null) uncertain.add(pin);
      return !gained.has(key) || gained.get(key)?.id === id;
    });
    if (rows.length) arrivals.get(id).push({ rows, index: targets.get(id) });
  }
  const combined = { ...previous };
  for (const [id, moves] of arrivals) {
    if (moves.every((move) => move.index !== undefined)) moves.sort((a, b) => a.index - b.index);
    else if (moves.length > 1) {
      // The order requested here need not be the order saved by another window.
      for (const { rows } of moves) for (const pin of rows) uncertain.add(pin);
    }
    combined[id] = [...list(previous, id), ...moves.flatMap((move) => move.rows)];
  }
  return combined;
}

// When copies disappeared, a survivor is identifiable if matching the remaining
// notes in order from either end gives the same original row.
function survivingRows(prior, current) {
  const candidates = [];
  for (const [key, rows] of current) {
    const old = prior.get(key);
    if (!old || rows.length > old.length) continue;
    for (const row of rows) candidates[row] = old;
  }
  const matches = [];
  let left = -1;
  for (const [index, rows] of candidates.entries()) {
    if (!rows) continue;
    const row = rows.find((i) => i > left);
    if (row === undefined) return [];
    matches[index] = row;
    left = row;
  }
  let right = Infinity;
  for (let index = candidates.length - 1; index >= 0; index--) {
    if (!candidates[index]) continue;
    right = candidates[index].findLast((i) => i < right);
    if (right !== matches[index]) matches[index] = undefined;
  }
  return matches;
}

function reconcilePins(previous, records, pending) {
  const uncertain = new Set();
  const unassigned = new Set();
  const combined = includeCompletedMoves(previous, records, pending, uncertain, unassigned);
  const deleted = new Set();
  for (const changes of pending.changes.values()) {
    for (const { before, after } of changes) if (before && !after) deleted.add(before.ref);
  }
  for (const [id, notes] of Object.entries(records)) {
    if (!Array.isArray(notes)) continue;
    const original = list(combined, id);
    const prior = groups(original);
    const current = groups(notes);
    let survivors;
    for (const [key, rows] of current) {
      const old = prior.get(key) || [];
      let matches = old;
      if (rows.length > old.length || unassigned.has(key)) matches = [];
      else if (old.every((index) => deleted.has(original[index]))) {
        // Every original copy was deleted here, so which one survived elsewhere is immaterial.
        for (const i of old) uncertain.delete(original[i]);
      } else if (old.length > 1 && old.some((i) => uncertain.has(original[i]))) matches = [];
      else if (rows.length < old.length) {
        survivors ??= survivingRows(prior, current);
        matches = rows.map((index) => survivors[index]);
      }
      if (!matches.length || matches.includes(undefined)) {
        for (const i of old) uncertain.add(original[i]);
      }
      rows.forEach((index, occurrence) => {
        const row = matches[occurrence];
        if (row !== undefined) notes[index] = original[row];
        else localRows.add(notes[index]);
      });
    }
  }
  // Keep an unresolved build local for this session. Never commit or transfer a guess.
  for (const id of pending.changes.keys()) {
    if (pending.conflicts.has(id) || withPins(records, id, pending, uncertain)) continue;
    pending.conflicts.set(id, withPins(previous, id, pending));
    pending.changes.set(id, []);
  }
}

function withPins(records, id, { changes, moving, conflicts }, uncertain) {
  if (moving.has(id)) return [];
  const notes = (conflicts.get(id) ?? list(records, id)).filter(validPin);
  for (const { before, after, from } of changes.get(id) || []) {
    if (from) {
      notes.push(...list(records, from).filter(validPin));
      continue;
    }
    const index = before ? pinIndex(notes, before) : -1;
    if (index >= 0) notes.splice(index, 1, ...(after ? [after] : []));
    else if (uncertain && before?.ref && (after || uncertain.has(before.ref))) return null;
    else if (after) notes.push(after);
  }
  return notes;
}

function reconcileTicks(previous, records, pending) {
  for (const [id, changes] of pending.changes) {
    for (const move of changes) {
      if (!move.from || records[move.from] || !previous[move.from]) continue;
      const moved = new Set(list(previous, move.from));
      const gained = (key) => {
        const prior = new Set(list(previous, key));
        return list(records, key).some((item) => moved.has(item) && !prior.has(item));
      };
      if (!gained(id) && Object.keys(records).some(gained)) continue;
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
  for (const { from, items } of changes.get(id) || []) {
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
  const pins = { changes: new Map(), moving: new Set(), conflicts: new Map() };
  const ticks = { changes: new Map(), moving: new Set() };
  const last = { [PINS]: {}, [TICKS]: {} };
  const snapshots = {};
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
      for (const [id, changes] of pending.changes) {
        if (pending.conflicts?.has(id)) continue;
        const items = [...apply(records, id, pending)];
        if (key === PINS && items.length > MAX_PINS) continue;
        if (items.length) records[id] = items;
        else delete records[id];
        saved.push(id);
        for (const { from } of changes) if (from) moved.push(from);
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
    if (pins.changes.size || ticks.changes.size) warning ??= warn();
    else {
      warning?.remove();
      warning = null;
    }
  }

  return {
    pins: (id) => withPins(latest(PINS), id, pins),
    pinsForTransfer(id) {
      try {
        const records = read(PINS);
        return pins.conflicts.has(id) ? [] : withPins(records, id, pins);
      } catch {
        if (pins.conflicts.has(id)) return [];
        const pending = new Set(pins.changes.get(id)?.map(({ after }) => after));
        return withPins(last[PINS], id, pins).filter((pin) => pending.has(pin));
      }
    },
    changePin(id, before, after) {
      if (!before || !after || before.text !== after.text) {
        const next = after && { at: before?.at ?? after.at, text: after.text };
        if (next) localRows.add(next);
        queue(pins, id).push({ before, after: next });
      }
      save();
    },
    gathered: (id) => withTicks(latest(TICKS), id, ticks),
    setGathered(id, item, on) {
      const changes = queue(ticks, id);
      if (!changes.at(-1)?.items) changes.push({ items: new Map() });
      changes.at(-1).items.set(item, on);
      save();
    },
    move(from, to) {
      if (withPins(latest(PINS), from, pins).length) queueMove(pins, from, to);
      if (withTicks(latest(TICKS), from, ticks).size) queueMove(ticks, from, to);
      save();
    },
  };
}

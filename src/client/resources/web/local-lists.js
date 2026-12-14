const PINS = 'litweb.pins';
const TICKS = 'litweb.gathered';
export const MAX_PINS = 50;

const sourcePin = Symbol();

export function shiftPins(notes, offset) {
  return notes.map((pin) => ({
    at: pin.at.map((value, axis) => value + offset[axis]),
    text: pin.text,
    [sourcePin]: pin,
  }));
}

function list(records, id, moves) {
  if (moves.has(id)) return [];
  const items = (key) => (Array.isArray(records[key]) ? records[key] : []);
  const result = [...items(id)];
  for (const [from, to] of moves) {
    if (to === id) result.push(...items(from));
  }
  return result;
}

function matchingRows(notes, original) {
  const rows = [];
  notes.forEach((pin, index) => {
    if (pin.text === original.text && String(pin.at) === String(original.at)) rows.push(index);
  });
  return rows;
}

export function pinTarget(notes, index) {
  const pin = notes[index];
  if (!pin) return null;
  const rows = matchingRows(notes, pin);
  return {
    at: pin.at,
    text: pin.text,
    ref: pin[sourcePin] ?? pin,
    occurrence: rows.indexOf(index),
    count: rows.length,
  };
}

export function pinIndex(notes, original) {
  const pending = notes.findIndex((pin) => (pin[sourcePin] ?? pin) === original.ref);
  if (pending >= 0) return pending;
  const rows = matchingRows(notes, original);
  if (rows.length < original.count) return -1;
  return rows[original.occurrence ?? 0] ?? -1;
}

function withPins(records, id, { changes, moves }) {
  const notes = list(records, id, moves).filter(
    (pin) =>
      typeof pin?.text === 'string' && Array.isArray(pin.at) && pin.at.length === 3 && pin.at.every(Number.isInteger),
  );
  for (const { before, after } of changes.get(id) || []) {
    const index = before ? pinIndex(notes, before) : -1;
    if (index >= 0) notes.splice(index, 1, ...(after ? [after] : []));
    else if (after) notes.push(after);
  }
  return notes;
}

function withTicks(records, id, { changes, moves }) {
  const result = new Set(list(records, id, moves).filter((item) => typeof item === 'string'));
  for (const [item, on] of changes.get(id) || []) {
    if (on) result.add(item);
    else result.delete(item);
  }
  return result;
}

export function localLists(warn, storage = () => localStorage) {
  const pins = { changes: new Map(), moves: new Map() };
  const ticks = { changes: new Map(), moves: new Map() };
  const unsaved = ({ changes, moves }) => changes.size || moves.size;
  const last = {};
  let warning;

  function read(key) {
    const raw = storage().getItem(key);
    let records;
    try {
      records = JSON.parse(raw);
    } catch {}
    last[key] = records && typeof records === 'object' && !Array.isArray(records) ? records : {};
    return last[key];
  }

  function latest(key) {
    try {
      return read(key);
    } catch {
      return last[key] || {};
    }
  }

  function flush(key, pending, apply) {
    if (!unsaved(pending)) return;
    try {
      const records = { ...read(key) };
      const saved = new Set();
      for (const id of new Set([...pending.changes.keys(), ...pending.moves.values()])) {
        const items = [...apply(records, id, pending)];
        if (key === PINS && items.length > MAX_PINS) continue;
        if (items.length) records[id] = items;
        else delete records[id];
        saved.add(id);
      }
      if (!saved.size) return;
      for (const [from, to] of pending.moves) if (saved.has(to)) delete records[from];
      storage().setItem(key, JSON.stringify(records));
      last[key] = records;
      for (const id of saved) pending.changes.delete(id);
      for (const [from, to] of pending.moves) if (saved.has(to)) pending.moves.delete(from);
    } catch {}
  }

  function save() {
    flush(PINS, pins, withPins);
    flush(TICKS, ticks, withTicks);
    if (unsaved(pins) || unsaved(ticks)) warning ??= warn();
    else {
      warning?.remove();
      warning = null;
    }
  }

  return {
    pins: (id) => withPins(latest(PINS), id, pins),
    pinsForTransfer(id) {
      try {
        return withPins(read(PINS), id, pins);
      } catch {
        const pending = new Set(pins.changes.get(id)?.map(({ after }) => after));
        return withPins(last[PINS] || {}, id, pins).filter((pin) => pending.has(pin));
      }
    },
    changePin(id, before, after) {
      if (!pins.changes.has(id)) pins.changes.set(id, []);
      pins.changes.get(id).push({ before, after });
      save();
    },
    gathered: (id) => withTicks(latest(TICKS), id, ticks),
    setGathered(id, item, on) {
      if (!ticks.changes.has(id)) ticks.changes.set(id, new Map());
      ticks.changes.get(id).set(item, on);
      save();
    },
    move(from, to) {
      if (withPins(latest(PINS), from, pins).length) pins.moves.set(from, to);
      if (withTicks(latest(TICKS), from, ticks).size) ticks.moves.set(from, to);
      save();
    },
  };
}

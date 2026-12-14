const PINS = 'litweb.pins';
const TICKS = 'litweb.gathered';
export const MAX_PINS = 50;

function list(records, id) {
  return Array.isArray(records[id]) ? records[id] : [];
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
  return { at: pin.at, text: pin.text, ref: pin, occurrence: rows.indexOf(index), count: rows.length };
}

export function pinIndex(notes, original) {
  const pending = notes.indexOf(original.ref);
  if (pending >= 0) return pending;
  const rows = matchingRows(notes, original);
  if (rows.length < original.count) return -1;
  return rows[original.occurrence ?? 0] ?? -1;
}

function withPins(records, id, changes) {
  const notes = list(records, id).filter(
    (pin) =>
      typeof pin?.text === 'string' && Array.isArray(pin.at) && pin.at.length === 3 && pin.at.every(Number.isInteger),
  );
  for (const { before, after } of changes || []) {
    const index = before ? pinIndex(notes, before) : -1;
    if (index >= 0) notes.splice(index, 1, ...(after ? [after] : []));
    else if (after) notes.push(after);
  }
  return notes;
}

function withTicks(records, id, changes) {
  const result = new Set(list(records, id).filter((item) => typeof item === 'string'));
  for (const [item, on] of changes || []) {
    if (on) result.add(item);
    else result.delete(item);
  }
  return result;
}

export function localLists(warn, storage = () => localStorage) {
  const pins = new Map();
  const ticks = new Map();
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
    if (!pending.size) return;
    try {
      const records = { ...read(key) };
      const saved = [];
      for (const [id, change] of pending) {
        const items = [...apply(records, id, change)];
        if (key === PINS && items.length > MAX_PINS) continue;
        if (items.length) records[id] = items;
        else delete records[id];
        saved.push(id);
      }
      if (!saved.length) return;
      storage().setItem(key, JSON.stringify(records));
      last[key] = records;
      for (const id of saved) pending.delete(id);
    } catch {}
  }

  function save() {
    flush(PINS, pins, withPins);
    flush(TICKS, ticks, withTicks);
    if (pins.size || ticks.size) warning ??= warn();
    else {
      warning?.remove();
      warning = null;
    }
  }

  return {
    pins: (id) => withPins(latest(PINS), id, pins.get(id)),
    pinsForTransfer(id) {
      const changes = pins.get(id);
      try {
        return withPins(read(PINS), id, changes);
      } catch {
        const pending = new Set(changes?.map(({ after }) => after));
        return withPins(last[PINS] || {}, id, changes).filter((pin) => pending.has(pin));
      }
    },
    changePin(id, before, after) {
      if (!pins.has(id)) pins.set(id, []);
      pins.get(id).push({ before, after });
      save();
    },
    gathered: (id) => withTicks(latest(TICKS), id, ticks.get(id)),
    setGathered(id, item, on) {
      if (!ticks.has(id)) ticks.set(id, new Map());
      ticks.get(id).set(item, on);
      save();
    },
  };
}

const PINS = 'litweb.pins';
const TICKS = 'litweb.gathered';

function list(records, id) {
  return Array.isArray(records[id]) ? records[id] : [];
}

function withPins(records, id, changes) {
  const notes = list(records, id).filter(
    (pin) =>
      typeof pin?.text === 'string' && Array.isArray(pin.at) && pin.at.length === 3 && pin.at.every(Number.isInteger),
  );
  for (const { before, after } of changes || []) {
    const index = before
      ? notes.findIndex((pin) => pin.text === before.text && String(pin.at) === String(before.at))
      : -1;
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
      for (const [id, change] of pending) {
        const items = [...apply(records, id, change)];
        if (items.length) records[id] = items;
        else delete records[id];
      }
      storage().setItem(key, JSON.stringify(records));
      last[key] = records;
      pending.clear();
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

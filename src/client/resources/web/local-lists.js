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

function groups(notes) {
  const rows = new Map();
  notes.forEach((pin, index) => {
    if (!validPin(pin)) return;
    const key = `${pin.at}:${pin.text}`;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(index);
  });
  return rows;
}

function reconcilePins(previous, records, pending) {
  const replaced = new Set();
  for (const changes of pending.changes.values()) {
    for (const { before } of changes) if (before) replaced.add(before.ref);
  }
  // If a duplicate disappeared, reuse row references only when every original is being
  // removed or replaced. Then it doesn't matter which copy survived, even across a move.
  const allReplaced = (id, rows) => rows.every((index) => replaced.has(previous[id][index]));
  const sources = new Map();
  for (const from of pending.moving) {
    if (records[from]) continue;
    for (const [key, rows] of groups(list(previous, from))) {
      sources.set(key, sources.has(key) ? null : { from, rows });
    }
  }
  const additions = new Map();
  for (const [id, notes] of Object.entries(records)) {
    if (!Array.isArray(notes)) continue;
    const prior = groups(list(previous, id));
    for (const [key, rows] of groups(notes)) {
      const old = prior.get(key) || [];
      if (sources.get(key) && rows.length > old.length)
        additions.set(key, additions.has(key) ? null : { id, rows: rows.slice(old.length) });
      const reuse = old.length <= rows.length || allReplaced(id, old);
      rows.forEach((index, occurrence) => {
        if (reuse && occurrence < old.length) notes[index] = previous[id][old[occurrence]];
        else localRows.add(notes[index]);
      });
    }
  }
  // Another window can finish the same move. Only reuse rows with one possible source and destination.
  for (const [key, added] of additions) {
    const source = sources.get(key);
    if (!added || added.rows.length > source.rows.length) continue;
    if (added.rows.length < source.rows.length && !allReplaced(source.from, source.rows)) continue;
    if (!pending.changes.get(added.id)?.some(({ from }) => from === source.from)) continue;
    added.rows.forEach((index, occurrence) => {
      records[added.id][index] = previous[source.from][source.rows[occurrence]];
    });
  }
}

function withPins(records, id, { changes, moving }) {
  if (moving.has(id)) return [];
  const notes = list(records, id).filter(validPin);
  for (const { before, after, from } of changes.get(id) || []) {
    if (from) {
      notes.push(...list(records, from).filter(validPin));
      continue;
    }
    const index = before ? pinIndex(notes, before) : -1;
    if (index >= 0) notes.splice(index, 1, ...(after ? [after] : []));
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
  const pins = { changes: new Map(), moving: new Set() };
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
        return withPins(read(PINS), id, pins);
      } catch {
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

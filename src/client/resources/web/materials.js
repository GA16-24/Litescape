// Older ticks stored only an ID. Give each to the first matching row in the full list, before filtering or sorting.
export function materialTickKeys({ mats, emats, cmats }) {
  const seen = new Set();
  const legacy = new Map();
  function assign(row, category, id) {
    row.tick = `${category}|${id}`;
    if (!row.total || seen.has(id) || id.includes('|') || /^pin:-?\d+,-?\d+,-?\d+$/.test(id)) return;
    seen.add(id);
    legacy.set(row.tick, id);
  }
  for (const row of mats) assign(row, 'block', row.n);
  for (const row of emats) assign(row, 'entity', row.id);
  for (const row of cmats) assign(row, 'container', row.id);
  return legacy;
}

const canonical = (id) => (typeof id === 'string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id) ? id : null);

export function materialsJson(data, { checked, hideItems, raw }) {
  const rows = [];
  function add(category, block, item, quantity, remaining = null) {
    const blockId = canonical(block);
    const itemId = canonical(item);
    rows.push({ category, blockId, itemId, quantity, remaining });
  }
  const noItem = new Set(data.unknown);
  for (const mat of data.mats) if (mat.item === 'minecraft:air') noItem.add(mat.n);
  if (raw) {
    for (const [id, quantity] of raw.raw) {
      if (noItem.has(id)) add('raw', id, null, quantity);
      else add('raw', null, id, quantity);
    }
    for (const [id, quantity] of raw.left) add('leftover', null, id, quantity);
  } else {
    for (const mat of data.mats) {
      if (!mat.total) continue;
      const item = noItem.has(mat.n) ? null : mat.item;
      add('block', mat.n, item, mat.total, checked && !mat.unverified ? mat.left : null);
    }
    if (!hideItems) {
      for (const mat of data.emats) add('entity', null, mat.id, mat.total);
      for (const mat of data.cmats) add('container', null, mat.item, mat.total);
    }
  }
  const key = (row) => `${row.category}:${row.blockId ?? row.itemId}`;
  rows.sort((first, second) =>
    key(first) < key(second) ? -1 : key(first) > key(second) ? 1 : first.quantity - second.quantity,
  );
  return JSON.stringify({ version: 1, mode: raw ? 'raw' : 'blocks', rows }, null, 2);
}

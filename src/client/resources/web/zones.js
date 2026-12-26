import { eachBlock } from './sections.js';
import { isProblem, placedItems } from './walk.js';

export function zoneBounds(values, size) {
  if (values.length !== 6 || Array.from(values).some((v, i) => !Number.isInteger(v) || v < 0 || v >= size[i % 3]))
    return null;
  const pair = (fn) => size.map((_, i) => fn(values[i], values[i + 3]));
  return { min: pair(Math.min), max: pair(Math.max) };
}

// A captured margin shifts both the status indices and the scene relative to the schematic.
export function sceneBounds(zone, share, view) {
  const shift = (corner) => corner.map((v, i) => v + share.origin[i] - view.origin[i]);
  return { min: shift(zone.min), max: shift(zone.max) };
}

export function crewOptions(share, api, editing) {
  const names = new Map([[share.owner, share.ownerName]]);
  if (share.access === 'players') for (const [id, name] of Object.entries(share.players || {})) names.set(id, name);
  if (share.access === 'everyone') {
    for (const player of api.online || []) names.set(player.uuid, player.name);
    names.set(api.me.uuid, api.player);
    const zone = share.zones.find((z) => z.id === editing);
    for (const id of zone?.crew || []) if (!names.has(id)) names.set(id, share.contributors?.[id]?.name || id);
  }
  return names;
}

// Keep the whole-build material rows, claims and inventory allocations independent of focus.
export function zoneReport(data, status, shortfalls, { min, max }) {
  const counts = Array(9).fill(0),
    remaining = new Map(),
    walk = [];
  eachBlock(data.sec, (i, p, _slot, x, y, z) => {
    if (x < min[0] || x > max[0] || y < min[1] || y > max[1] || z < min[2] || z > max[2]) return;
    const entry = data.palette[p];
    if (!entry || entry.air || entry.t) return;
    const state = status[i] || 5;
    counts[state]++;
    if (isProblem(state)) walk.push(i);
    const amount = data.itemAmount(p, x, y, z);
    const left = amount - placedItems(state, amount, shortfalls?.[i]);
    if (left) remaining.set(entry.mid, (remaining.get(entry.mid) || 0) + left);
  });
  return { counts, remaining: [...remaining].sort((a, b) => b[1] - a[1]), walk: Uint32Array.from(walk).sort() };
}

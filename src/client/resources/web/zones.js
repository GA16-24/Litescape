import { blockXYZ } from './sections.js';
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
  const counts = Array(9).fill(0);
  const remaining = new Map();
  const [width, , depth] = data.sec.size;
  const [x0, y0, z0] = min,
    [x1, y1, z1] = max;
  // Dense status order keeps Next problem bottom-up without sorting or scanning the rest of the share.
  const rows = (visit) => {
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) {
        const start = (y * depth + z) * width;
        for (let x = x0; x <= x1; x++) visit(start + x, x, y, z);
      }
  };
  const block = (x, y, z) => {
    const p = blockXYZ(data.sec, x, y, z);
    const entry = data.palette[p];
    return entry && !entry.air && !entry.t ? p : 0;
  };
  let problems = 0;
  rows((i, x, y, z) => {
    const p = block(x, y, z);
    if (!p) return;
    const entry = data.palette[p];
    const state = status[i] || 5;
    counts[state]++;
    if (isProblem(state)) problems++;
    const amount = data.itemAmount(p, x, y, z);
    const left = amount - placedItems(state, amount, shortfalls?.[i]);
    if (left) remaining.set(entry.mid, (remaining.get(entry.mid) || 0) + left);
  });
  const walk = new Uint32Array(problems);
  let next = 0;
  if (problems)
    rows((i, x, y, z) => {
      if (isProblem(status[i]) && block(x, y, z)) walk[next++] = i;
    });
  return { counts, remaining: [...remaining].sort((a, b) => b[1] - a[1]), walk };
}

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
  if ((share.access ?? 'everyone') === 'everyone') {
    for (const player of api.online || []) names.set(player.uuid, player.name);
    names.set(api.me.uuid, api.player);
    const zone = share.zones.find((z) => z.id === editing);
    for (const id of zone?.crew || []) if (!names.has(id)) names.set(id, share.contributors?.[id]?.name || id);
  }
  return names;
}

// The server projects only authorized rows. Crew changes alone need not interrupt a walk.
function sameTarget(a, b) {
  return !!b && a.id === b.id && a.name === b.name && a.min.every((v, i) => v === b.min[i] && a.max[i] === b.max[i]);
}

// A revision covers all crews. Only leave focus when this player's visible target changed or went away.
// Replace the request base so a late save response cannot undo a newer poll.
export function refreshZones(state, share) {
  const target = state.focus || state.locating;
  const current = target && share.zones.find((z) => z.id === target.id);
  if (target && !sameTarget(target, current)) return false;
  if (state.base.revision === share.zoneRevision) return true;
  state.base = { ...state.base, revision: share.zoneRevision };
  if (state.focus) state.focus = current;
  const draft = state.draft;
  if (draft) {
    draft.confirm = false;
    if (draft.id) {
      const latest = share.zones.find((z) => z.id === draft.id);
      draft.conflict = !sameTarget(draft.original, latest) || draft.original.crew.join() !== latest.crew.join();
    }
  }
  return true;
}

export function zoneName(value) {
  // Java strips four more separators than trim(). Treat them like tabs: trim at the ends, reject inside.
  const name = value.replace(/\p{Cc}/gu, (c) => (c >= '\u001c' && c <= '\u001f' ? '\t' : c)).trim();
  return name.length <= 48 && !/[\p{Cc}\u2028\u2029]|[\ud800-\udbff]$/u.test(name) ? name : '';
}

export function zonePayload(sh, api, draft) {
  const { id, values } = draft;
  const name = zoneName(draft.name);
  const crew = [...draft.crew.keys()];
  if (draft.conflict || (!id && sh.zones.length >= 32)) return null;
  const bounds = zoneBounds(values, sh.size);
  const allowed = crewOptions(sh, api, id);
  if (!bounds || !name || !crew.length || crew.length > 16 || crew.some((uuid) => !allowed.has(uuid))) return null;
  return { id, name, crew, ...bounds };
}

// Keep the original stage ranks for the mesh worker and drop stages with no blocks in this zone.
export function zoneOrder(build, [sx, , sz], { min, max }) {
  const limit = Math.min(
    build.order.length,
    max.reduce((n, v, i) => n * (v - min[i] + 1), 1),
  );
  const order = new Int32Array(limit),
    flags = new Uint8Array(limit);
  const starts = [0],
    values = [],
    ranks = [];
  let n = 0;
  for (let s = 0; s < build.values.length; s++) {
    for (let k = build.starts[s]; k < build.starts[s + 1]; k++) {
      const i = build.order[k],
        x = i % sx,
        z = Math.floor(i / sx) % sz,
        y = Math.floor(i / (sx * sz));
      if (x < min[0] || x > max[0] || y < min[1] || y > max[1] || z < min[2] || z > max[2]) continue;
      order[n] = i;
      flags[n++] = build.flags[k];
    }
    if (n > starts[starts.length - 1]) {
      starts.push(n);
      values.push(build.values[s]);
      ranks.push(s);
    }
  }
  ranks.push(build.values.length);
  return { order: order.subarray(0, n), flags: flags.subarray(0, n), starts, values, ranks };
}

export function zoneTop(data, { min, max }, iso) {
  for (let y = max[1]; y >= min[1]; y--)
    for (let z = min[2]; z <= max[2]; z++)
      for (let x = min[0]; x <= max[0]; x++) {
        const entry = data.palette[blockXYZ(data.sec, x, y, z)];
        if (entry && !entry.air && !entry.t && (iso < 0 || entry.mid === iso)) return y;
      }
  return min[1];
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

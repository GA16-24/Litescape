import { parseState, stateKey } from './schematic.js';
import { compareSchematics } from './schematic-diff.js';
import { fromDense, grid } from './sections.js';

const product = (dimensions) => dimensions.reduce((a, b) => a * b, 1);

// Game placements have already been mirrored, rotated and aligned. Terrain is absent from both arrays.
function plan({ size, origin, palette, blocks }, decode) {
  if (
    !Array.isArray(size) ||
    size.length !== 3 ||
    !size.every((n) => Number.isInteger(n) && n > 0) ||
    product(grid(size)) > 1024 ||
    !Array.isArray(palette) ||
    palette.length > 8192 ||
    !palette.every((s) => typeof s === 'string' && s.length <= 1024) ||
    typeof blocks !== 'string' ||
    blocks.length !== 4 * Math.ceil((product(size) * 2) / 3)
  )
    return null;
  const dense = new Uint16Array(decode(blocks).buffer);
  if (dense.length !== product(size) || dense.some((p) => p >= palette.length)) return null;
  return { origin, palette: palette.map(parseState), blocks: fromDense(size, dense) };
}

// A stale phone poll must not select a newer pair just because another window opened it.
export async function readChanges(api, id, server, view, decode) {
  const key = view.revision ? 'revision' : 'summary';
  if (!view[key]) return null;
  const query = new URLSearchParams({ id, [key]: view[key] });
  if (server) query.set('server', server);
  return planChanges(await api(`api/changes?${query}`), decode);
}

/** Adapt the shared engine's result to the existing outline and walk, keeping only displayed states. */
export function planChanges(reply, decode) {
  if (!('before' in reply || 'after' in reply)) return reply;
  const before = plan(reply.before, decode);
  const after = plan(reply.after, decode);
  if (!before || !after) return null;
  const result = compareSchematics(before, after);
  if (!result.complete) return null;
  const summary = { ...result.totals, moved: reply.moved, materials: reply.materials };
  if (result.truncated) return summary;
  const states = ['minecraft:air'];
  const indices = new Map();
  function index(s) {
    if (!s) return 0;
    if (!indices.has(s)) indices.set(s, states.push(stateKey(s)) - 1);
    return indices.get(s);
  }
  const at = [],
    was = [],
    now = [],
    kinds = [];
  result.changes.sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
  for (const change of result.changes) {
    at.push(change.x, change.y, change.z);
    was.push(index(change.before));
    now.push(index(change.after));
    kinds.push(change.kind);
  }
  return { ...summary, states, at, was, now, kinds };
}

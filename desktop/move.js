// Only independent full cubes and axial wood are understood here. An entry in
// the rendering table alone says nothing about a block's neighbours or payload.
import { blockAt } from '../src/client/resources/web/sections.js';
import { stateKey } from './litematic.js';

const solids = new Set([
  'stone',
  'cobblestone',
  'dirt',
  'bricks',
  'glass',
  'sandstone',
  'andesite',
  'diorite',
  'granite',
  'gold_block',
  'iron_block',
  'diamond_block',
  'emerald_block',
  'copper_block',
  'quartz_block',
  'terracotta',
]);
const timber = /^(oak|dark_oak|pale_oak|birch|spruce|jungle|acacia|mangrove|cherry)_(planks|(log|wood)\[axis=[xyz]\])$/;
const colored =
  /^(white|light_gray|gray|black|brown|red|orange|yellow|lime|green|cyan|light_blue|blue|purple|magenta|pink)_(concrete|wool|terracotta)$/;
const air = 'minecraft:air';

function portable(table, key) {
  if (!key.startsWith('minecraft:') || !Object.hasOwn(table.states, key) || table.states[key].be) return false;
  const name = key.slice(10);
  return solids.has(name) || timber.test(name) || colored.test(name);
}

// Replay only the occupied cells, in scene coordinates. A destination may be
// occupied only by another source in this very step, never by a previous edit.
export function checkMoves(source, table, { steps, paint }, edits) {
  if (!Array.isArray(steps) || !steps.length || !Array.isArray(paint) || paint.length > 1_048_576)
    return { invalid: true };
  const [sx, sy, sz] = source.size;
  const keys = source.palette.map(stateKey);
  const touched = new Map();
  const original = (i) => keys[blockAt(source.blocks, i)];
  const at = (i) => touched.get(i) ?? original(i);
  let count = 0;
  let erased = 0;
  for (const step of steps) {
    if (Array.isArray(step) && step[0] === 'erase') {
      const [, i, origin, state] = step;
      if (++count > 1_048_576) return { tooMany: true };
      if (
        step.length !== 4 ||
        !Number.isInteger(i) ||
        i < 0 ||
        i >= sx * sy * sz ||
        !Number.isInteger(origin) ||
        keys[origin] !== at(i) ||
        typeof state !== 'string'
      )
        return { invalid: true };
      // Replace can repaint a carried cell. Both the original and the visible state must be safe.
      if (!portable(table, at(i)) || !portable(table, state)) return { unsafeErase: true };
      touched.set(i, air);
      erased++;
      continue;
    }
    if (!Array.isArray(step) || step.length !== 2) return { invalid: true };
    const [vector, indices] = step;
    if (
      !Array.isArray(vector) ||
      vector.length !== 3 ||
      !vector.every(Number.isSafeInteger) ||
      !vector.some(Boolean) ||
      !Array.isArray(indices) ||
      !indices.length
    )
      return { invalid: true };
    count += indices.length;
    if (count > 1_048_576) return { tooMany: true };
    const [dx, dy, dz] = vector;
    const delta = (dy * sz + dz) * sx + dx;
    const carried = new Map();
    for (const i of indices) {
      if (!Number.isInteger(i) || i < 0 || i >= sx * sy * sz || carried.has(i)) return { invalid: true };
      const x = (i % sx) + dx,
        y = Math.floor(i / (sx * sz)) + dy,
        z = (Math.floor(i / sx) % sz) + dz;
      if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return { outside: true };
      const key = at(i);
      if (!portable(table, key)) return { unsupported: true };
      carried.set(i, key);
    }
    for (const i of indices) if (at(i + delta) !== air && !carried.has(i + delta)) return { collision: true };
    for (const i of indices) touched.set(i, air);
    for (const [i, key] of carried) touched.set(i + delta, key);
  }
  // A separate Replace can change the material of a carried block. Its
  // positions must be explicit. It can never create or delete a block.
  const repainted = new Set(paint);
  for (const [i, key] of touched) {
    const final = edits.get(i)?.key ?? original(i);
    if (key === final) continue;
    if (!repainted.delete(i) || key === air || final === air) return { invalid: true };
    if (!portable(table, final)) return { unsupported: true };
  }
  if (repainted.size) return { invalid: true };
  for (const [i, edit] of edits)
    if (!touched.has(i) && (edit.from === air || edit.key === air)) return { invalid: true };
  return { edits, touched, erased };
}

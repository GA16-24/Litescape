// Translate Studio's scene indices back to the palette and packed stream of each signed region.
import { parseState } from '../src/client/resources/web/schematic.js';
import { blockAt, counts } from '../src/client/resources/web/sections.js';
import { blockId, stateKey } from './litematic.js';
import { checkMoves } from './move.js';

const empty = /^(minecraft:)?((cave_|void_)?air|structure_void)$/;
const limit = 1_048_576;

export function selection(source, table, cells, stored, shifts) {
  const moving = shifts !== undefined;
  if (source.incomplete || !Array.isArray(cells) || (!cells.length && !moving)) return { invalid: true };
  if (stored > limit || cells.length > limit) return { tooMany: true };
  const keys = source.palette.map(stateKey);
  if (source.storedCounts) {
    const visible = counts(source.blocks, keys.length);
    if (source.storedCounts.some((n, i) => n !== visible[i] && !empty.test(keys[i]))) return { overlap: true };
  }
  const volume = source.size.reduce((a, b) => a * b);
  const edits = new Map();
  const palette = new Set(keys);
  for (const row of cells) {
    if (!Array.isArray(row) || row.length !== 4) return { invalid: true };
    const [i, n, p, indices] = row;
    if (!Number.isInteger(i) || !keys[i] || !Array.isArray(indices) || !indices.length) return { invalid: true };
    if (edits.size + indices.length > limit) return { tooMany: true };
    if (typeof n !== 'string' || typeof p !== 'string') return { invalid: true };
    const key = p ? `${n}[${p}]` : n;
    const state = parseState(key);
    if (
      !state ||
      state.Name !== n ||
      stateKey(state) !== key ||
      (!Object.hasOwn(table.states, key) && key !== 'minecraft:air') ||
      key === keys[i] ||
      (empty.test(n) && (!moving || key !== 'minecraft:air')) ||
      (empty.test(blockId(source.palette[i])) && (!moving || i !== 0))
    )
      return { invalid: true };
    if (palette.add(key).size > 32768) return { invalid: true };
    const change = { from: keys[i], key, state };
    for (const index of indices) {
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= volume ||
        edits.has(index) ||
        blockAt(source.blocks, index) !== i
      )
        return { invalid: true };
      edits.set(index, change);
    }
  }
  if (stored !== edits.size || shifts === null) return { invalid: true };
  return moving ? checkMoves(source, table, shifts, edits) : { edits };
}

const width = (count) => Math.max(2, 32 - Math.clz32(count - 1));
const halves = (longs) => new Uint32Array(longs.buffer, longs.byteOffset, longs.length * 2);

function get(words, i, bits) {
  const start = i * bits;
  const word = Math.floor(start / 32);
  const off = start % 32;
  let v = words[word] >>> off;
  if (off + bits > 32) v |= words[word + 1] << (32 - off);
  return v & ((1 << bits) - 1);
}

function repack(before, bits, volume, nextBits, changes) {
  const copy = new BigInt64Array(Math.ceil((volume * nextBits) / 64));
  const words = halves(copy);
  function write(i, value) {
    const start = i * nextBits;
    const word = Math.floor(start / 32);
    const off = start % 32;
    words[word] ^= value << off;
    if (off + nextBits > 32) words[word + 1] ^= value >>> (32 - off);
  }
  if (bits === nextBits) {
    // Keep even the unused high bits of the last word. Flip only the bits that differ.
    words.set(before);
    for (const [i, value] of changes) write(i, value ^ get(before, i, bits));
  } else {
    for (let i = 0; i < volume; i++) write(i, changes.get(i) ?? get(before, i, bits));
  }
  // Check every slot, including the ones shifted by a wider palette, before using this as the readback expectation.
  for (let i = 0; i < volume; i++)
    if (get(words, i, nextBits) !== (changes.get(i) ?? get(before, i, bits))) return null;
  return copy;
}

function visitRegion({ size: [sx, , sz], origin }, region, edits, visit) {
  const { Position, Size } = region;
  const axes = ['x', 'y', 'z'];
  const [ox, oy, oz] = axes.map((k, i) => Position[k] + Math.min(0, Size[k] + 1) - origin[i]);
  const [rx, ry, rz] = axes.map((k) => Math.abs(Size[k]));
  const volume = rx * ry * rz;
  // Avoid scanning a large region for one cell, or the entire selection for each tiny region.
  if (volume < edits.size) {
    for (let y = 0, i = 0; y < ry; y++)
      for (let z = 0; z < rz; z++) {
        const start = ((oy + y) * sz + oz + z) * sx + ox;
        for (let x = 0; x < rx; x++) {
          if (edits.has(start + x)) visit(start + x, i);
          i++;
        }
      }
  } else {
    for (const index of edits.keys()) {
      const x = (index % sx) - ox;
      const z = (Math.floor(index / sx) % sz) - oz;
      const y = Math.floor(index / (sx * sz)) - oy;
      if (x >= 0 && x < rx && y >= 0 && y < ry && z >= 0 && z < rz) visit(index, (y * rz + z) * rx + x);
    }
  }
}
export function regionSelection(source, region, edits, touched, seen) {
  const { Size, BlockStatePalette, BlockStates } = region;
  const volume = Math.abs(Size.x * Size.y * Size.z);
  const occupied = new Set();
  const carried = new Set();
  const bits = width(BlockStatePalette.length);
  const before = halves(BlockStates);
  if (touched) {
    let overlap = false;
    visitRegion(source, region, touched, (index, local) => {
      if (seen.has(index)) overlap = true;
      seen.add(index);
      occupied.add(local);
      carried.add(get(before, local, bits));
    });
    if (overlap) return { overlap: true };
  }
  const palette = BlockStatePalette.slice();
  const keys = palette.map(stateKey);
  const slots = new Map(keys.map((key, i) => [key, i]));
  const changes = new Map();
  function visit(index, local) {
    const change = edits.get(index);
    if (!change || keys[get(before, local, bits)] !== change.from) return;
    if (!slots.has(change.key)) {
      slots.set(change.key, palette.length);
      palette.push(change.state);
    }
    changes.set(local, slots.get(change.key));
    if (occupied.has(local)) carried.add(slots.get(change.key));
    edits.delete(index);
  }
  visitRegion(source, region, edits, visit);
  if (!changes.size && !occupied.size) return null;
  if (BlockStates.length !== Math.ceil((volume * bits) / 64)) return { invalid: true };
  if (!changes.size) return { occupied, changes, carried };
  const words = repack(before, bits, volume, width(palette.length), changes);
  if (!words) return { invalid: true };
  return { changes, palette, words, occupied, carried };
}

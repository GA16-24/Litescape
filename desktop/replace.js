// A copy of a .litematic with some block states replaced, for the viewer's material swaps. Palette entries change, the
// block entities under them follow, and every other byte is copied as it was, so nothing the app doesn't read is lost.

import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { MAX_FILE, MAX_NBT } from '../src/client/resources/web/schematic.js';
import { counts } from '../src/client/resources/web/sections.js';
import { DAMAGED, gunzip, stateKey, TOO_LARGE } from './litematic.js';
import { regionSelection, selection } from './selection.js';

const FIXED = [0, 1, 2, 4, 8, 4, 8];

/** Where the payload of a tag of `type` starting at `p` ends. */
function end(b, type, p) {
  if (type >= 1 && type <= 6) return p + FIXED[type];
  switch (type) {
    case 7:
      return p + 4 + b.readInt32BE(p);
    case 8:
      return p + 2 + b.readUInt16BE(p);
    case 9: {
      const t = b[p];
      let q = p + 5;
      for (let i = b.readInt32BE(p + 1); i > 0; i--) q = end(b, t, q);
      return q;
    }
    case 10: {
      let q = p;
      for (let t = b[q]; t !== 0; t = b[q]) q = end(b, t, q + 3 + b.readUInt16BE(q + 1));
      return q + 1;
    }
    case 11:
      return p + 4 + 4 * b.readInt32BE(p);
    case 12:
      return p + 4 + 8 * b.readInt32BE(p);
  }
  throw new Error(DAMAGED);
}

/** A compound's tags at `p` by name: { type, head (where the tag starts), at (its payload), end }. */
function tags(b, p) {
  const out = new Map();
  for (let t = b[p]; t !== 0; t = b[p]) {
    const at = p + 3 + b.readUInt16BE(p + 1);
    const tag = { type: t, head: p, at, end: end(b, t, at) };
    out.set(b.toString('latin1', p + 3, at), tag); // keeps names apart that aren't valid UTF-8, like Java's emoji
    p = tag.end;
  }
  return out;
}

/** The payloads of a list of compounds at `p`, as [start, end] pairs. */
function* compoundRanges(b, p) {
  const n = b.readInt32BE(p + 1);
  if (n > 0 && b[p] !== 10) throw new Error(DAMAGED);
  for (let q = p + 5, i = 0; i < n; i++) {
    const e = end(b, 10, q);
    yield [q, e];
    q = e;
  }
}
const compounds = (b, p) => Array.from(compoundRanges(b, p));

const str = (v) => {
  const s = Buffer.from(v);
  const n = Buffer.alloc(2);
  n.writeUInt16BE(s.length);
  return Buffer.concat([n, s]);
};
const tag = (type, name, payload) => Buffer.concat([Buffer.from([type]), str(name), payload]);
const list = (parts) => {
  const h = Buffer.from([10, 0, 0, 0, 0]);
  h.writeInt32BE(parts.length, 1);
  return Buffer.concat([h, ...parts]);
};

/**
 * The compound at `p` again as a list of buffers, with the buffers edit(name, tag) returns in place of each tag's payload
 * it returns some for, and without those it returns null for. A list, so a big region's block states are copied once.
 */
function rebuild(b, p, edit) {
  const parts = [];
  for (const [name, t] of tags(b, p)) {
    const payload = edit(name, t);
    if (payload === null) continue;
    if (payload) {
      parts.push(b.subarray(t.head, t.at));
      for (const x of payload) parts.push(x); // a loop: a file can hold more regions than a call takes arguments
    } else parts.push(b.subarray(t.head, t.end));
  }
  parts.push(Buffer.from([0]));
  return parts;
}

const int = (b, t) => (t?.type === 3 ? b.readInt32BE(t.at) : null);

/** The palette entry with tags `t`: its block state and the names of its id and properties tags. */
function stateOf(b, t) {
  const id = t.has('id') ? 'id' : 'Name';
  // The tag the entry has (stateKey reads properties first), else the one that goes with its id tag.
  const props = t.has('properties') || (id === 'id' && !t.has('Properties')) ? 'properties' : 'Properties';
  const read = (v) => (v?.type === 8 ? b.toString('utf8', v.at + 2, v.end) : null);
  const have = Object.create(null);
  if (t.get(props)?.type === 10) for (const [k, v] of tags(b, t.get(props).at)) have[k] = read(v);
  return { id, props, state: { [id]: read(t.get(id)), [props]: have } };
}

/** The regions' palettes merged as the viewer numbers them (parse): air, then each state once, regions in Object.values order. */
function paletteOf(b, regions) {
  const byName = Object.create(null); // so a region named __proto__ counts, as in readNbt
  for (const [name, r] of tags(b, regions.at)) byName[name] = r;
  const out = new Map([['minecraft:air', { Name: 'minecraft:air' }]]);
  for (const r of Object.values(byName)) {
    const palette = r.type === 10 && tags(b, r.at).get('BlockStatePalette');
    if (palette?.type !== 9) throw new Error(DAMAGED);
    for (const [q] of compounds(b, palette.at)) {
      const { state } = stateOf(b, tags(b, q));
      if (!out.has(stateKey(state))) out.set(stateKey(state), state);
    }
  }
  return [...out.values()];
}

function localIndex(b, f) {
  const size = tags(b, f.get('Size').at);
  const [sx, sy, sz] = ['x', 'y', 'z'].map((k) => Math.abs(int(b, size.get(k))));
  return (t) => {
    const [x, y, z] = ['x', 'y', 'z'].map((k) => int(b, t.get(k)));
    if (x == null || y == null || z == null || x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return -1;
    return (y * sz + z) * sx + x;
  };
}

function entityIndex(b, f, count) {
  const index = localIndex(b, f);
  // Litematica packs palette indices back to back, so one can span two longs.
  const bits = BigInt(Math.max(2, 32 - Math.clz32(count - 1)));
  const longs = f.get('BlockStates').at + 4;
  return (t) => {
    const i = index(t);
    if (i < 0) return -1;
    const start = BigInt(i) * bits;
    const word = Number(start >> 6n);
    const off = start & 63n;
    let v = b.readBigUInt64BE(longs + word * 8) >> off;
    if (off + bits > 64n) v |= b.readBigUInt64BE(longs + word * 8 + 8) << (64n - off);
    return Number(v & ((1n << bits) - 1n));
  };
}

/** A region with its palette entries replaced and its block entities following them; undefined when nothing changed. */
function region(b, p, states) {
  const f = tags(b, p);
  const palette = f.get('BlockStatePalette');
  if (!f.has('Size') || palette?.type !== 9 || f.get('BlockStates')?.type !== 12) throw new Error(DAMAGED);
  const changed = new Map();
  const entries = compounds(b, palette.at).map(([q, e], i) => {
    const { id, props, state } = stateOf(b, tags(b, q));
    const to = states.get(stateKey(state));
    if (!to) return b.subarray(q, e);
    changed.set(i, to);
    const kept = rebuild(b, q, (name) => (name === id ? [str(to.n)] : name === props ? null : undefined));
    const pairs = to.p ? to.p.split(',').map((kv) => kv.split('=')) : [];
    const properties = pairs.length
      ? tag(10, props, Buffer.concat([...pairs.map(([k, v]) => tag(8, k, str(v))), Buffer.from([0])]))
      : Buffer.alloc(0);
    return Buffer.concat([...kept.slice(0, -1), properties, Buffer.from([0])]);
  });
  if (!changed.size) return undefined;
  const index = entityIndex(b, f, entries.length);
  const be = f.get('TileEntities');
  const blockEntities =
    be?.type === 9 &&
    b.readInt32BE(be.at + 1) > 0 && // Preserve the original element type of an empty list.
    compounds(b, be.at).flatMap(([q, e]) => {
      const t = tags(b, q);
      const to = changed.get(index(t));
      if (!to) return [b.subarray(q, e)];
      // A block without a block entity keeps none; one with a different kind (a chest made a barrel) is renamed.
      if (!to.be) return [];
      return [
        Buffer.concat(rebuild(b, q, (name) => (name === 'id' && t.get('id').type === 8 ? [str(to.be)] : undefined))),
      ];
    });
  return rebuild(b, p, (name) =>
    name === 'BlockStatePalette'
      ? [list(entries)]
      : name === 'TileEntities' && blockEntities
        ? [list(blockEntities)]
        : undefined,
  );
}

/**
 * `gz` with each block state whose stateKey is in `states` replaced by its { n: id, p: "k=v,...", be: block entity or "" }.
 * `states` may be a function of the viewer's palette (null gives null). Only palettes are read: check the file opens first.
 */
export function replaceBlocks(gz, states) {
  const b = gunzip(gz);
  const root = 3 + b.readUInt16BE(1);
  const top = tags(b, root);
  const regions = top.get('Regions');
  // parse reads a root with a size list as a structure file, whose palette this doesn't number
  if (b[0] !== 10 || regions?.type !== 10 || top.get('size')?.type === 9) throw new Error(DAMAGED);
  const swaps = typeof states === 'function' ? states(paletteOf(b, regions)) : states;
  if (!swaps) return null;
  const body = rebuild(b, root, (name, t) =>
    name === 'Regions' && t.type === 10
      ? rebuild(b, t.at, (_, r) => (r.type === 10 ? region(b, r.at, swaps) : undefined))
      : undefined,
  );
  return zlib.gzipSync(Buffer.concat([b.subarray(0, root), ...body]));
}

const ticks = ['PendingBlockTicks', 'PendingFluidTicks'];

function keepsData(b, fields, changes) {
  const index = localIndex(b, fields);
  for (const name of ['TileEntities', ...ticks]) {
    const field = fields.get(name);
    if (!field) continue;
    if (field.type !== 9 || (b.readInt32BE(field.at + 1) && b[field.at] !== 10)) return false;
    for (const [q] of compoundRanges(b, field.at)) {
      const cell = index(tags(b, q));
      if (cell < 0 || changes.has(cell)) return false;
    }
  }
  return true;
}

function paletteEntry({ Name, Properties }, modern) {
  const parts = [tag(8, modern ? 'id' : 'Name', str(Name))];
  if (Properties) {
    const pairs = Object.entries(Properties).map(([k, v]) => tag(8, k, str(v)));
    parts.push(tag(10, modern ? 'properties' : 'Properties', Buffer.concat([...pairs, Buffer.from([0])])));
  }
  return Buffer.concat([...parts, Buffer.from([0])]);
}

// A state key omits custom tags. Inspect the actual entries used on both sides
// of a move, including tags skipped by the viewer and slots reused across regions.
function plainStates(b, field, palette, carried) {
  let i = 0;
  for (const [start, stop] of compoundRanges(b, field.at)) {
    const state = palette[i];
    if (!carried.has(i++)) continue;
    const modern = state.id !== undefined;
    const Name = modern ? state.id : state.Name;
    const Properties = modern ? state.properties : state.Properties;
    // The encoded size is independent of tag order. Extra or duplicate tags,
    // including those inside Properties, consume bytes outside this schema.
    if (paletteEntry({ Name, Properties }, modern).length !== stop - start) return false;
  }
  return true;
}

// Only Erase changes occupancy. Check the original count independently before decrementing it.
function erasedCount(source, root, erased) {
  const meta = root.get('Metadata');
  if (meta?.type !== 10) return null;
  const field = tags(source.raw, meta.at).get('TotalBlocks');
  const used = source.storedCounts ?? counts(source.blocks, source.palette.length);
  const total = used.reduce(
    (sum, n, i) =>
      /^(minecraft:)?((cave_|void_)?air|structure_void)$/.test(stateKey(source.palette[i])) ? sum : sum + n,
    0,
  );
  if (int(source.raw, field) !== total || total < erased) return null;
  const value = Buffer.alloc(4);
  value.writeInt32BE(total - erased);
  return { start: field.at, end: field.end, parts: [value] };
}

/** Patch the selected regions' packed cells, new palette entries and the count for explicit erasures. */
export function replaceCells(source, table, cells, stored, shifts, preflight = false) {
  const plan = selection(source, table, cells, stored, shifts);
  const seen = new Set();
  if (!plan.edits) return plan;
  const { raw: b, regions } = source;
  const root = tags(b, 3 + b.readUInt16BE(1));
  if (root.get('size')?.type === 9) return { invalid: true };
  // As in paletteOf, numeric region names sort first in the reader.
  const fields = Object.values(Object.fromEntries(tags(b, root.get('Regions').at)));
  const expected = { ...regions };
  const names = Object.keys(regions);
  if (fields.length !== names.length) return { invalid: true };
  const patches = [];
  const count = plan.erased && erasedCount(source, root, plan.erased);
  if (plan.erased && !count) return { invalid: true };
  if (count) patches.push(count);
  for (const [i, name] of names.entries()) {
    if (!plan.edits.size && !plan.touched) break;
    const region = regions[name];
    const patch = regionSelection(source, region, plan.edits, plan.touched, seen);
    if (!patch) continue;
    if (patch.invalid || patch.overlap) return patch;
    const f = tags(b, fields[i].at);
    if (patch.occupied.size) {
      const entities = f.get('Entities');
      if (
        !plainStates(b, f.get('BlockStatePalette'), region.BlockStatePalette, patch.carried) ||
        (entities && (entities.type !== 9 || b.readInt32BE(entities.at + 1) !== 0)) ||
        !keepsData(b, f, patch.occupied)
      )
        return shifts.steps.at(-1)[0] === 'erase' ? { unsafeErase: true } : { unsupported: true };
    }
    if (!patch.changes.size) continue;
    if (!keepsData(b, f, patch.changes)) return { unsafeEntity: true };
    const original = region.BlockStatePalette;
    if (patch.palette.length !== original.length) {
      const p = f.get('BlockStatePalette');
      const added = patch.palette
        .slice(original.length)
        .map((state) => paletteEntry(state, original[0].id !== undefined));
      const length = Buffer.alloc(4);
      length.writeInt32BE(patch.palette.length);
      patches.push({ start: p.at + 1, end: p.end, parts: [length, b.subarray(p.at + 5, p.end), ...added] });
    }
    const words = f.get('BlockStates');
    const length = Buffer.alloc(4);
    length.writeInt32BE(patch.words.length);
    const bytes = Buffer.from(patch.words.buffer);
    patches.push({ start: words.at, end: words.end, parts: [length, bytes], bytes });
    expected[name] = { ...region, BlockStatePalette: patch.palette, BlockStates: patch.words };
  }
  if (plan.touched && seen.size !== plan.touched.size) return { outside: true };
  if (plan.edits.size) return { invalid: true };
  if (preflight) return { ok: true };
  const blocks = blockDigest({ regions: expected, raw: b, count });
  if (!blocks) return { unsafeEntity: true };
  const body = [];
  let pos = 0;
  for (const { start, end, parts, bytes } of patches.sort((a, b) => a.start - b.start)) {
    // Once the independent digest has consumed the native words, reuse their storage in NBT byte order.
    bytes?.swap64();
    body.push(b.subarray(pos, start));
    for (const part of parts) body.push(part);
    pos = end;
  }
  body.push(b.subarray(pos));
  const length = body.reduce((sum, part) => sum + part.length, 0);
  if (length > MAX_NBT) throw new Error(TOO_LARGE);
  const out = zlib.gzipSync(Buffer.concat(body, length));
  if (out.length > MAX_FILE) throw new Error(TOO_LARGE);
  return { blocks, out };
}

// Match the 27-slot transfers allowed by keepsData in the viewer.
const containers = new Set(['minecraft:chest', 'minecraft:trapped_chest', 'minecraft:barrel']);

// The viewer skips Items and retains only some block entities. Check each original list directly, permitting
// only the id field to change on a supported transfer. On readback hash the actual lists without edits.
function entityDigest(digest, b, swaps, table, count) {
  const root = tags(b, 3 + b.readUInt16BE(1));
  for (const [key, field] of root) {
    if (key === 'Metadata' && count)
      digest
        .update(b.subarray(field.head, count.start))
        .update(count.parts[0])
        .update(b.subarray(count.end, field.end));
    else if (key !== 'Regions') digest.update(b.subarray(field.head, field.end));
  }
  for (const [name, r] of tags(b, root.get('Regions').at)) {
    const f = tags(b, r.at);
    digest.update(JSON.stringify(name));
    for (const [key, field] of f)
      if (key !== 'BlockStatePalette' && key !== 'BlockStates' && key !== 'TileEntities')
        digest.update(b.subarray(field.head, field.end));
    const be = f.get('TileEntities');
    if (!be) continue;
    if (be.type !== 9) return false;
    const keys =
      swaps.size && b.readInt32BE(be.at + 1) > 0
        ? compounds(b, f.get('BlockStatePalette').at).map(([q]) => stateKey(stateOf(b, tags(b, q)).state))
        : [];
    if (!keys.some((key) => swaps.has(key))) {
      digest.update(b.subarray(be.head, be.end));
      continue;
    }

    const index = entityIndex(b, f, keys.length);
    let start = be.head;
    for (const [q] of compounds(b, be.at)) {
      const t = tags(b, q);
      const key = keys[index(t)];
      if (key === undefined) return false;
      const to = swaps.get(key);
      if (!to) continue;
      const id = t.get('id');
      if (id?.type !== 8 || !to.be) return false;
      const from = b.toString('utf8', id.at + 2, id.end);
      const source = table.states[key];
      if (source?.be !== from) return false;
      if (from === to.be) continue;
      if (!containers.has(source.n) || !containers.has(to.n)) return false;
      digest.update(b.subarray(start, id.at)).update(str(to.be));
      start = id.end;
    }
    digest.update(b.subarray(start, be.end));
  }
  return true;
}

const xyz = ({ x, y, z }) => [x, y, z];

/** The signed regions, palette slots and packed indices determine every stored block, even under another region. */
export function blockDigest({ regions, raw, count }, swaps = new Map(), table) {
  const digest = createHash('sha256');
  for (const [name, region] of Object.entries(regions)) {
    const palette = region.BlockStatePalette.map((entry) => {
      const from = stateKey(entry);
      const to = swaps.get(from);
      return to ? (to.p ? `${to.n}[${to.p}]` : to.n) : from;
    });
    const words = region.BlockStates;
    digest.update(JSON.stringify([name, xyz(region.Position), xyz(region.Size), palette, words.length]));
    digest.update(words);
  }
  return entityDigest(digest, raw, swaps, table, count) ? digest.digest('hex') : null;
}

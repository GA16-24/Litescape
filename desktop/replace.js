// A copy of a .litematic with some block states replaced, for the viewer's material swaps. Palette entries change, the
// block entities under them follow, and every other byte is copied as it was, so nothing the app doesn't read is lost.

import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { DAMAGED, gunzip, stateKey } from './litematic.js';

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
function compounds(b, p) {
  const n = b.readInt32BE(p + 1);
  if (n > 0 && b[p] !== 10) throw new Error(DAMAGED);
  const out = [];
  for (let q = p + 5, i = 0; i < n; i++) {
    const e = end(b, 10, q);
    out.push([q, e]);
    q = e;
  }
  return out;
}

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

/** A region with its palette entries replaced and its block entities following them; undefined when nothing changed. */
function region(b, p, states) {
  const f = tags(b, p);
  const size = f.get('Size') && tags(b, f.get('Size').at);
  const palette = f.get('BlockStatePalette');
  if (!size || palette?.type !== 9 || f.get('BlockStates')?.type !== 12) throw new Error(DAMAGED);
  const [sx, sy, sz] = ['x', 'y', 'z'].map((k) => Math.abs(int(b, size.get(k))));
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
  // Litematica packs palette indices back to back, so one can span two longs.
  const bits = BigInt(Math.max(2, 32 - Math.clz32(entries.length - 1)));
  const longs = f.get('BlockStates').at + 4;
  const at = (x, y, z) => {
    const start = BigInt((y * sz + z) * sx + x) * bits;
    const word = Number(start >> 6n);
    const off = start & 63n;
    let v = b.readBigUInt64BE(longs + word * 8) >> off;
    if (off + bits > 64n) v |= b.readBigUInt64BE(longs + word * 8 + 8) << (64n - off);
    return Number(v & ((1n << bits) - 1n));
  };
  const be = f.get('TileEntities');
  const blockEntities =
    be?.type === 9 &&
    b.readInt32BE(be.at + 1) > 0 && // Preserve the original element type of an empty list.
    compounds(b, be.at).flatMap(([q, e]) => {
      const t = tags(b, q);
      const [x, y, z] = ['x', 'y', 'z'].map((k) => int(b, t.get(k)));
      const inside = [x, y, z].every(Number.isInteger) && x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
      const to = inside && changed.get(at(x, y, z));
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

/** Fingerprint every position in a disposable parse. Two palette entries can merge after a replacement. */
export function blockDigest({ size, palette, blocks }, swaps = new Map()) {
  const keys = new Map();
  const changed = new Uint8Array(palette.length);
  const indices = palette.map((entry, i) => {
    const from = stateKey(entry);
    const to = swaps.get(from);
    const key = to ? (to.p ? `${to.n}[${to.p}]` : to.n) : from;
    if (key !== from) changed[i] = 1;
    if (!keys.has(key)) keys.set(key, keys.size);
    return keys.get(key);
  });
  let count = 0;
  const cells = blocks.data;
  for (let i = 0; i < cells.length; i++) {
    count += changed[cells[i]];
    cells[i] = indices[cells[i]];
  }
  if (swaps.size && !count) return null;
  return createHash('sha256')
    .update(JSON.stringify([size, [...keys.keys()]]))
    .update(blocks.at)
    .update(cells)
    .digest('hex');
}

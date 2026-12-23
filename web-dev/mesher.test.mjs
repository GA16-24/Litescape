// node --test web-dev/mesher.test.mjs — the mesher builds a box in chunks, sends again only the chunks that change,
// and keeps to the face limit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fromDense } from '../src/client/resources/web/sections.js';

const SRC = readFileSync(new URL('../src/client/resources/web/mesher.js', import.meta.url), 'utf8');

/** The mesher as a page runs it, a classic worker, with what it posts kept in `out`. */
function mesher() {
  const out = [];
  const self = { postMessage: (m) => out.push(m) };
  new Function('self', SRC)(self);
  return { send: (data) => self.onmessage({ data }), out };
}

// A cube's six faces, each culled by the block next to it: [tex, cull, tint, layer, shade, then x, y, z, u, v ×4].
const F = [
  [
    [0, 0, 0],
    [1, 0, 0],
    [1, 0, 1],
    [0, 0, 1],
  ],
  [
    [0, 1, 0],
    [0, 1, 1],
    [1, 1, 1],
    [1, 1, 0],
  ],
  [
    [0, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [1, 0, 0],
  ],
  [
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ],
  [
    [0, 0, 0],
    [0, 0, 1],
    [0, 1, 1],
    [0, 1, 0],
  ],
  [
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
    [1, 0, 1],
  ],
];
const PAL = [
  { air: true, q: new Float32Array() },
  {
    n: 'stone',
    opaque: true,
    mid: 0,
    q: new Float32Array(F.flatMap((f, d) => [0, d, -1, 0, d, ...f.flatMap((v) => [...v, 0, 0])])),
  },
];
const opts = (o) => ({
  y0: 0,
  y1: 1e9,
  step: -1,
  steps: 0,
  filter: 'all',
  ghosts: false,
  iso: -1,
  terrain: 'on',
  status: null,
  statusVer: 0,
  spawn: false,
  iris: false,
  separateAo: false,
  maxFaces: Infinity,
  eye: [0, 0, 0],
  ...o,
});

/** A mesher loaded with a box of `size` full of stone. */
function solid(size) {
  const w = mesher();
  const blocks = fromDense(size, new Uint16Array(size[0] * size[1] * size[2]).fill(1));
  w.send({
    type: 'load',
    sx: size[0],
    sy: size[1],
    sz: size[2],
    gen: 1,
    blocks,
    pal: PAL,
    rects: new Float32Array([0, 0, 1, 1]),
  });
  return w;
}
/** Sends a request and returns the chunks it sent, once it's done. */
async function mesh(w, seq, o) {
  const from = w.out.length;
  w.send({ type: 'mesh', seq, opts: opts(o) });
  while (!w.out.slice(from).some((m) => m.done || m.failed)) await new Promise((r) => setTimeout(r));
  const got = w.out.slice(from);
  return { failed: got.some((m) => m.failed), chunks: got.flatMap((m) => m.chunks || []) };
}
const facesOf = (chunks) => chunks.reduce((n, c) => n + c.groups.reduce((m, g) => m + g.idx.length / 6, 0), 0);

test('a box that is no multiple of 64 meshes to its outside faces, each chunk from its own corner', async () => {
  const [sx, sy, sz] = [70, 20, 66];
  const { chunks } = await mesh(solid([sx, sy, sz]), 1, {});
  assert.deepEqual(chunks.map((c) => c.at.join()).sort(), ['0,0,0', '0,0,64', '64,0,0', '64,0,64']);
  assert.equal(facesOf(chunks), 2 * (sx * sz + sx * sy + sy * sz));
  // Positions come in 1/256 of a block, texture coordinates in 1/65,535, and indices fit in 16 bits.
  for (const c of chunks)
    for (const g of c.groups) {
      assert.ok(g.pos instanceof Int16Array && g.pos.every((v) => v >= 0 && v <= 64 * 256));
      assert.ok(g.uv instanceof Uint16Array && g.idx instanceof Uint16Array);
    }
});

test('requests sent while one is worked out wait, and only the newest runs', async () => {
  const w = solid([20, 20, 20]);
  for (const seq of [1, 2]) w.send({ type: 'mesh', seq, opts: opts({ y1: seq }) });
  assert.deepEqual((await mesh(w, 3, {})).chunks.length, 1);
  assert.deepEqual([...new Set(w.out.map((m) => m.seq))], [3]);
  w.send({ type: 'mesh', seq: 4, opts: opts({}) });
  w.send({ type: 'load', sx: 1, sy: 1, sz: 1, gen: 2, blocks: fromDense([1, 1, 1], new Uint16Array(1)), pal: PAL });
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(!w.out.some((m) => m.seq === 4), "a new load drops the last one's request");
});

test('chunks come nearest column first, each column from the ground up', async () => {
  const { chunks } = await mesh(solid([128, 192, 64]), 1, { eye: [160, 400, 32] }); // above, past the +x side
  assert.deepEqual(
    chunks.map((c) => c.at.join()),
    ['64,0,0', '64,64,0', '64,128,0', '0,0,0', '0,64,0', '0,128,0'],
  );
});

test('only the chunks a new layer range changes are sent again', async () => {
  const w = solid([20, 130, 20]);
  assert.equal((await mesh(w, 1, {})).chunks.length, 3);
  assert.equal((await mesh(w, 2, {})).chunks.length, 0);
  // Layers up to 100 change the chunk they cut and the one above it, not the one below.
  const { chunks } = await mesh(w, 3, { y1: 100 });
  assert.deepEqual(chunks.map((c) => c.at[1]).sort(), [128, 64]);
});

test('a view under the face limit draws, even when its chunks were drawn before', async () => {
  const size = [20, 20, 20];
  const all = 6 * 20 * 20;
  const w = solid(size);
  assert.equal((await mesh(w, 1, { maxFaces: all })).failed, false);
  assert.equal((await mesh(w, 2, { y1: 18, maxFaces: all })).failed, false);
  assert.equal((await mesh(w, 3, { maxFaces: all - 1 })).failed, true);
});

test('with lod, chunks where a block takes under 3 pixels are drawn from 2×2×2 cells, and turn fine up close', async () => {
  const size = [20, 20, 20];
  const w = solid(size);
  // Far: the box's outside as 10×10 cells a side, each face twice as big.
  const far = await mesh(w, 1, { lod: true, pxAt1: 1000, eye: [5000, 0, 0] });
  assert.equal(facesOf(far.chunks), 6 * 10 * 10);
  const box = far.chunks[0].groups[0].pos;
  assert.equal(Math.max(...box), 20 * 256);
  // A request that only moves the camera keeps what shows: no second vis, and only the chunk that turns fine.
  const from = w.out.length;
  const near = await mesh(w, 2, { lod: true, pxAt1: 1000, eye: [10, 10, 10] });
  assert.equal(facesOf(near.chunks), 6 * 20 * 20);
  assert.ok(!w.out.slice(from).some((m) => m.vis));
  assert.equal((await mesh(w, 3, { lod: true, pxAt1: 1000, eye: [11, 10, 10] })).chunks.length, 0);
  // A blueprint view says how many pixels a block takes outright.
  assert.equal(facesOf((await mesh(w, 4, { lod: true, px: 2 })).chunks), 6 * 10 * 10);
  // A picked material stays fine however far, so its few blocks don't vanish into cells.
  const iso = await mesh(w, 5, { lod: true, px: 2, iso: 0 });
  assert.equal(facesOf(iso.chunks), 6 * 20 * 20);
  // So does a single layer, whose cells would never fill.
  const layer = await mesh(w, 6, { lod: true, px: 2, y0: 5, y1: 5 });
  assert.equal(facesOf(layer.chunks), 2 * 20 * 20 + 4 * 20);
});

test('coarse cells stop where the layer cut and an odd-sized box end, not a block past them', async () => {
  const w = solid([21, 21, 21]);
  // Up to y 10: the top cell holds one layer of blocks, and the last cell along x and z one row.
  const { chunks } = await mesh(w, 1, { lod: true, px: 2, y1: 10 });
  const pos = chunks[0].groups[0].pos;
  assert.deepEqual(
    [0, 1, 2].map((a) => Math.max(...pos.filter((_, i) => i % 3 === a)) / 256),
    [21, 11, 21],
  );
  // 10×10 cells on top, 11 cells up each side: 6 of them 1 block thick, one block wide on the far sides.
  assert.equal(facesOf(chunks), 2 * 11 * 11 + 4 * 11 * 6);
});

test('Full plan uses normal solid and translucent faces without changing live status', async () => {
  const w = mesher();
  const glass = { ...PAL[1], n: 'glass', opaque: false, mid: 1, q: PAL[1].q.map((v, i) => (i % 25 === 3 ? 2 : v)) };
  const blocks = fromDense([3, 1, 1], Uint16Array.of(1, 0, 2));
  w.send({
    type: 'load',
    sx: 3,
    sy: 1,
    sz: 1,
    gen: 1,
    blocks,
    pal: [...PAL, glass],
    rects: Float32Array.of(0, 0, 1, 1),
  });
  const status = Uint8Array.of(2, 0, 2);
  let seq = 0;
  const faces = async (options) => {
    const { chunks, failed } = await mesh(w, ++seq, { status, ghosts: 'plan', ...options });
    assert.equal(failed, false);
    return chunks[0].groups.map((g) => g.idx.length / 6);
  };
  assert.deepEqual(await faces({ ghosts: true }), [0, 0, 12]);
  assert.deepEqual(await faces({}), [6, 6, 0]);
  assert.deepEqual(await faces({ ghosts: false }), [0, 0, 0]);
  assert.deepEqual(status, Uint8Array.of(2, 0, 2));
  status[0] = 1;
  assert.deepEqual(await faces({ statusVer: 1 }), [6, 6, 0]);
  assert.deepEqual(await faces({ filter: 'remaining' }), [0, 6, 0]);
  assert.deepEqual(await faces({ filter: 'problems' }), [0, 0, 0]);
  assert.deepEqual(await faces({ iso: 0 }), [6, 0, 0]);
  w.send({ type: 'order', rank: Uint16Array.of(0, 0, 1) });
  assert.deepEqual(await faces({ step: 1, steps: 2 }), [6, 0, 6]);
});

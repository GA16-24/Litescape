// node --test web-dev/mesher.test.mjs — the mesher builds a box in chunks, sends again only the chunks that change,
// and keeps to the face limit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fromDense } from '../src/client/resources/web/sections.js';
import { BufferAttribute, BufferGeometry } from '../src/client/resources/web/vendor/three.module.min.js';

const SRC = readFileSync(new URL('../src/client/resources/web/mesher.js', import.meta.url), 'utf8');

/** The mesher as a page runs it, a classic worker, with what it posts kept in `out`. */
function mesher() {
  const out = [];
  const self = { postMessage: (m, transfer) => out.push(structuredClone(m, { transfer })) };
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

test('plain faces keep their exact linear shades alongside block and status tints', async () => {
  const w = mesher();
  const q = PAL[1].q.slice();
  q[2] = 0x4090ff;
  q[25 + 2] = 0;
  q[50 + 4] = -1;
  w.send({
    type: 'load',
    sx: 1,
    sy: 1,
    sz: 1,
    gen: 1,
    blocks: fromDense([1, 1, 1], new Uint16Array([1])),
    pal: [PAL[0], { ...PAL[1], q }],
    rects: new Float32Array([0, 0, 1, 1]),
  });
  const face = (r, g = r, b = r) => Array(4).fill([r, g, b]).flat();
  const colors = async (status) => {
    const { chunks } = await mesh(w, status, { status: [status], statusVer: status });
    return [...chunks[0].groups[0].col];
  };
  assert.deepEqual(await colors(1), [face(2, 15, 55), face(0), face(255), face(156), face(82), face(82)].flat());
  assert.deepEqual(
    await colors(3),
    [
      face(84, 19, 32),
      face(68, 5, 4),
      face(255, 92, 87),
      face(207, 66, 61),
      face(164, 44, 40),
      face(164, 44, 40),
    ].flat(),
  );
});

function checkSphere(g) {
  if (!g.idx.length) return assert.equal(g.sphere, undefined);
  const geo = new BufferGeometry().setAttribute('position', new BufferAttribute(g.pos, 3));
  geo.computeBoundingSphere();
  assert.deepEqual([...g.sphere], [...geo.boundingSphere.center.toArray(), geo.boundingSphere.radius]);
}

test('solid, translucent and ghost groups match Three.js bounds even outside the block', async () => {
  const w = mesher();
  const q = PAL[1].q.slice(0, 25);
  q[3] = 2;
  q.set([-0.127, 0, 0.5], 5);
  q.set([0.5, 0, 0], 10);
  q.set([1.127, 0, 0.5], 15);
  q.set([0.5, 0, 1], 20);
  const blocks = fromDense([3, 1, 1], new Uint16Array([2, 1, 1]));
  w.send({
    type: 'load',
    sx: 3,
    sy: 1,
    sz: 1,
    gen: 1,
    blocks,
    pal: [...PAL, { ...PAL[1], opaque: false, q }],
    rects: new Float32Array([0, 0, 1, 1]),
  });
  const { chunks } = await mesh(w, 1, { status: new Uint8Array([1, 2, 1]), ghosts: true });
  const { groups } = chunks[0];
  assert.ok(groups.every((g) => g.idx.length));
  for (const g of groups) checkSphere(g);
});

test('a box that is no multiple of 64 meshes to its outside faces, each chunk from its own corner', async () => {
  const [sx, sy, sz] = [70, 20, 66];
  const { chunks } = await mesh(solid([sx, sy, sz]), 1, {});
  assert.deepEqual(chunks.map((c) => c.at.join()).sort(), ['0,0,0', '0,0,64', '64,0,0', '64,0,64']);
  assert.equal(facesOf(chunks), 2 * (sx * sz + sx * sy + sy * sz));
  // Positions come in 1/256 of a block, texture coordinates in 1/65,535, and indices fit in 16 bits.
  for (const c of chunks)
    for (const g of c.groups) {
      checkSphere(g);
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
  checkSphere(chunks[0].groups[0]);
  const pos = chunks[0].groups[0].pos;
  assert.deepEqual(
    [0, 1, 2].map((a) => Math.max(...pos.filter((_, i) => i % 3 === a)) / 256),
    [21, 11, 21],
  );
  // 10×10 cells on top, 11 cells up each side: 6 of them 1 block thick, one block wide on the far sides.
  assert.equal(facesOf(chunks), 2 * 11 * 11 + 4 * 11 * 6);
});

test('shader lighting crosses sections under a roof and returns after a layer cut', async () => {
  const w = mesher();
  const size = [19, 18, 3];
  const [sx, sy, sz] = size;
  const box = new Uint16Array(sx * sy * sz);
  const row = sx * sz;
  box.fill(1, 15 * row, 16 * row);
  box.fill(1, 17 * row);
  for (let z = 0; z < sz; z++) box[17 * row + z * sx] = 0;
  box[16 * row + sx + 18] = 2;
  w.send({
    type: 'load',
    sx,
    sy,
    sz,
    gen: 1,
    blocks: fromDense(size, box),
    pal: [...PAL, { ...PAL[1], light: 15 }],
    rects: new Float32Array([0, 0, 1, 1]),
  });
  w.send({ type: 'ent', ent: new Float32Array([-1, 10500, 10501]) });
  for (const [seq, y1] of [17, 16, 17].entries()) {
    const { chunks } = await mesh(w, seq + 1, { iris: true, y1, separateAo: true });
    const [g] = chunks[0].groups;
    const light = [];
    for (let v = 0; v < g.pos.length / 3; v += 4) {
      const [x, y, z] = g.pos.subarray(v * 3, v * 3 + 3);
      if (g.nrm[v * 3 + 1] !== 127 || y !== 16 || z !== 1) continue;
      assert.deepEqual([...g.idx.subarray((v / 4) * 6, (v / 4 + 1) * 6)], [v, v + 1, v + 2, v, v + 2, v + 3]);
      assert.equal(g.ent[v], 10500);
      light[x] = [...g.lm.subarray(v * 2, v * 2 + 2)];
    }
    assert.deepEqual(
      light,
      Array.from({ length: 18 }, (_, x) => [16 * Math.max(0, x - 3), 16 * (y1 === 16 ? 15 : Math.max(0, 15 - x))]),
    );
  }
});

test('shader quads keep every attribute through buffer growth', async () => {
  const { chunks } = await mesh(solid([18, 19, 23]), 1, { iris: true });
  const [g] = chunks[0].groups;
  assert.equal(g.sphere, undefined);
  const n = 8 * (18 * 19 + 18 * 23 + 19 * 23);
  for (const [field, width] of Object.entries({ pos: 3, uv: 2, nrm: 3, col: 4, tan: 4, mid: 2, lm: 2, mb: 4, ent: 1 }))
    assert.equal(g[field].length, width * n, field);
  assert.equal(g.idx.length, n * 1.5);
  assert.deepEqual([...g.idx.slice(-6)], [n - 4, n - 3, n - 2, n - 4, n - 2, n - 1]);
  assert.ok(g.mid.every((v) => v === 0.5));
  assert.ok(g.ent.every((v) => v === -1));
});

test('switching zones clips both sides of a chunk boundary and restores the original layer and colors', async () => {
  const w = solid([66, 3, 4]);
  const layer = { y0: 1, y1: 1 };
  const east = { min: [63, 0, 1], max: [64, 2, 2] };
  const west = { min: [0, 1, 1], max: [0, 1, 1] };
  const status = new Uint8Array(66 * 3 * 4).fill(1);
  status[(1 * 4 + 1) * 66] = 3;
  const original = await mesh(w, 1, layer);
  const gate = await mesh(w, 2, { zone: east });
  assert.equal(facesOf(gate.chunks), 32);
  assert.equal(gate.chunks.filter((c) => facesOf([c])).length, 2);
  const single = await mesh(w, 3, { zone: west });
  const wrong = await mesh(w, 4, { zone: west, status, statusVer: 1 });
  assert.equal(facesOf(single.chunks), 6);
  assert.equal(facesOf(wrong.chunks), 6);
  assert.notDeepEqual(wrong.chunks[0].groups[0].col, single.chunks[0].groups[0].col);
  const slice = await mesh(w, 5, { zone: east, status, statusVer: 1, ...layer });
  assert.equal(facesOf(slice.chunks), 16);
  assert.deepEqual((await mesh(w, 6, layer)).chunks, original.chunks);
});

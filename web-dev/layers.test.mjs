// node --test web-dev/layers.test.mjs — block-entity layers (banner patterns) drawn over parts of a block's model, and
// the items campfires and shelves show.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layerQuads, layerTextures, placedQuads } from '../src/client/resources/web/layers.js';
import { fromDense } from '../src/client/resources/web/sections.js';

// A one-block view: a quad facing +z at z = 0.5 is the cloth (part 0); the quad before it is the pole.
const quad = (tex, z) => [tex, -1, -1, 1, 3, 0, 1, z, 0, 0, 0, 0, z, 0, 1, 1, 0, z, 1, 1, 1, 1, z, 1, 0];
const view = () => ({
  size: [1, 1, 1],
  origin: [10, 64, 20],
  sec: fromDense([1, 1, 1], Uint16Array.of(1)),
  tex: [{ id: 'minecraft:entity/banner_base' }, { id: 'minecraft:entity/banner/base' }],
  palette: [{ air: true }, { q: [quad(0, 0.4), quad(1, 0.5)], parts: [[1, 1]] }],
  layers: {
    '10,64,20': [
      [0, 'minecraft:entity/banner/cross', 0xb02e26],
      [0, 'minecraft:entity/banner/border', 0x3c44aa],
    ],
  },
});

test('patterns go over the cloth only, in their dye, each a little further out', () => {
  const v = view();
  assert.deepEqual(layerTextures(v), ['minecraft:entity/banner/cross', 'minecraft:entity/banner/border']);
  v.tex.push({ id: 'minecraft:entity/banner/cross' }, { id: 'minecraft:entity/banner/border' });
  const q = layerQuads(v).get(0);
  assert.equal(q.length, 50);
  assert.deepEqual([q[0], q[2], q[25], q[27]], [2, 0xb02e26, 3, 0x3c44aa]);
  assert.ok(q[7] > 0.5 && q[32] > q[7], `z ${q[7]}, ${q[32]}`);
});

test('a layer whose texture is missing, or a block without that part or any model, adds nothing', () => {
  const v = view();
  assert.equal(layerQuads(v).size, 0);
  v.palette[1].parts = undefined;
  v.tex.push({ id: 'minecraft:entity/banner/cross' });
  assert.equal(layerQuads(v).size, 0);
  // A banner broken in Litematica's schematic edit mode leaves its block entity, and so its layers, over air.
  v.sec = fromDense([1, 1, 1], Uint16Array.of(0));
  assert.equal(layerQuads(v).size, 0);
});

// A look of one quad facing +z, as the item recorder sends it: a square from y lo to y hi, its UVs the whole image's.
const look = (lo = -0.5, hi = 0.5, flags = 0) => [
  ['minecraft:item/beef', flags, -1, 1, 3, -0.5, lo, 0, 0, 1, 0.5, lo, 0, 1, 1, 0.5, hi, 0, 1, 0, -0.5, hi, 0, 0, 0],
];
const holder = (n, p, placed, looks) => ({
  size: [1, 1, 1],
  origin: [0, 0, 0],
  sec: fromDense([1, 1, 1], Uint16Array.of(1)),
  tex: [{ id: 'minecraft:item/beef' }],
  palette: [{ air: true }, { n, p, q: [] }],
  placed: { '0,0,0': placed },
  looks,
});
const atlas = (whole = [0, 0, 1, 1]) => ({ rects: Float32Array.of(0, 0, 1, 1), whole: Float32Array.from(whole) });
const corners = (q, at) => [0, 1, 2, 3].map((k) => q.slice(at + 5 + k * 5, at + 10 + k * 5));
const centre = (q) => [0, 1, 2].map((c) => corners(q, 0).reduce((s, v) => s + v[c], 0) / 4);

test("a campfire's items lie flat in its corners, turned with the slot, as CampfireRenderer puts them", () => {
  const v = holder(
    'minecraft:campfire',
    'facing=south,lit=true',
    [
      [0, 'a'],
      [1, 'a'],
    ],
    { a: look() },
  );
  const q = placedQuads(v, atlas()).get(0);
  assert.equal(q.length, 50);
  const near = (a, b) => a.every((x, k) => Math.abs(x - b[k]) < 1e-6);
  assert.ok(near(centre(q), [0.1875, 0.44921875, 0.1875]), `${centre(q)}`);
  assert.ok(near(centre(q.slice(25)), [0.8125, 0.44921875, 0.1875]), `${centre(q.slice(25))}`);
  assert.ok([0, 1].includes(q[4]), 'lying flat, it shades as a top or bottom face');
  assert.equal(placedQuads(holder('minecraft:chest', 'facing=south', [[0, 'a']], { a: look() }), atlas()).size, 0);
});

test("a shelf's item sits on its bottom or centred on its middle, by its height", () => {
  const ys = (bottom) => {
    const q = placedQuads(
      holder('minecraft:oak_shelf', 'facing=north', [[1, 'a', bottom]], { a: look(-0.25, 0.75) }),
      atlas(),
    ).get(0);
    const y = corners(q, 0).map((c) => c[1]);
    return [Math.min(...y), Math.max(...y)].map((n) => Math.round(n * 1e6) / 1e6);
  };
  assert.deepEqual(ys(1), [0.25, 0.5]);
  assert.deepEqual(ys(undefined), [0.375, 0.625]);
});

test("a look's texture in a one-frame slot reads its first frame; a two-sided quad gets a back; a glowing one is lit fully; a missing texture adds nothing", () => {
  const v = holder('minecraft:campfire', 'facing=north', [[2, 'a']], { a: look(-0.5, 0.5, 2) });
  const q = placedQuads(v, atlas([0, 0, 1, 2])).get(0); // the image is two frames tall; its slot holds the first
  assert.equal(q.length, 50);
  assert.deepEqual([q[8], q[9], q[13], q[14]], [0, 2, 1, 2]);
  v.looks.a = look(-0.5, 0.5, 1);
  assert.deepEqual(
    Array.from(placedQuads(v, atlas()).get(0).slice(0, 5)),
    [0, -2, -1, 1, -1],
    'a glowing quad is lit fully',
  );
  v.tex = [];
  assert.equal(placedQuads(v, atlas()).size, 0);
});

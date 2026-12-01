// node --test web-dev/layers.test.mjs — block-entity layers (banner patterns) drawn over parts of a block's model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layerQuads, layerTextures } from '../src/client/resources/web/layers.js';

// A one-block view: a quad facing +z at z = 0.5 is the cloth (part 0); the quad before it is the pole.
const quad = (tex, z) => [tex, -1, -1, 1, 3, 0, 1, z, 0, 0, 0, 0, z, 0, 1, 1, 0, z, 1, 1, 1, 1, z, 1, 0];
const view = () => ({
  size: [1, 1, 1],
  origin: [10, 64, 20],
  blocks16: Uint16Array.of(1),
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
  v.blocks16 = Uint16Array.of(0);
  assert.equal(layerQuads(v).size, 0);
});

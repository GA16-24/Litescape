// Run with: node --test desktop/replace.test.mjs
// The fixtures are the game test's cottage and its copy written by replaceBlocks; the game test reads the copy back
// with Litematica on every Minecraft line. Regenerate the copy with: node desktop/replace.test.mjs --write
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { readNbt, stateKey } from './litematic.js';
import { replaceBlocks } from './replace.js';

const dir = new URL('../src/gametest/resources/litescape/', import.meta.url);
const source = fs.readFileSync(new URL('cottage.litematic', dir));
const copy = new URL('cottage-replaced.litematic', dir);
const STATES = new Map([
  ['minecraft:oak_planks', { n: 'minecraft:spruce_planks', p: '', be: '' }],
  // becomes a state the palette already has
  [
    'minecraft:trapped_chest[facing=north,type=single,waterlogged=false]',
    { n: 'minecraft:chest', p: 'facing=north,type=single,waterlogged=false', be: 'minecraft:chest' },
  ],
  [
    'minecraft:chest[facing=south,type=single,waterlogged=false]',
    { n: 'minecraft:barrel', p: 'facing=south,open=false', be: 'minecraft:barrel' },
  ],
  [
    'minecraft:birch_sign[rotation=6,waterlogged=false]',
    { n: 'minecraft:spruce_sign', p: 'rotation=6,waterlogged=false', be: 'minecraft:sign' },
  ],
  ['minecraft:ender_chest[facing=north,waterlogged=false]', { n: 'minecraft:stone', p: '', be: '' }],
]);

if (process.argv.includes('--write')) fs.writeFileSync(copy, replaceBlocks(source, STATES));

const json = (v) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x));
const region = (root) => Object.values(root.Regions)[0];
const at = (r, x, y, z) => r.TileEntities.find((e) => e.x === x && e.y === y && e.z === z);

test('the committed copy is what replaceBlocks writes', () => {
  assert.ok(zlib.gunzipSync(replaceBlocks(source, STATES)).equals(zlib.gunzipSync(fs.readFileSync(copy))));
});

test('swapped states change in the palette and the block entities under them follow', () => {
  const before = region(readNbt(source));
  const after = region(readNbt(replaceBlocks(source, STATES)));
  const keys = after.BlockStatePalette.map(stateKey);
  assert.equal(keys.length, before.BlockStatePalette.length);
  assert.ok(!keys.includes('minecraft:oak_planks') && keys.includes('minecraft:spruce_planks'));
  assert.equal(keys.filter((k) => k === 'minecraft:chest[facing=north,type=single,waterlogged=false]').length, 2);
  // the chest with bread is a barrel with the bread
  assert.equal(at(after, 6, 3, 6).id, 'minecraft:barrel');
  assert.equal(json(at(after, 6, 3, 6).Items), json(at(before, 6, 3, 6).Items));
  assert.equal(at(after, 3, 3, 1).id, 'minecraft:chest');
  // a sign keeps its text; stone has no block entity
  assert.equal(json(at(after, 17, 3, 1)), json(at(before, 17, 3, 1)));
  assert.equal(at(after, 4, 3, 1), undefined);
  assert.equal(after.TileEntities.length, before.TileEntities.length - 1);
  assert.equal(json(after.BlockStates), json(before.BlockStates));
  const rest = (r) => json({ ...r, Regions: undefined });
  assert.equal(rest(readNbt(replaceBlocks(source, STATES))), rest(readNbt(source)));
});

test('no swaps copy the file byte for byte', () => {
  assert.ok(zlib.gunzipSync(replaceBlocks(source, new Map())).equals(zlib.gunzipSync(source)));
});

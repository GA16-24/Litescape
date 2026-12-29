import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { readLitematic } from '../src/client/resources/web/schematic.js';
import { nbt, overlap, pack } from './nbt-fixture.mjs';
import { blockDigest, replaceCells } from './replace.js';

function stored(gz) {
  const raw = gunzipSync(gz);
  return { ...readLitematic(raw, undefined, true), raw };
}

const log = 'minecraft:spruce_log';
const axis = 'axis=z';
const target = { id: log, properties: { axis: 'z' } };
const stone = 'minecraft:stone';
const table = {
  states: {
    [stone]: { n: stone },
    [`${log}[${axis}]`]: { n: log, p: axis },
    'minecraft:air': { n: 'minecraft:air' },
  },
};
const change = (i, indices) => [i, log, axis, indices];
const origin = { x: 0, y: 0, z: 0 };

test('every packed slot survives palette growth, including unselected cells crossing a word', () => {
  for (const bits of [2, 3, 4, 5, 6, 7, 8]) {
    const palette = Array.from({ length: 2 ** bits }, (_, i) => ({ id: `mod:block_${i}` }));
    const values = Array.from({ length: 257 }, (_, i) => (i * 17) % palette.length);
    const region = {
      Position: origin,
      Size: { x: -values.length, y: 1, z: 1 },
      BlockStatePalette: palette,
      BlockStates: pack(values, bits),
    };
    const root = { Regions: { test: region } };
    const before = stored(nbt(root));
    const indices = [0, 21, 42, 63, 256];
    const result = replaceCells(
      before,
      table,
      indices.map((i) => change(values[i] + 1, [i])),
      indices.length,
    );
    for (const i of indices) values[i] = palette.length;
    palette.push(target);
    region.BlockStates = pack(values, bits + 1);
    assert.deepEqual(gunzipSync(result.out), gunzipSync(nbt(root)));
    assert.equal(result.blocks, blockDigest(stored(result.out)));
    values[1] = 0;
    region.BlockStates = pack(values, bits + 1);
    assert.notEqual(result.blocks, blockDigest(stored(nbt(root))));
  }
});

test('same-width edits reuse slots and leave padding bits untouched across signed regions', () => {
  const palette = [{ id: stone }, target, { id: 'minecraft:air' }, { id: 'mod:b' }, { id: 'mod:c' }];
  const make = (x, values) => ({
    Position: { x, y: -3, z: 4 },
    Size: { x: -values.length, y: -1, z: -1 },
    BlockStatePalette: palette,
    BlockStates: pack(values, 3),
  });
  const a = make(-4, [0]);
  const b = make(20, Array(23).fill(0));
  b.BlockStates[1] |= 1n << 62n;
  const root = {
    Regions: new Map([
      ['屋顶', b],
      ['1', a],
      ['air', make(19, [2])],
    ]),
  };
  const source = stored(nbt(root));
  const result = replaceCells(source, table, [change(1, [0, 23, 24])], 3);
  a.BlockStates[0] = 1n;
  b.BlockStates[0] = 1n << 63n;
  b.BlockStates[1] |= 1n << 2n;
  assert.deepEqual(gunzipSync(result.out), gunzipSync(nbt(root)));
  assert.equal(blockDigest(stored(result.out)), result.blocks);
});

test('refuse touched or unlocatable inventories and scheduled ticks, verify untouched lists on readback', () => {
  for (const field of ['TileEntities', 'PendingBlockTicks', 'PendingFluidTicks']) {
    const data = { ...origin, id: 'mod:container', Items: [{ id: 'minecraft:diamond', count: 11 }], Time: 23n };
    const region = {
      Position: origin,
      Size: { x: -2, y: 1, z: 1 },
      BlockStatePalette: [{ Name: 'mod:container' }, { Name: stone }],
      BlockStates: pack([0, 1], 2),
      [field]: [data],
    };
    const root = { Regions: { test: region }, Custom: { opaque: Buffer.from([0, 255]) } };
    const source = stored(nbt(root));
    assert.deepEqual(replaceCells(source, table, [change(1, [0])], 1), { unsafeEntity: true });
    const result = replaceCells(source, table, [change(2, [1])], 1);
    region.BlockStatePalette.push({ Name: log, Properties: { axis: 'z' } });
    region.BlockStates = pack([0, 2], 2);
    assert.deepEqual(gunzipSync(result.out), gunzipSync(nbt(root)));
    assert.equal(result.blocks, blockDigest(stored(nbt(root))));
    root.Custom.opaque[0]++;
    assert.notEqual(result.blocks, blockDigest(stored(nbt(root))));
    root.Custom.opaque[0]--;
    data.Items[0].count--;
    assert.notEqual(result.blocks, blockDigest(stored(nbt(root))));
    delete data.x;
    assert.deepEqual(replaceCells(stored(nbt(root)), table, [[3, stone, '', [1]]], 1), { unsafeEntity: true });
  }
});

test('spatial edits require the exact original block and unique bounded net changes', () => {
  const row = change(1, [0]);
  assert.deepEqual(replaceCells(stored(overlap()), table, [row], 1), { overlap: true });
  const source = stored(overlap({ x: 3 }));
  assert.deepEqual(replaceCells(source, table, [row], 1048577), { tooMany: true });
  assert.deepEqual(replaceCells(source, table, [row], 2), { invalid: true });
  for (const cells of [
    null,
    [],
    [null],
    [row.slice(0, 3)],
    [change(1, [])],
    [row, row],
    [change(1, [0, 0])],
    [change(1, [-1])],
    [change(1, [4])],
    [change(1, [0.5])],
    [change(1, ['0'])],
    [change(2, [0])],
    [change(0, [2])],
    [[1, 'minecraft:air', '', [0]]],
    [[3, stone, '', [3]]],
    [[1, log, 'axis=y', [0]]],
    [[1, `${log}[${axis}]`, '', [0]]],
  ])
    assert.deepEqual(replaceCells(source, table, cells, cells?.length || 1), { invalid: true });
});

// Run with: node --test desktop/farm.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { farmNotice, jobOf, viewOf } from './farm.js';

const schematic = {
  size: [2, 1, 1],
  palette: [{ id: 'minecraft:air' }],
  blocks: new Uint16Array(2),
  dataVersion: 5023,
};
const job = (query) => jobOf(schematic, 'f1', new URLSearchParams(query));

test('a farm job keeps the chosen containers full', () => {
  const j = job('ticks=72000&flip=1,64,0&feed=0,64,0,minecraft:raw_iron;1,65,0,minecraft:coal');
  assert.deepEqual(j.feed, [
    [0, 64, 0, 'minecraft:raw_iron'],
    [1, 65, 0, 'minecraft:coal'],
  ]);
  assert.deepEqual(j.flips, [[1, 64, 0]]);
  assert.deepEqual(job('ticks=72000').feed, []);
});

test('a farm job refuses what the viewer could not have sent', () => {
  assert.throws(() => job('ticks=72000&feed=0,64,0,minecraft:Raw Iron'), /Unknown item/);
  assert.throws(() => job('ticks=72000&feed=0,64,minecraft:coal'), /Bad coordinates/);
  assert.throws(() => job('ticks=5'), /between/);
});

test("blocks the block table doesn't know stay in the view, listed by id", () => {
  // A modded block and a pre-1.19 leaf without waterlogged: neither is a state the table has.
  const s = {
    size: [3, 1, 1],
    palette: [
      { id: 'minecraft:air' },
      { Name: 'minecraft:stone' },
      { Name: 'create:cogwheel', Properties: { axis: 'y' } },
      { Name: 'minecraft:oak_leaves', Properties: { distance: '7', persistent: 'true' } },
    ],
    blocks: new Uint16Array([1, 2, 3]),
  };
  const table = {
    tex: [{ id: 'minecraft:block/stone' }],
    states: {
      'minecraft:air': { n: 'minecraft:air', p: '', air: true },
      'minecraft:stone': { n: 'minecraft:stone', p: '', air: false, q: [[0, 1]] },
    },
  };
  const v = viewOf(s, table, 'f1');
  assert.deepEqual(v.unknown, ['create:cogwheel', 'minecraft:oak_leaves']);
  assert.deepEqual(
    v.palette.map((e) => [e.n, e.p, e.q?.length]),
    [
      ['minecraft:air', '', undefined],
      ['minecraft:stone', '', 1],
      ['create:cogwheel', 'axis=y', 0],
      ['minecraft:oak_leaves', 'distance=7,persistent=true', 0],
    ],
  );
});

test('a farm test that ends gets one notification naming the farm, shown only in the background', () => {
  assert.deepEqual(farmNotice({ state: 'done' }, 'Iron farm', false), {
    show: true,
    title: 'Iron farm: farm test finished',
    body: 'Click to see what it made in the Farm Test window.',
  });
  assert.deepEqual(farmNotice({ state: 'error', error: 'Out of memory' }, 'Iron farm', false), {
    show: true,
    title: 'Iron farm: farm test failed',
    body: 'Out of memory',
  });
  assert.equal(farmNotice({ state: 'done' }, 'Iron farm', true).show, false, 'the player is looking at the window');
  assert.equal(farmNotice({ state: 'error' }, 'Iron farm', false), null, 'the message comes in the next line');
  assert.equal(farmNotice({ state: 'error', error: '' }, 'Iron farm', false).show, true);
  assert.equal(farmNotice({ state: 'stopped' }, 'Iron farm', false).show, false, 'the player clicked Stop');
  for (const state of ['server', 'sent', 'clearing', 'pasting', 'running'])
    assert.equal(farmNotice({ state }, 'Iron farm', false), null, state);
});

// node --test web-dev/swap.test.mjs — swapping one block for another across a view: which state each one becomes,
// what happens to textures and block-entity data, and that the original palette stays as it was for undo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromDense } from '../src/client/resources/web/sections.js';
import {
  applySwaps,
  carry,
  currentSwapView,
  keepsData,
  losesData,
  remainingSwaps,
  withData,
} from '../src/client/resources/web/swap.js';

const states = (n, keys, def, tex = 0) => {
  let list = [''];
  for (const [k, vs] of Object.entries(keys)) list = list.flatMap((p) => vs.map((v) => `${p ? `${p},` : ''}${k}=${v}`));
  return { states: list.map((p) => ({ n, p, q: [[tex, 0]] })), def, tex: [{ id: `minecraft:block/${n.slice(10)}` }] };
};
const stairKeys = {
  facing: ['north', 'south', 'east', 'west'],
  half: ['top', 'bottom'],
  shape: ['straight', 'inner_left'],
  waterlogged: ['true', 'false'],
};
const stone = states(
  'minecraft:stone_brick_stairs',
  stairKeys,
  'facing=north,half=bottom,shape=straight,waterlogged=false',
);
const slab = states(
  'minecraft:oak_slab',
  { type: ['top', 'bottom', 'double'], waterlogged: ['true', 'false'] },
  'type=bottom,waterlogged=false',
);
const planks = states('minecraft:spruce_planks', {}, '');

test('a swap keeps the properties both blocks have and takes the defaults for the rest', () => {
  const p = 'facing=east,half=top,shape=inner_left,waterlogged=true';
  assert.equal(carry(p, stone).p, p);
  assert.equal(carry('type=top,waterlogged=true', slab).p, 'type=top,waterlogged=true');
  // a stair becoming a slab keeps waterlogged and gets the slab's default type
  assert.equal(carry(p, slab).p, 'type=bottom,waterlogged=true');
  assert.equal(carry(p, planks).p, '');
  // a value the target doesn't accept takes its default too
  assert.equal(
    carry('type=double,waterlogged=false', stone).p,
    'facing=north,half=bottom,shape=straight,waterlogged=false',
  );
});

test('block-entity data carries over within one type, and between chests and barrels', () => {
  assert.ok(keepsData('minecraft:oak_sign', 'minecraft:sign', 'minecraft:spruce_sign', 'minecraft:sign'));
  assert.ok(keepsData('minecraft:chest', 'minecraft:chest', 'minecraft:barrel', 'minecraft:barrel'));
  assert.ok(keepsData('minecraft:stone', '', 'minecraft:dirt', undefined));
  assert.ok(!keepsData('minecraft:chest', 'minecraft:chest', 'minecraft:hopper', 'minecraft:hopper'));
  assert.ok(!keepsData('minecraft:oak_sign', 'minecraft:sign', 'minecraft:stone', ''));
});

test('swaps apply in order to the build only, share target entries and add only the textures they need', () => {
  const air = { n: 'minecraft:air', p: '', air: true };
  const cobble = (p) => ({ n: 'minecraft:cobblestone_stairs', p, q: [[0, 0]] });
  const original = [
    air,
    cobble('facing=east,half=top,shape=straight,waterlogged=false'),
    cobble('facing=west,half=bottom,shape=straight,waterlogged=false'),
    { n: 'minecraft:oak_planks', p: '', q: [[1, 0]] },
    cobble('facing=east,half=top,shape=straight,waterlogged=false'), // surroundings from here on
  ];
  const data = {
    palette: original.slice(),
    tex: [{ id: 'minecraft:block/cobblestone' }, { id: 'minecraft:block/oak_planks' }],
    terrainFrom: 4,
  };
  const blocks = new Map([
    ['minecraft:stone_brick_stairs', stone],
    ['minecraft:spruce_planks', planks],
    ['minecraft:oak_planks', states('minecraft:oak_planks', {}, '', 0)],
  ]);
  const changed = applySwaps(
    data,
    [
      { from: 'minecraft:cobblestone_stairs', to: 'minecraft:stone_brick_stairs' },
      { from: 'minecraft:oak_planks', to: 'minecraft:spruce_planks' },
    ],
    blocks,
  );
  assert.deepEqual(changed, [[1, 2], [3]]);
  assert.deepEqual(
    data.palette.map((e) => e.n && `${e.n} ${e.p}`),
    [
      'minecraft:air ',
      'minecraft:stone_brick_stairs facing=east,half=top,shape=straight,waterlogged=false',
      'minecraft:stone_brick_stairs facing=west,half=bottom,shape=straight,waterlogged=false',
      'minecraft:spruce_planks ',
      'minecraft:cobblestone_stairs facing=east,half=top,shape=straight,waterlogged=false',
    ],
  );
  assert.deepEqual(
    data.tex.map((t) => t.id),
    [
      'minecraft:block/cobblestone',
      'minecraft:block/oak_planks',
      'minecraft:block/stone_brick_stairs',
      'minecraft:block/spruce_planks',
    ],
  );
  assert.deepEqual(data.palette[1].q, [[2, 0]]);
  assert.deepEqual(data.palette[3].q, [[3, 0]]);
  // the original is untouched, so undo can start from it again
  assert.equal(original[1].n, 'minecraft:cobblestone_stairs');
  assert.deepEqual(original[1].q, [[0, 0]]);
  // oak -> spruce, then spruce -> oak: the second swap sees the first one's result
  const back = { palette: original.slice(), tex: data.tex.slice(0, 2) };
  applySwaps(
    back,
    [
      { from: 'minecraft:oak_planks', to: 'minecraft:spruce_planks' },
      { from: 'minecraft:spruce_planks', to: 'minecraft:oak_planks' },
    ],
    blocks,
  );
  assert.equal(back.palette[3].n, 'minecraft:oak_planks');
});

test('only blocks of the swapped kind count as holding data', () => {
  const data = {
    size: [2, 1, 1],
    origin: [10, 64, 10],
    sec: fromDense([2, 1, 1], new Uint16Array([1, 2])),
    palette: [null, { n: 'minecraft:chest' }, { n: 'minecraft:oak_sign' }],
    contents: { '10,64,10': [[0, 1, 'Stone', 'minecraft:block/stone']] },
    signs: { '11,64,10': {}, '99,64,10': {} },
  };
  assert.equal(withData(data, 'minecraft:chest'), 1);
  assert.equal(withData(data, 'minecraft:oak_sign'), 1);
  assert.equal(withData(data, 'minecraft:stone'), 0);
});

test('a shared preview rechecks retained swaps on reload and treats unavailable contents as unknown', () => {
  const chest = { n: 'minecraft:chest', be: 'minecraft:chest' };
  const barrel = { n: 'minecraft:barrel', be: 'minecraft:barrel' };
  const original = [null, chest];
  const data = {
    size: [1, 1, 1],
    origin: [10, 64, 10],
    sec: fromDense([1, 1, 1], new Uint16Array([1])),
    palette: [null, { n: 'minecraft:stone' }],
    contents: {},
  };
  assert.equal(losesData(data, original), null);
  data.contents['10,64,10'] = [[0, 1, 'Bread', 'minecraft:item/bread']];
  assert.equal(losesData(data, original), 'minecraft:stone');
  delete data.contents;
  assert.equal(losesData(data, original), 'minecraft:stone');
  data.palette[1] = barrel;
  assert.equal(losesData(data, original), null);
});

test("a lectern's Book protects it from replacement with stone even without displayable Items", () => {
  const lectern = { n: 'minecraft:lectern', be: 'minecraft:lectern' };
  const data = {
    size: [1, 1, 1],
    origin: [49, -59, 3],
    sec: fromDense([1, 1, 1], new Uint16Array([1])),
    palette: [null, lectern],
    contents: { '49,-59,3': [] },
  };
  assert.equal(withData(data, lectern.n), 1);
  assert.equal(losesData({ ...data, palette: [null, { n: 'minecraft:stone' }] }, data.palette), 'minecraft:stone');
});

test('an open sender applies an accepted exchange once and keeps later edits', () => {
  const oak = 'minecraft:oak_planks',
    birch = 'minecraft:birch_planks',
    spruce = 'minecraft:spruce_planks';
  const blocks = new Map([oak, birch, spruce].map((id) => [id, states(id, {}, '')]));
  const list = [
    { from: oak, to: birch },
    { from: spruce, to: oak },
    { from: birch, to: spruce },
  ];
  const sent = { id: 'mine', list };
  const data = { tex: [], palette: [oak, spruce].map((n) => ({ n, p: '' })) };
  applySwaps(data, list, blocks);
  applySwaps(data, remainingSwaps(list, sent, 'mine'), blocks);
  assert.deepEqual(
    data.palette.map((e) => e.n),
    [spruce, oak],
  );
  const extra = { from: spruce, to: birch };
  assert.deepEqual(remainingSwaps([...list, extra], sent, 'mine'), [extra]);
  assert.equal(remainingSwaps(list, sent, 'other'), list);
  assert.equal(remainingSwaps(list, sent, undefined), list);
  const edited = list.slice(1);
  assert.equal(remainingSwaps(edited, sent, 'mine'), edited);
  assert.equal(remainingSwaps(undefined, undefined, 'mine'), undefined);
});

test('stale Undo and Reset cannot touch a later swap before or during the accepted copy download', () => {
  const first = { from: 'oak', to: 'spruce' };
  const later = { from: 'stone', to: 'bricks' };
  const list = [first, later];
  const view = { data: { scope: 'v1', swapList: list, loadToken: Symbol() }, loadingKey: null };
  assert.ok(currentSwapView(view, 'v1', list));
  const remaining = remainingSwaps(list, { id: 'mine', list: [first] }, 'mine');
  assert.deepEqual(remaining, [later]);
  assert.ok(!currentSwapView(view, 'v1', remaining));
  assert.ok(!currentSwapView(view, 'v2', list));
  assert.ok(!currentSwapView(view, 'v2', remaining));
  view.loadingKey = Symbol();
  assert.ok(!currentSwapView(view, 'v2', remaining));
  assert.ok(!currentSwapView(view, 'v1', list));
  view.data = { scope: 'v2', swapList: remaining, loadToken: view.loadingKey };
  assert.ok(currentSwapView(view, 'v2', remaining));
});

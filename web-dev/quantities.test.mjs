import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundles, itemAmounts } from '../src/client/resources/web/quantities.js';
import { rawMaterials } from '../src/client/resources/web/raw.js';
import { eachBlock, fromDense, sections, set } from '../src/client/resources/web/sections.js';
import { applySwaps } from '../src/client/resources/web/swap.js';
import { placedItems, stateShortfalls } from '../src/client/resources/web/walk.js';

const state = (name, props = '') => ({ n: `minecraft:${name}`, p: props });
const air = { ...state('air'), air: true };
const amounts = (view) => {
  const amount = itemAmounts(view);
  const result = [];
  eachBlock(view.sec, (index, entry, _slot, col, row, layer) => {
    result[index] = amount(entry, col, row, layer);
  });
  return result;
};

test('vanilla count properties are bounded and specific to the block', () => {
  for (const [name, props, expected] of [
    ['candle', 'candles=4,lit=true', 4],
    ['light_blue_candle', 'lit=false,candles=2', 2],
    ['sea_pickle', 'pickles=3,waterlogged=true', 3],
    ['turtle_egg', 'eggs=4,hatch=1', 4],
    ['pink_petals', 'flower_amount=3', 3],
    ['wildflowers', 'flower_amount=4', 4],
    ['leaf_litter', 'segment_amount=2', 2],
    ['snow', 'layers=8', 8],
    ['oak_slab', 'type=double,waterlogged=false', 2],
    ['stone_slab', 'type=top', 1],
    ['resin_clump', 'down=true,north=true,waterlogged=true', 2],
    ['glow_lichen', 'east=true,waterlogged=true,west=true,up=true', 3],
    ['sculk_vein', 'up=false', 1],
    ['vine', 'east=true,north=true', 2],
    ['vine', 'up=true,west=true,down=true', 2],
    ['chest', 'type=left', 1],
    ['cake', 'bites=5', 1],
    ['snow', 'layers=9', 1],
    ['candle', 'candles=0', 1],
    ['candle', 'candles=2x', 1],
    ['turtle_egg', 'eggs=1000000', 1],
    ['sea_pickle', '', 1],
    ['stone', 'candles=4', 1],
  ]) {
    const view = { sec: fromDense([1, 1, 1], [1]), palette: [air, state(name, props)] };
    assert.deepEqual(amounts(view), [expected], name);
  }
});

test('only matching pairs count once; cropped halves and halves adjoining terrain still cost one', () => {
  for (const name of ['oak_door', 'iron_door', 'small_dripleaf', 'sunflower', 'tall_grass', 'pitcher_crop']) {
    const lower = state(name, 'half=lower');
    const upper = state(name, 'half=upper');
    const palette = [air, lower, upper, { ...lower, t: true }, state('lilac', 'half=lower'), null];
    const sec = fromDense([5, 2, 1], [1, 3, 4, 2, 5, 2, 2, 2, 2, 2]);
    assert.deepEqual(amounts({ sec, palette }), [1, 0, 1, 1, 0, 0, 1, 1, 1, 1], name);
  }
});

test('bed heads look for a matching foot in bounds, including across a sparse section boundary', () => {
  const bed = (part, facing) => state('red_bed', `part=${part},facing=${facing}`);
  const palette = [air, bed('foot', 'east'), bed('head', 'east'), bed('head', 'west'), bed('foot', 'west')];
  const sec = sections([17, 1, 2]);
  set(sec, 15, 0, 0, 1);
  set(sec, 16, 0, 0, 2);
  set(sec, 0, 0, 1, 2);
  set(sec, 1, 0, 1, 3);
  set(sec, 2, 0, 1, 4);
  set(sec, 3, 0, 1, 2);
  assert.deepEqual(amounts({ sec, palette }).slice(15), [1, 0, 1, 0, 1, 1]);
  const north = [air, bed('head', 'north'), bed('foot', 'north')];
  assert.deepEqual(amounts({ sec: fromDense([1, 1, 2], [1, 2]), palette: north }), [0, 1]);
});

test('a swap uses the new palette and does not change occupied positions or terrain', () => {
  const source = state('stone_slab', 'type=double');
  const view = {
    palette: [air, source, { ...source, t: true }, { n: 'mod:stone_slab', p: 'type=double' }],
    terrainFrom: 2,
    sec: fromDense([4, 1, 1], [1, 1, 2, 3]),
    tex: [],
  };
  assert.deepEqual(amounts(view), [2, 2, 0, 1]);
  const target = state('stone');
  applySwaps(view, [{ from: source.n, to: target.n }], new Map([[target.n, { states: [target], tex: [] }]]));
  assert.deepEqual(amounts(view), [1, 1, 0, 1]);
});

test('a sparse billion-cell build checks only the populated sections for a pair', () => {
  const sec = sections([1024, 1024, 1024]);
  const palette = [air, state('oak_door', 'half=lower'), state('oak_door', 'half=upper')];
  set(sec, 1023, 1007, 1023, 1);
  set(sec, 1023, 1008, 1023, 2);
  const amount = itemAmounts({ sec, palette });
  assert.equal(amount(1, 1023, 1007, 1023), 1);
  assert.equal(amount(2, 1023, 1008, 1023), 0);
  assert.equal(sec.used, 2);
});

test('a partially built double slab needs one item, not two, before rounding recipes', () => {
  const slab = state('stone_slab', 'type=double');
  const palette = [air, slab, state('stone_slab', 'type=bottom')];
  const view = { sec: fromDense([5, 1, 1], [1, 1, 1, 1, 2]), palette };
  const status = Uint8Array.of(1, 4, 2, 2, 2);
  const shortfalls = stateShortfalls(status, [1]);
  const missing = amounts(view).map((amount, index) => amount - placedItems(status[index], amount, shortfalls[index]));
  assert.deepEqual(missing, [0, 1, 2, 2, 1]);
  const need = new Map([[slab.n, missing.reduce((total, value) => total + value, 0)]]);
  const result = rawMaterials(need, { [slab.n]: { r: [[6, ['stone'], ['stone'], ['stone']]] } });
  assert.equal(result.raw.get('stone'), 3);
  assert.equal(result.left.size, 0);
});

test('stacks and shulkers use item limits, with fallbacks for older views', () => {
  assert.deepEqual(bundles(15, 'minecraft:oak_sign'), []);
  assert.deepEqual(bundles(17, 'minecraft:oak_hanging_sign'), [0, 1, 1]);
  assert.deepEqual(bundles(432, 'minecraft:oak_sign'), [1, 0, 0]);
  assert.deepEqual(bundles(449, 'minecraft:red_banner'), [1, 1, 1]);
  assert.deepEqual(bundles(28, 'minecraft:red_bed'), [1, 0, 1]);
  assert.deepEqual(bundles(64, 'minecraft:shulker_box'), []);
  assert.deepEqual(bundles(64, 'minecraft:blue_shulker_box', 1), []);
  assert.deepEqual(bundles(16, 'minecraft:snowball'), [0, 1, 0]);
  assert.deepEqual(bundles(64, undefined), [0, 1, 0]);
  assert.deepEqual(bundles(28, 'minecraft:hopper_minecart'), [1, 0, 1]);
  assert.deepEqual(bundles(1793, 'minecraft:stone'), [1, 1, 1]);
  assert.deepEqual(bundles(65, 'mod:oak_sign'), [0, 1, 1]);
  assert.deepEqual(bundles(225, 'mod:stone', 8), [1, 1, 1]);
  for (const bad of [0, 1.5, -1, 100, '32', NaN]) assert.deepEqual(bundles(64, 'mod:stone', bad), [0, 1, 0]);
});

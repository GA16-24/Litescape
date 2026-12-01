// node --test web-dev/raw.test.mjs — checks the raw materials breakdown on small made-up recipe tables.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rawMaterials } from '../src/client/resources/web/raw.js';

const x = (n, id) => Array(n).fill([id]);
const run = (need, items) => {
  const { raw, left } = rawMaterials(new Map(Object.entries(need)), items);
  return { raw: Object.fromEntries(raw), left: Object.fromEntries(left) };
};

test('an item with no recipe is raw', () => {
  assert.deepEqual(run({ stone: 64, dirt: 3 }, {}), { raw: { stone: 64, dirt: 3 }, left: {} });
});

test('crafts round up and say what is left over', () => {
  const items = { stairs: { r: [[4, ...x(6, 'planks')]] }, planks: { r: [[4, ['log', 'wood']]] } };
  // 6 stairs take two crafts (8 stairs) from 12 planks, which take 3 logs exactly.
  assert.deepEqual(run({ stairs: 6 }, items), { raw: { log: 3 }, left: { stairs: 2 } });
  assert.deepEqual(run({ stairs: 6, planks: 1 }, items), { raw: { log: 4 }, left: { stairs: 2, planks: 3 } });
});

test('of several recipes the one needing the fewest raw items wins, then the first', () => {
  const items = {
    brick_stairs: {
      r: [
        [4, ...x(6, 'bricks')],
        [1, ['bricks']],
        [1, ['stone']],
      ],
    },
    bricks: {
      r: [
        [4, ...x(4, 'stone')],
        [1, ['stone']],
      ],
    },
  };
  assert.deepEqual(run({ brick_stairs: 6 }, items), { raw: { stone: 6 }, left: {} });
  // Equal cost: the first recipe and the first alternative.
  const tie = {
    torch: {
      r: [
        [4, ['coal', 'charcoal'], ['stick']],
        [4, ['charcoal'], ['stick']],
      ],
    },
  };
  assert.deepEqual(run({ torch: 4 }, tie), { raw: { coal: 1, stick: 1 }, left: {} });
});

test('items that craft into each other break down to the item their storage block unpacks to', () => {
  const items = {
    iron_block: { r: [[1, ...x(9, 'iron_ingot')]], u: 2 },
    iron_ingot: {
      r: [
        [9, ['iron_block']],
        [1, ...x(9, 'iron_nugget')],
      ],
      u: 40,
    },
    iron_nugget: { r: [[9, ['iron_ingot']]], u: 3 },
    lantern: { r: [[1, ...x(8, 'iron_nugget'), ['torch']]] },
  };
  assert.deepEqual(run({ iron_block: 2, lantern: 1 }, items), {
    raw: { iron_ingot: 19, torch: 1 },
    left: { iron_nugget: 1 },
  });
  // The same whichever side of the loop the build reaches first.
  const slime = {
    slime_block: { r: [[1, ...x(9, 'slime_ball')]], u: 1 },
    slime_ball: { r: [[9, ['slime_block']]], u: 4 },
    sticky_piston: { r: [[1, ['slime_ball'], ['piston']]] },
  };
  assert.deepEqual(run({ sticky_piston: 2, slime_block: 1 }, slime), { raw: { slime_ball: 11, piston: 2 }, left: {} });
});

test('an item made from itself skips that alternative', () => {
  const items = { red_carpet: { r: [[1, ['red_carpet', 'white_carpet'], ['red_dye']]] } };
  assert.deepEqual(run({ red_carpet: 2 }, items), { raw: { white_carpet: 2, red_dye: 2 }, left: {} });
});

test('a recipe with an ingredient only the loop can make is not used', () => {
  const items = { a: { r: [[1, ['b']]], u: 1 }, b: { r: [[1, ['a']]], u: 2 } };
  assert.deepEqual(run({ a: 1 }, items), { raw: { b: 1 }, left: {} });
  assert.deepEqual(run({ b: 1 }, items), { raw: { b: 1 }, left: {} });
});

test('a loop breaks down to what its storage block unpacks to, however often the block is used', () => {
  const copper = {
    copper_block: { r: [[1, ...x(9, 'copper_ingot')]], u: 11 }, // stonecutter recipes use the block more
    waxed_copper_block: { r: [[1, ['copper_block'], ['honeycomb']]], u: 10 },
    copper_ingot: {
      r: [
        [9, ['copper_block']],
        [9, ['waxed_copper_block']],
      ],
      u: 6,
    },
    lightning_rod: { r: [[1, ...x(3, 'copper_ingot')]] },
  };
  assert.deepEqual(run({ lightning_rod: 1, copper_block: 1 }, copper), { raw: { copper_ingot: 12 }, left: {} });
  const netherite = {
    netherite_block: { r: [[1, ...x(9, 'netherite_ingot')]], u: 1 },
    netherite_ingot: {
      r: [
        [9, ['netherite_block']],
        [1, ...x(4, 'netherite_scrap'), ...x(4, 'gold_ingot')],
      ],
      u: 1,
    },
  };
  assert.deepEqual(run({ netherite_block: 1 }, netherite), {
    raw: { netherite_scrap: 36, gold_ingot: 36 },
    left: {},
  });
  const resin = {
    resin_block: { r: [[1, ...x(9, 'resin_clump')]], u: 2 },
    resin_clump: { r: [[9, ['resin_block']]], u: 1 },
  };
  assert.deepEqual(run({ resin_clump: 3 }, resin), { raw: { resin_clump: 3 }, left: {} });
});

test('an ingredient takes the first item it lists, even when a later one has no recipe', () => {
  const items = {
    bamboo_planks: { r: [[2, ['bamboo_block', 'stripped_bamboo_block']]] },
    bamboo_block: { r: [[1, ...x(9, 'bamboo')]] },
  };
  assert.deepEqual(run({ bamboo_planks: 4 }, items), { raw: { bamboo: 18 }, left: {} });
});

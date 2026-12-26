import assert from 'node:assert/strict';
import { test } from 'node:test';
import zh from '../src/client/resources/web/locales/zh-CN.js';
import { planChanges } from '../src/client/resources/web/plan-changes.js';

const decode = (text) => Uint8Array.from(Buffer.from(text, 'base64'));
const row = (indices, ...states) => ({
  size: [indices.length, 1, 1],
  origin: [-20, 64, 5],
  palette: ['minecraft:air', ...states],
  blocks: Buffer.from(new Uint16Array(indices).buffer).toString('base64'),
});
const stone = 'minecraft:stone';
const dirt = 'minecraft:dirt';
const before = row([1, 2], stone, dirt);
const after = row([1, 2], dirt, stone);

test('an aligned plan swap walks both world coordinates despite identical material totals', () => {
  const pair = { before, after, materials: {}, moved: true };
  const original = structuredClone(pair);
  const result = planChanges(pair, decode);
  assert.deepEqual(result.materials, {});
  assert.equal(result.moved, true);
  assert.equal(result.changed, 2);
  assert.deepEqual(result.kinds, ['changed', 'changed']);
  assert.deepEqual(result.at, [-20, 64, 5, -19, 64, 5]);
  assert.deepEqual(
    result.was.map((i) => result.states[i]),
    [stone, dirt],
  );
  assert.deepEqual(
    result.now.map((i) => result.states[i]),
    [dirt, stone],
  );
  assert.deepEqual(pair, original);
});

test('movement alone keeps the aligned plan unchanged and the Chinese introduction neutral', () => {
  const aligned = { ...before, origin: [11, 64, 5] };
  const result = planChanges({ before: aligned, after: aligned, moved: true, materials: {} }, decode);
  assert.equal(result.moved, true);
  assert.equal(result.added + result.removed + result.changed + result.state, 0);
  assert.deepEqual(result.at, []);
  const intro = zh['Shared plan changes since your previous copy. Build progress checks the world separately.'];
  assert.match(intro, /共享投影.*上次打开的副本/);
  assert.doesNotMatch(intro, /有改动|有变化|已更改/);
});

test('a placed repeater retains its transformed facing and one delay change', () => {
  const repeater = (delay) => `minecraft:repeater[delay=${delay},facing=west,locked=false,powered=false]`;
  const result = planChanges({ before: row([1], repeater(1)), after: row([1], repeater(4)), materials: {} }, decode);
  assert.equal(result.changed, 0);
  assert.equal(result.state, 1);
  assert.deepEqual(result.kinds, ['state']);
  assert.deepEqual(result.at, [-20, 64, 5]);
  assert.deepEqual(result.states, ['minecraft:air', repeater(1), repeater(4)]);
});

test('bad dimensions, missing states, partial input and excessive section counts cannot report equality', () => {
  for (const bad of [
    { size: [0, 1, 1] },
    { size: [2, 1] },
    { size: [2 ** 24, 1, 1] },
    { origin: null },
    { blocks: '' },
    { palette: ['minecraft:air', stone] },
    { palette: ['minecraft:air', stone, '?'] },
    { palette: ['minecraft:air', stone, 'a[b=1,b=1]'] },
  ])
    assert.equal(planChanges({ before: { ...before, ...bad }, after }, decode), null);
  const huge = { ...before, size: [16385, 1, 1], blocks: 'A'.repeat(43696) };
  assert.equal(
    planChanges({ before: huge, after: huge }, () => assert.fail('expanded oversized input')),
    null,
  );
});

test('a partial page shows only totals, and legacy material summaries pass through', () => {
  const large = (id) => ({ ...row(new Array(10240).fill(1), id), size: [128, 1, 80] });
  const summary = planChanges({ before: large(stone), after: large(dirt), materials: {} }, decode);
  assert.equal(summary.changed, 10240);
  assert.equal(summary.at, undefined);
  const legacy = { apart: true, materials: { [stone]: 1 } };
  assert.equal(planChanges(legacy, decode), legacy);
});

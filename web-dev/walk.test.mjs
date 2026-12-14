// node --test web-dev/walk.test.mjs — the problem walk's order, and how Next and Previous follow live status.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  built,
  contentsLines,
  placedItems,
  problems,
  stateShortfalls,
  stepFrom,
} from '../src/client/resources/web/walk.js';

test('1,200 closed trapdoors and a repeater on the wrong delay need fixing but no new items', () => {
  const status = new Uint8Array(1201).fill(4);
  status[1200] = 6;
  const shortfalls = stateShortfalls(status, new Uint8Array(1200));
  assert.equal(problems(status).length, 1201);
  assert.equal(status.some(built), false);
  const left = status.reduce((left, code, index) => left + 1 - placedItems(code, 1, shortfalls[index]), 0);
  assert.equal(left, 0);
});

test('shopping credits incomplete quantities per cell without counting substitutes or unknowns twice', () => {
  const status = Uint8Array.of(0, 4, 2, 4, 3, 4, 5, 7, 8, 1);
  const amounts = [0, 4, 1, 2, 1, 2, 1, 1, 1, 1];
  const credit = (packed) => {
    const shortfalls = stateShortfalls(status, packed);
    return amounts.map((amount, index) => placedItems(status[index], amount, shortfalls?.[index]));
  };
  assert.deepEqual(credit([3, 1, 255]), [0, 1, 0, 1, 0, 0, 0, 1, 1, 1]);
  assert.deepEqual(credit([1, 1, 255]), [0, 3, 0, 1, 0, 0, 0, 1, 1, 1]);
  assert.deepEqual(credit(null), [0, 0, 0, 0, 0, 0, 0, 1, 1, 1]);
  assert.deepEqual(credit([0]), credit(null));
  assert.equal(placedItems(4, 0, 0), 0);
  assert.equal(placedItems(4, 1, 3), 0);
});

const [sx, sy, sz] = [4, 3, 4];
const at = (x, y, z) => (y * sz + z) * sx + x;
/** A status volume from "x,y,z" -> status; everything else is placed correctly. */
function vol(cells) {
  const st = new Uint8Array(sx * sy * sz).fill(1);
  for (const [pos, s] of Object.entries(cells)) st[at(...pos.split(',').map(Number))] = s;
  return st;
}

test('walks wrong, wrong-state and redstone blocks, bottom layer first, then row by row', () => {
  const st = vol({ '3,2,0': 3, '0,0,3': 4, '2,0,0': 6, '1,1,1': 3, '0,0,0': 2, '1,0,0': 5 });
  assert.deepEqual([...problems(st)], [at(2, 0, 0), at(0, 0, 3), at(1, 1, 1), at(3, 2, 0)]);
});

test('missing and not-loaded blocks stay out of the walk', () => {
  assert.equal(problems(vol({ '0,0,0': 2, '1,0,0': 5, '2,0,0': 0 })).length, 0);
});

test('Next and Previous step in order and wrap at the ends', () => {
  const list = problems(vol({ '0,0,0': 3, '0,1,0': 3, '0,2,0': 3 }));
  const [a, b, c] = list;
  assert.equal(stepFrom(list, -1, 1), a, 'Next starts at the first');
  assert.equal(stepFrom(list, -1, -1), c, 'Previous starts at the last');
  assert.equal(stepFrom(list, a, 1), b);
  assert.equal(stepFrom(list, c, 1), a);
  assert.equal(stepFrom(list, a, -1), c);
  assert.equal(stepFrom(list, b, -1), a);
});

test('fixing the block the walk is on keeps its place', () => {
  const before = vol({ '0,0,0': 3, '0,1,0': 4, '0,2,0': 6 });
  const cur = at(0, 1, 0);
  const after = problems(vol({ '0,0,0': 3, '0,2,0': 6 })); // the player fixed the middle one
  assert.equal(problems(before).length, 3);
  assert.equal(stepFrom(after, cur, 1), at(0, 2, 0), 'Next goes to the one after it, not back to the start');
  assert.equal(stepFrom(after, cur, -1), at(0, 0, 0), 'Previous goes to the one before it');
});

test('a fixed block earlier in the walk does not move the one the walk is on', () => {
  const cur = at(0, 2, 0);
  const after = problems(vol({ '0,1,0': 4, '0,2,0': 6, '3,2,3': 3 }));
  assert.equal(stepFrom(after, cur, 1), at(3, 2, 3));
  assert.equal(stepFrom(after, cur, -1), at(0, 1, 0));
});

test('a new problem shows up in its place in the order', () => {
  const cur = at(0, 1, 0);
  const after = problems(vol({ '0,0,0': 3, '0,1,0': 3, '2,1,0': 4, '0,2,0': 3 }));
  assert.equal(stepFrom(after, cur, 1), at(2, 1, 0));
});

test('nothing left: there is nowhere to go', () => {
  const list = problems(vol({}));
  assert.equal(stepFrom(list, -1, 1), -1);
  assert.equal(stepFrom(list, at(1, 1, 1), -1), -1);
});

test('a 256³ view with 100,000 problems is listed and stepped through quickly', () => {
  const n = 256 ** 3;
  const st = new Uint8Array(n).fill(1);
  for (let k = 0; k < 100_000; k++) st[(k * 167_773) % n] = 3 + (k % 2);
  let t0 = performance.now();
  const list = problems(st);
  const listMs = performance.now() - t0;
  assert.equal(list.length, 100_000);
  t0 = performance.now();
  let cur = -1;
  for (let k = 0; k < 100_000; k++) cur = stepFrom(list, cur, 1);
  const stepMs = performance.now() - t0;
  assert.equal(cur, list[list.length - 1]);
  // Generous bounds for slow CI runners; locally it's about 40 ms and 10 ms.
  assert.ok(listMs < 1000, `listing took ${listMs.toFixed(0)} ms`);
  assert.ok(stepMs < 500, `100,000 steps took ${stepMs.toFixed(0)} ms`);
});

test('an accepted substitute counts as built and is no problem to walk to', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].filter(built), [1, 7]);
  const st = vol({ '1,0,1': 7, '2,0,1': 3 });
  assert.deepEqual([...problems(st)], [at(2, 0, 1)]);
});

test('wrong contents are a problem the walk visits', () => {
  assert.deepEqual([...problems(vol({ '1,0,0': 8, '2,0,0': 1 }))], [at(1, 0, 0)]);
  assert.equal(built(8), false);
});

test("a container's card says what is missing and what is extra, by item and count", () => {
  const t = (k, v) => k.replace(/\{(\w+)\}/g, (_, x) => v[x]);
  const rows = [
    [0, 23, '', 'minecraft:item/redstone', 'minecraft:redstone'],
    [2, -1, 'AAA', 'minecraft:item/stick', 'minecraft:stick'],
    [-1, 12, 'Bread', 'minecraft:item/bread', 'minecraft:bread'],
    [-1, -3, 'Dirt', 'minecraft:block/dirt', 'minecraft:dirt'],
    [4, 1],
    [5, -1],
  ];
  assert.deepEqual(contentsLines(rows, t), [
    'Missing 23 Redstone in slot 1',
    'Extra 1 AAA in slot 3',
    'Missing 12 Bread',
    'Extra 3 Dirt',
    'Lock slot 5',
    'Unlock slot 6',
  ]);
});

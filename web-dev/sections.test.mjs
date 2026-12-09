// node --test web-dev/sections.test.mjs — blocks kept in 16³ sections read back as the whole box they came from.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  blockAt,
  blockXYZ,
  counts,
  eachBlock,
  fromDense,
  sections,
  set,
  slot,
  toDense,
} from '../src/client/resources/web/sections.js';

/** A box of `size` with a block at about one position in `every`, palette indices 1 to 5. */
function box(size, every) {
  const out = new Uint16Array(size[0] * size[1] * size[2]);
  for (let i = 0; i < out.length; i += every) out[i] = 1 + (i % 5);
  return out;
}

test('a box that is no multiple of 16 reads back block for block', () => {
  const size = [37, 20, 18];
  const dense = box(size, 7);
  const b = fromDense(size, dense);
  assert.deepEqual(toDense(b), dense);
  for (let i = 0; i < dense.length; i += 3) assert.equal(blockAt(b, i), dense[i]);
  assert.equal(blockXYZ(b, 36, 19, 17), dense.at(-1));
});

test('sections of air take no room, and eachBlock visits every block once with its place', () => {
  const size = [64, 64, 64];
  const dense = new Uint16Array(64 ** 3);
  dense[(40 * 64 + 3) * 64 + 50] = 2;
  dense[0] = 1;
  const b = fromDense(size, dense);
  assert.equal(b.used, 2);
  assert.equal(b.data.length, 2 * 4096);
  const seen = [];
  eachBlock(b, (i, p, k, x, y, z) => seen.push([i, p, k === slot(b, i), x, y, z]));
  assert.deepEqual(seen, [
    [0, 1, true, 0, 0, 0],
    [(40 * 64 + 3) * 64 + 50, 2, true, 50, 40, 3],
  ]);
  assert.deepEqual([...counts(b, 3)], [0, 1, 1]);
  assert.equal(slot(b, 64 * 64 * 32), -1); // a position in a section of air
});

test('set asks before taking a new section, and air in an air section takes none', () => {
  const b = sections([32, 16, 16]);
  const asked = [];
  set(b, 0, 0, 0, 0, (n) => asked.push(n));
  assert.equal(b.used, 0);
  set(b, 20, 0, 0, 4, (n) => asked.push(n));
  set(b, 21, 0, 0, 4, (n) => asked.push(n));
  assert.deepEqual(asked, [1]);
  assert.throws(() =>
    set(b, 0, 0, 0, 1, () => {
      throw new Error('too big');
    }),
  );
  assert.equal(blockXYZ(b, 20, 0, 0), 4);
});

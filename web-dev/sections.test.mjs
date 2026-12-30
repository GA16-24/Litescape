// node --test web-dev/sections.test.mjs — blocks kept in 16³ sections read back as the whole box they came from.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectionsBody } from '../desktop/farm.js';
import {
  blockAt,
  blockXYZ,
  counts,
  eachBlock,
  fromBytes,
  fromDense,
  fromDenseBytes,
  packed,
  sections,
  set,
  slot,
  toDense,
  topY,
} from '../src/client/resources/web/sections.js';

const bytes = (blocks) => new Response(sectionsBody({ blocks: packed(blocks) })).arrayBuffer();

test('a dense view needs one unsigned word per cell, including trailing air', () => {
  const size = [2, 1, 1];
  const data = Uint8Array.of(255, 255, 0, 0).buffer;
  assert.deepEqual([...toDense(fromDenseBytes(size, data))], [65535, 0]);
  for (const n of [2, 3, 6]) assert.throws(() => fromDenseBytes(size, new ArrayBuffer(n)), RangeError);
});

test('a dense view needs three positive integer dimensions even when the byte count matches', () => {
  for (const size of [
    [2, 1],
    [2, 1, 1, 1],
    [0.5, 2, 2],
    [-1, -1, 2],
    ['2', 1, 1],
  ])
    assert.throws(() => fromDenseBytes(size, new ArrayBuffer(4)), RangeError);
  assert.throws(() => fromDenseBytes([1, 0, 1], new ArrayBuffer(0)), RangeError);
});

test('desktop sections can be all air or arrive out of order at a partial edge', async () => {
  const size = [33, 1, 1];
  const b = sections(size);
  const empty = await bytes(b);
  assert.equal(empty.byteLength, 12);
  assert.equal(fromBytes(size, empty).used, 0);
  set(b, 32, 0, 0, 513);
  set(b, 0, 0, 0, 257);
  const buf = await bytes(b);
  const back = fromBytes(size, buf);
  assert.deepEqual(
    [0, 16, 32].map((x) => blockAt(back, x)),
    [257, 0, 513],
  );
  assert.throws(() => fromBytes(size, buf.slice(0, -8192)), RangeError);
});

test('a partial edge still needs a whole section of desktop data', async () => {
  const size = [1, 1, 1];
  const buf = await bytes(fromDense(size, [1]));
  for (const cut of [2, 1]) assert.throws(() => fromBytes(size, buf.slice(0, -cut)), RangeError);
});

test('desktop slots must point to a supplied section or mark air with -1', async () => {
  const size = [1, 1, 1];
  const buf = await bytes(fromDense(size, [1]));
  assert.throws(() => fromBytes(size, buf.slice(0, 4)), RangeError);
  for (const slot of [-2, 1]) {
    new Int32Array(buf, 0, 1)[0] = slot;
    assert.throws(() => fromBytes(size, buf), RangeError);
  }
});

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
  for (let i = 0; i < dense.length; i++) assert.equal(blockAt(b, i), dense[i]);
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

test('set takes a section only for a block that is not air', () => {
  const b = sections([32, 16, 16]);
  set(b, 0, 0, 0, 0);
  assert.equal(b.used, 0);
  set(b, 20, 0, 0, 4);
  set(b, 21, 0, 0, 4);
  assert.equal(b.used, 1);
  assert.equal(blockXYZ(b, 20, 0, 0), 4);
  assert.equal(blockXYZ(b, 0, 0, 0), 0);
});

test('topY finds the highest layer with a block it shows', () => {
  const b = sections([20, 40, 20]);
  assert.equal(topY(b), -1);
  set(b, 3, 5, 17, 2);
  set(b, 19, 33, 0, 1);
  assert.equal(topY(b), 33);
  assert.equal(
    topY(b, (p) => p !== 1),
    5,
  );
});

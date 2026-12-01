// node --test web-dev/signs.test.mjs — where sign text quads go.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signQuads } from '../src/client/resources/web/signs.js';

test('sign text quads go on shown signs, at their block, with their slot', () => {
  const sign = [0.1, 0.9, 0.5, 0.1, 0.6, 0.5, 0.9, 0.6, 0.5, 0.9, 0.9, 0.5, 90, 10];
  const data = { size: [2, 1, 2], blocks16: Uint16Array.of(0, 1, 1, 0), palette: [{ air: true }, { sign, mid: 3 }] };
  const slots = new Map([
    [1, [0, 0, 0.5, 0.25]],
    [2, [0.5, 0, 1, 0.25]],
  ]);
  const q = signQuads(data, slots, Uint8Array.of(0, 1, 2, 0)); // block 2 is a ghost: no text
  assert.deepEqual([...q.idx], [0, 1, 2, 0, 2, 3]);
  assert.deepEqual(
    [...q.pos.slice(0, 3)].map((v) => +v.toFixed(3)),
    [1.1, 0.9, 0.5],
  );
  assert.deepEqual([...q.uv], [0, 1, 0, 0.75, 0.5, 0.75, 0.5, 1]);
  assert.deepEqual([...q.pid], [3, 3, 3, 3]);
  assert.equal(signQuads(data, slots, Uint8Array.of(0, 0, 0, 0)), null);
});

// node --test web-dev/signs.test.mjs — where sign text quads go.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromDense } from '../src/client/resources/web/sections.js';
import { signAtlas, signQuads } from '../src/client/resources/web/signs.js';

test('sign text quads, in the palette format, on each side of each sign with text', () => {
  // The front's corners, then the back's (facing the other way), then width and line height.
  const sign = [
    0.1, 0.9, 0.5, 0.1, 0.6, 0.5, 0.9, 0.6, 0.5, 0.9, 0.9, 0.5, 0.9, 0.9, 0.4, 0.9, 0.6, 0.4, 0.1, 0.6, 0.4, 0.1, 0.9,
    0.4, 90, 10,
  ];
  const data = {
    size: [2, 1, 2],
    sec: fromDense([2, 1, 2], Uint16Array.of(0, 1, 1, 0)),
    palette: [{ air: true }, { sign, mid: 3 }],
  };
  const slots = new Map([
    [1, [[0, 0, 0.5, 0.25], null]],
    [
      2,
      [
        [0.5, 0, 1, 0.25],
        [0, 0.25, 0.5, 0.5, true],
      ],
    ],
  ]);
  const q = signQuads(data, slots, 7);
  assert.deepEqual([...q.keys()], [1, 2]);
  // Texture 7, never culled, untinted, cutout, shaded as facing up; then x, y, z (in the block), u, v per corner.
  assert.deepEqual(
    [...q.get(1)].map((v) => +v.toFixed(3)),
    [7, -1, -1, 1, 1, 0.1, 0.9, 0.5, 0, 0, 0.1, 0.6, 0.5, 0, 0.25, 0.9, 0.6, 0.5, 0.5, 0.25, 0.9, 0.9, 0.5, 0.5, 0],
  );
  // Both sides of the second sign, the back on its own rectangle and slot, and glowing (cull face -2).
  assert.equal(q.get(2).length, 50);
  assert.deepEqual([q.get(2)[1], q.get(2)[26]], [-1, -2]);
  assert.deepEqual(
    [...q.get(2).slice(30, 35)].map((v) => +v.toFixed(3)),
    [0.9, 0.9, 0.4, 0, 0.25],
  );
});

test('no room in the atlas for text means no text, not an empty canvas', () => {
  const sign = Array(24).fill(0.5).concat([90, 10]);
  const data = {
    size: [1, 1, 1],
    origin: [0, 0, 0],
    sec: fromDense([1, 1, 1], Uint16Array.of(1)),
    palette: [{ air: true }, { sign }],
    signs: { '0,0,0': [[0, -1, [['Hi', -1, 0]], [], [], []], null] },
  };
  assert.equal(signAtlas(data, null, 0), null);
});

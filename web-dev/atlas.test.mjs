// node --test web-dev/atlas.test.mjs — texture atlas layout.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shelves, slots } from '../src/client/resources/web/atlas.js';

test('a 64px texture takes its own space, not every block texture', () => {
  const tex = [...Array(40)].map(() => ({ w: 16, h: 16 }));
  tex.push({ w: 64, h: 64 });
  const a = shelves(tex);
  assert.deepEqual(a.pos[40], [1, 1]);
  assert.ok(a.width * a.height <= 2 * (40 * 18 ** 2 + 66 ** 2), `${a.width}×${a.height}`);
  // Each with the pixel around it that the viewer fills with the texture's own edges.
  const boxes = tex.map((t, i) => [a.pos[i][0] - 1, a.pos[i][1] - 1, t.w + 2, t.h + 2]);
  for (const [x, y, w, h] of boxes) assert.ok(x + w <= a.width && y + h <= a.height);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [x1, y1, w1, h1] = boxes[i],
        [x2, y2, w2, h2] = boxes[j];
      assert.ok(x1 + w1 <= x2 || x2 + w2 <= x1 || y1 + h1 <= y2 || y2 + h2 <= y1, `${i} overlaps ${j}`);
    }
});

test('no textures still gives a canvas', () => {
  assert.deepEqual(shelves([]), { width: 16, height: 16, pos: [] });
});

test('equal heights keep the input order and an exact fit stays on the shelf', () => {
  const { pos } = shelves([
    { w: 8, h: 2 },
    { w: 6, h: 5 },
    { w: 6, h: 5 },
  ]);
  assert.deepEqual(pos, [
    [1, 8],
    [1, 1],
    [9, 1],
  ]);
});

test('slots keep missing textures and scale both dimensions from the image width, up to fourfold', () => {
  const tex = [
    { w: 9, h: 3 },
    { w: 12, h: 5 },
    { w: 7, h: 13 },
    { w: 16, h: 1 },
  ];
  const imgs = [null, { width: 6 }, { width: 56 }, { width: 1 }];
  assert.deepEqual(slots(tex, imgs, 4096), [
    { w: 9, h: 3 },
    { w: 6, h: 3 },
    { w: 28, h: 52 },
    { w: 1, h: 1 },
  ]);
});

test('slot reduction includes the border, stops at 16 and leaves painted signs intact', () => {
  const img = { width: 48 };
  const sign = { w: 48, h: 12 };
  const tex = [
    { w: 16, h: 32 },
    { ...sign, img },
  ];
  const fit = (max) => slots(tex, [{ width: 64 }, img], max);
  const twoRows = 64 + 2 + sign.h + 2;
  assert.deepEqual(fit(twoRows), [{ w: 32, h: 64 }, sign]);
  assert.deepEqual(fit(twoRows - 1), [{ w: 16, h: 32 }, sign]);
  assert.deepEqual(fit(16), [{ w: 16, h: 32 }, sign]);
});

test('a wide texture shrinks to fit across the atlas', () => {
  assert.deepEqual(slots([{ w: 32, h: 8 }], [{ width: 128 }], 64), [{ w: 32, h: 8 }]);
});

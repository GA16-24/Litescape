// node --test web-dev/atlas.test.mjs — texture atlas layout.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shelves } from '../src/client/resources/web/atlas.js';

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

// node --test web-dev/heads.test.mjs — how players' heads turn and glide between position updates.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Heads, MAX, pose, turn } from '../src/client/resources/web/heads.js';

test('a head turns the short way round', () => {
  assert.equal(turn(170, -170, 0.5), 180);
  assert.equal(turn(-170, 170, 0.5), -180);
  assert.equal(turn(10, 350, 1), -10); // the same direction as 350
  assert.equal(turn(0, 90, 0.5), 45);
});

test('a head glides from where it was to where it is now, then stays', () => {
  const h = { from: { at: [0, 0, 0], yaw: 0, pitch: 0 }, to: { at: [4, 2, 0], yaw: 90, pitch: 30 }, t0: 1000 };
  assert.deepEqual(pose(h, 1000), { at: [0, 0, 0], yaw: 0, pitch: 0, moving: true });
  const mid = pose(h, 1500);
  assert.ok(mid.moving && mid.at[0] > 2 && mid.at[0] < 4, 'eases out: past halfway at half time');
  assert.deepEqual(pose(h, 2000), { at: [4, 2, 0], yaw: 90, pitch: 30, moving: false });
  assert.deepEqual(pose(h, 9000), pose(h, 2000));
});

test("a full view hands a leaving player's row to the one who joins", () => {
  const g = { clearRect() {}, fillRect() {}, drawImage() {} };
  globalThis.document = { createElement: () => ({ getContext: () => g }) };
  globalThis.Image = class {};
  const heads = new Heads();
  const p = (i) => ({ uuid: `u${i}`, name: `p${i}`, at: [i, 0, 0], yaw: 0, pitch: 0 });
  const all = [...Array(MAX).keys()].map(p);
  heads.set(all, 0, () => '#888');
  heads.set([...all.slice(1), p(MAX)], 0, () => '#888');
  assert.deepEqual(
    heads.list.map((h) => h.row).sort((a, b) => a - b),
    [...Array(MAX).keys()],
  );
  heads.set([], 0, () => '#888');
  assert.equal(heads.free.length, MAX);
  assert.ok(heads.free.every(Number.isInteger));
});

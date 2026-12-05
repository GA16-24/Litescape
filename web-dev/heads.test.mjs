// node --test web-dev/heads.test.mjs — how players' heads turn and glide between position updates.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pose, turn } from '../src/client/resources/web/heads.js';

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

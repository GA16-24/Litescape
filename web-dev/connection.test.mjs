import assert from 'node:assert/strict';
import { test } from 'node:test';
import { progressText, serverStatus } from '../src/client/resources/web/connection.js';

const t = (key, vars = {}) => key.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

test('a cached current world only says Connected while Minecraft is reachable', () => {
  const world = { connected: null, stateAt: 0 };
  const label = () => serverStatus(world, t, 'en', 'Singleplayer');
  assert.equal(label(), 'Connecting…');
  world.connected = true;
  world.stateAt = new Date(2026, 11, 15, 12, 30, 5).getTime();
  assert.equal(label(), 'Connected · Singleplayer');
  world.connected = false;
  assert.equal(label(), `Last sync ${new Date(world.stateAt).toLocaleTimeString('en')}`);
  world.connected = true;
  assert.equal(serverStatus(world, t, 'en'), 'Connected');
});

test('the progress timestamp waits for actual counts, even after the world reconnects', () => {
  const view = { counts: null, statusAt: 0 };
  assert.equal(progressText(view, t, 10000), 'Checking the world…');
  view.statusErr = 'Retrying…';
  assert.equal(progressText(view, t, 11000), 'Retrying…');
  Object.assign(view, { counts: [0, 1], statusAt: 12000, statusErr: null });
  assert.equal(progressText(view, t, 12000), 'Updated just now');
  view.statusErr = 'Retrying…';
  assert.equal(progressText(view, t, 17000), 'Retrying… · Updated 5s ago');
  view.connected = true;
  assert.equal(progressText(view, t, 21000), 'Retrying… · Updated 9s ago');
  Object.assign(view, { statusAt: 22000, statusErr: null });
  assert.equal(progressText(view, t, 22000), 'Updated just now');
});

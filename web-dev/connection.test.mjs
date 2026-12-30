import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  apiJson,
  ConnectionError,
  clearProgress,
  placementComplete,
  progressText,
  retryView,
  serverStatus,
  updateCounts,
} from '../src/client/resources/web/connection.js';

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

test('only full details restore material counts after a contradictory background update', () => {
  const counts = [0, 1, 1];
  const view = { status: [1, 2], counts };
  updateCounts(view, { counts: [...counts] });
  assert.ok(!view.materialsPending);
  updateCounts(view, { counts: [0, 2, 0] });
  assert.deepEqual(view.counts, [0, 2, 0]);
  assert.equal(view.materialsPending, true);
  updateCounts(view, { counts });
  assert.equal(view.materialsPending, true);
  updateCounts(view, { counts, status: 'AQI=' });
  assert.equal(view.materialsPending, false);
});

test('a first aggregate has no cached details and a previous failure survives until a full check', () => {
  const view = { statusErr: 'Retrying…' };
  const counts = [0, 2, 0];
  updateCounts(view, { counts });
  assert.ok(!view.materialsPending);
  assert.equal(view.statusErr, 'Retrying…');
  updateCounts(view, { counts, status: 'AQE=' });
  assert.equal(view.statusErr, null);
});

test('the end of Order only confirms live, fully checked placements, including accepted substitutes', () => {
  const data = { nonAir: 3, allPlaced: true };
  const view = { connected: true, statusSig: 'AQEH', counts: [0, 2, 0, 0, 0, 0, 0, 1, 0], data };
  assert.equal(placementComplete(view), true);
  for (const change of [
    { connected: false },
    { counts: null },
    { counts: [0, 3, 1] },
    { statusSig: '' },
    { statusErr: 'Retrying…' },
    { preview: {} },
    { swapOld: true },
    { data: { ...data, notLoaded: 1 } },
    { data: { ...data, allPlaced: false } },
    { data: { nonAir: 0, allPlaced: true }, counts: [0, 0] },
  ])
    assert.equal(placementComplete({ ...view, ...change }), false);
  for (const code of [2, 3, 4, 5, 6, 8]) {
    const counts = [...view.counts];
    counts[1]--;
    counts[code]++;
    assert.equal(placementComplete({ ...view, counts }), false);
  }
});

test('a first view request can retry even if every state poll succeeded', async () => {
  const state = { connected: true, data: null, loadingKey: Symbol(), sig: 'placement' };
  const error = await apiJson(Promise.reject(new TypeError('Failed to fetch')), t).catch((err) => err);
  assert.ok(error instanceof ConnectionError);
  assert.equal(retryView(state, error), true);
  assert.equal(state.loadingKey, null);
  assert.equal(state.connected, true);
});

test('a broken body after HTTP 200 schedules a reload and keeps the cached view', async () => {
  const data = { name: 'Cottage' };
  const state = { data, loadingKey: Symbol(), sig: 'placement' };
  const response = new Response('{"size":[');
  const error = await apiJson(response, t).catch((err) => err);
  assert.ok(error instanceof ConnectionError);
  assert.equal(retryView(state, error), true);
  assert.equal(state.loadingKey, null);
  assert.equal(state.sig, null);
  assert.equal(state.data, data);
  assert.deepEqual(await apiJson(Response.json(data), t), data);
});

test('server refusals keep their explanation and do not start a retry loop', async () => {
  const state = { loadingKey: Symbol(), sig: 'shared' };
  const original = { ...state };
  const response = Response.json({ error: 'not-saved' }, { status: 404 });
  const error = await apiJson(response, t).catch((err) => err);
  assert.equal(error.message, 'not-saved');
  assert.equal(retryView(state, error), false);
  assert.deepEqual(state, original);
  await assert.rejects(
    apiJson(new Response('Forbidden', { status: 403, statusText: 'Forbidden' }), t),
    /403 Forbidden/,
  );
});

test('a share becoming a saved copy drops progress and invalidates late replies with the same id', () => {
  for (const statusErr of [null, 'Retrying…']) {
    const desc = { type: 'shared', id: 'cottage' };
    const state = {
      desc,
      statusErr,
      statusAt: 1000,
      statusRequest: 3,
      materialsPending: true,
      status: [1, 2],
      statusSig: 'AQI=',
      counts: [0, 1, 1],
      placed: [1],
      shortfalls: [1],
      contents: [2],
      filter: 'remaining',
      walk: [2, 4, 1],
    };
    const request = state.statusRequest;
    clearProgress(state);
    assert.equal(state.desc, desc);
    assert.notEqual(state.statusRequest, request);
    assert.equal(state.statusAt, 0);
    assert.equal(state.materialsPending, false);
    assert.equal(state.statusSig, '');
    assert.equal(state.filter, 'all');
    for (const field of ['counts', 'status', 'statusErr', 'placed', 'shortfalls', 'contents', 'walk'])
      assert.equal(state[field], null, field);
  }
});

test('a shared revision retries after a temporary download limit while keeping the preview', async () => {
  const state = { desc: { type: 'shared' }, data: { name: 'Cottage' }, loadingKey: Symbol(), sig: 'old' };
  const response = Response.json({ error: 'busy' }, { status: 429 });
  const error = await apiJson(response, () => 'Server beschäftigt').catch((err) => err);
  assert.equal(error.message, 'Server beschäftigt');
  assert.equal(retryView({ desc: { type: 'placement' } }, error), false);
  assert.equal(retryView(state, error), true);
  assert.equal(state.sig, null);
  assert.equal(state.loadingKey, null);
  assert.equal(state.data.name, 'Cottage');
});

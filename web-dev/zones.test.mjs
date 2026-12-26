import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemAmounts } from '../src/client/resources/web/quantities.js';
import { sections, set } from '../src/client/resources/web/sections.js';
import { crewOptions, sceneBounds, zoneBounds, zoneReport } from '../src/client/resources/web/zones.js';

test('both corners are inclusive, in either order, including one block but never a partial entry', () => {
  const size = [4, 3, 6];
  assert.deepEqual(zoneBounds([3, 0, 5, 2, 2, 3], size), { min: [2, 0, 3], max: [3, 2, 5] });
  assert.deepEqual(zoneBounds([0, 0, 0, 0, 0, 0], size), { min: [0, 0, 0], max: [0, 0, 0] });
  const lastFirst = [];
  lastFirst[5] = 5;
  for (const values of [lastFirst, [], [1, 1, 1], ...[-1, 4, 0.5, NaN, Infinity, '1'].map((x) => [0, 0, 0, x, 1, 1])])
    assert.equal(zoneBounds(values, size), null);
});

test('mirrored, rotated gate with captured surroundings uses baked share axes and excludes nearby work', () => {
  const share = { origin: [11, -59, -15] };
  const data = {
    origin: [10, -60, -16],
    sec: sections([6, 5, 8]),
    palette: [{ air: true }, { mid: 0 }, { mid: 1 }, { mid: 2 }, { t: true }],
  };
  const status = new Uint8Array(240);
  const world = ([x, y, z]) => [9 - z, y - 60, -8 - x];
  const local = (at, origin) => world(at).map((v, i) => v - origin[i]);
  const bounds = zoneBounds(
    [
      [4, 3, -4],
      [2, 1, -5],
    ].flatMap((at) => local(at, share.origin)),
    [4, 3, 6],
  );
  const view = sceneBounds(bounds, share, data);
  assert.deepEqual(view, { min: [3, 1, 4], max: [4, 3, 6] });
  for (const [at, p, state] of [
    [[2, 1, -5], 1, 1],
    [[3, 1, -5], 1, 2],
    [[4, 1, -5], 1, 2],
    [[2, 2, -5], 2, 1],
    [[4, 2, -5], 2, 3],
    [[4, 3, -4], 3, 2],
    [[5, 1, -4], 1, 3],
    [[2, 1, -2], 1, 1],
    [[3, 2, -4], 4, 2],
  ]) {
    const [x, y, z] = local(at, data.origin);
    set(data.sec, x, y, z, p);
    status[(y * 8 + z) * 6 + x] = state;
  }
  data.itemAmount = itemAmounts(data);
  const report = zoneReport(data, status, null, view);
  assert.deepEqual(report.counts, [0, 2, 3, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(report.remaining, [
    [0, 2],
    [1, 1],
    [2, 1],
  ]);
  assert.deepEqual([...report.walk], [124]);
  status[124] = 1;
  assert.equal(zoneReport(data, status, null, view).walk.length, 0);
});

test('walk order across sections, substitutions, state shortfalls, contents and unverified blocks', () => {
  const data = {
    sec: sections([17, 2, 1]),
    palette: [{ air: true }, { mid: 0, n: 'minecraft:stone_slab', p: 'type=double' }],
  };
  const status = new Uint8Array(34),
    shortfalls = new Uint8Array(34);
  for (const [index, state] of [
    [16, 6],
    [17, 8],
    [0, 4],
    [1, 7],
    [2, 5],
    [3, 3],
  ]) {
    set(data.sec, index % 17, Math.floor(index / 17), 0, 1);
    status[index] = state;
  }
  shortfalls[0] = 1;
  data.itemAmount = itemAmounts(data);
  const report = zoneReport(data, status, shortfalls, { min: [0, 0, 0], max: [16, 1, 0] });
  assert.deepEqual(report.counts, [0, 0, 0, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(report.remaining, [[0, 5]]);
  assert.deepEqual([...report.walk], [0, 3, 16, 17]);
});

test('crew options respect access and only retain offline visitors on the zone being edited', () => {
  const sh = {
    owner: 'a',
    ownerName: 'A',
    players: { b: 'B' },
    zones: [
      { id: 'one', crew: ['d'] },
      { id: 'two', crew: ['e'] },
    ],
  };
  const api = { me: { uuid: 'a' }, player: 'A', online: [{ uuid: 'c', name: 'C' }] };
  const ids = (access, id) => [...crewOptions({ ...sh, access }, api, id).keys()];
  assert.deepEqual(ids('private'), ['a']);
  assert.deepEqual(ids('players'), ['a', 'b']);
  assert.deepEqual(ids('everyone'), ['a', 'c']);
  assert.deepEqual(ids('everyone', 'one'), ['a', 'c', 'd']);
});

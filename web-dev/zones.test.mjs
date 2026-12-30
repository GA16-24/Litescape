import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOrder } from '../src/client/resources/web/order.js';
import { itemAmounts } from '../src/client/resources/web/quantities.js';
import { sections, set } from '../src/client/resources/web/sections.js';
import {
  crewOptions,
  refreshZones,
  sceneBounds,
  zoneBounds,
  zoneOrder,
  zonePayload,
  zoneReport,
  zoneTop,
} from '../src/client/resources/web/zones.js';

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

test('a disconnected visitor is removable without losing the draft or an assigned offline crew', () => {
  const share = { owner: 'a', ownerName: 'Alice', size: [4, 2, 3], zones: [{ id: 'east', crew: ['b'] }] };
  const api = { me: { uuid: 'a' }, player: 'Alice', online: [{ uuid: 'b', name: 'Bob' }] };
  const draft = { name: 'Front', crew: crewOptions(share, api), values: [0, 0, 0, 2, 0, 1] };
  const payload = () => zonePayload(share, api, draft);
  assert.deepEqual(payload().crew, ['a', 'b']);
  api.online = [];
  assert.equal(payload(), null);
  assert.equal(draft.crew.get('b'), 'Bob');
  assert.deepEqual(zonePayload(share, api, { ...draft, id: 'east' }).crew, ['a', 'b']);
  draft.crew.delete('b');
  assert.deepEqual(payload().crew, ['a']);
});

const east = { id: 'east', name: 'East', min: [0, 0, 0], max: [1, 1, 1], crew: ['a'] };

test('new and edited zone names must fit one server line and 48 UTF-16 units', () => {
  const share = { owner: 'a', ownerName: 'Alice', size: [4, 2, 3], access: 'private', zones: [east] };
  const crew = new Map([['a', 'Alice']]);
  const limit = `${'东'.repeat(46)}🧱`;
  for (const id of [undefined, east.id]) {
    const draft = { id, crew, values: [0, 0, 0, 2, 0, 1] };
    const save = (name) => zonePayload(share, {}, { ...draft, name });
    for (const name of [
      ' ',
      'East\u2028Gate',
      'East\u2029Gate',
      'East\tGate',
      'East\u0085Gate',
      `${limit}a`,
      'A\ud800',
    ])
      assert.equal(save(name), null);
    assert.equal(save('  东门 🧱 East Gate  ').name, '东门 🧱 East Gate');
    assert.equal(save('\tEast Gate\u2028').name, 'East Gate');
    assert.equal(save('\u001cEast Gate\u001f').name, 'East Gate');
    assert.equal(save(limit).name, limit);
  }
});

test('unrelated revisions preserve visible focus and pending locate, changed or missing targets invalidate both', () => {
  for (const key of ['focus', 'locating']) {
    const state = { base: { revision: '1' }, [key]: east, active: { focusId: 'window' }, report: { walk: [1, 2] } };
    const share = { zoneRevision: '2', zones: [{ ...east, crew: ['a', 'b'] }] };
    assert.ok(refreshZones(state, share));
    assert.equal(state.base.revision, '2');
    assert.equal(state.active.focusId, 'window');
    assert.deepEqual(state.report.walk, [1, 2]);
    if (key === 'focus') assert.deepEqual(state.focus.crew, ['a', 'b']);
    for (const zones of [
      [],
      [{ ...east, id: 'west' }],
      [{ ...east, min: [1, 0, 0] }],
      [{ ...east, max: [2, 1, 1] }],
      [{ ...east, name: 'New' }],
    ])
      assert.equal(refreshZones(state, { zoneRevision: '3', zones }), false);
  }
});

test('a poll replaces the write revision without losing an in-flight edit or letting it overwrite competing changes', () => {
  const draft = {
    original: east,
    id: east.id,
    name: 'Mine',
    values: [...east.min, ...east.max],
    crew: new Map([['a', 'Alice']]),
    confirm: true,
  };
  const base = { revision: '1' };
  const state = { base, draft, busy: true };
  const sh = { owner: 'a', ownerName: 'Alice', size: [3, 3, 3], zones: [east], zoneRevision: '2' };
  const api = { me: { uuid: 'a' }, player: 'Alice' };
  assert.ok(refreshZones(state, sh));
  assert.notEqual(base, state.base);
  assert.equal(base.revision, '1');
  assert.equal(state.draft.confirm, false);
  assert.equal(zonePayload(sh, api, state.draft).name, 'Mine');
  for (const zones of [[], [{ ...east, name: 'Theirs' }], [{ ...east, crew: ['b'] }]]) {
    assert.ok(refreshZones(state, { ...sh, zoneRevision: `${state.base.revision}1`, zones }));
    assert.equal(state.draft.name, 'Mine');
    assert.equal(zonePayload(sh, api, state.draft), null);
  }
});

test('Layer excludes higher work outside the box and Order retains only in-zone stages with their original mesh ranks', () => {
  const sec = sections([4, 5, 4]);
  const palette = [
    { air: true, n: 'air' },
    { n: 'stone', mid: 1 },
    { n: 'gold_block', mid: 2 },
    { n: 'glass', mid: 3 },
  ];
  set(sec, 3, 0, 3, 1);
  set(sec, 1, 1, 1, 1);
  set(sec, 3, 2, 1, 2);
  set(sec, 2, 3, 2, 2);
  set(sec, 0, 4, 0, 3);
  const data = { sec, palette };
  const box = { min: [1, 1, 1], max: [2, 4, 2] };
  assert.equal(zoneTop(data, box, -1), 3);
  assert.equal(zoneTop(data, box, 1), 1);
  const build = buildOrder({ sx: 4, sy: 5, sz: 4, blocks: sec, palette });
  const scoped = zoneOrder(build, sec.size, box);
  assert.deepEqual([...scoped.order], [21, 58]);
  assert.deepEqual(scoped.starts, [0, 1, 2]);
  assert.deepEqual(scoped.ranks, [1, 3, 5]);
  assert.deepEqual([...scoped.flags], [build.flags[1], build.flags[3]]);
  assert.deepEqual(scoped.values, [build.values[1], build.values[3]]);
  assert.equal(build.order.length, 5);
  const empty = zoneOrder(build, sec.size, { min: [2, 0, 0], max: [2, 0, 0] });
  assert.deepEqual(empty.ranks, [5]);
  assert.equal(empty.order.length, 0);
});

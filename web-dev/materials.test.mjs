import assert from 'node:assert/strict';
import { test } from 'node:test';
import { materialClaims, materialsJson, materialTickKeys } from '../src/client/resources/web/materials.js';
import { containerItems } from '../src/client/resources/web/names.js';
import { applySwaps } from '../src/client/resources/web/swap.js';

const torch = 'minecraft:torch';
const wall = 'minecraft:wall_torch';
const water = 'minecraft:water';
const view = {
  name: 'Private build',
  notes: 'Build the towers first',
  player: 'Alice',
  uuid: 'private-id',
  token: 'private-key',
  inv: { [torch]: 32 },
  mats: [{ n: wall, item: torch, name: 'Wandfackel', total: 12, left: 4, have: 4, need: 0, got: true }],
  emats: [{ id: torch, name: 'Fackel', total: 2 }],
  cmats: [{ id: torch, item: torch, name: 'Fackel', total: 7 }],
};

test('each old tick belongs to one listed row, even when a block shares its item or has no placements', () => {
  const mats = [
    { n: torch, total: 1 },
    { n: wall, item: torch, total: 0 },
  ];
  const emats = [
    { id: torch, total: 1 },
    { id: wall, total: 1 },
  ];
  const cmats = [torch, wall, 'Bread', 'pin:1,-2,3', 'block|minecraft:torch'].map((id) => ({ id, total: 1 }));
  const legacy = materialTickKeys({ mats, emats, cmats });
  assert.deepEqual(
    legacy,
    new Map([
      [mats[0].tick, torch],
      [emats[1].tick, wall],
      [cmats[2].tick, 'Bread'],
    ]),
  );
  const rows = [...mats, ...emats, ...cmats];
  assert.equal(new Set(rows.map((m) => m.tick)).size, rows.length);
});

test('uses the list totals, not inventory, and keeps items with the same ID in distinct categories', () => {
  const json = materialsJson(view, { checked: true });
  assert.deepEqual(JSON.parse(json), {
    version: 1,
    mode: 'blocks',
    rows: [
      { category: 'block', blockId: wall, itemId: torch, quantity: 12, remaining: 4 },
      { category: 'container', blockId: null, itemId: torch, quantity: 7, remaining: null },
      { category: 'entity', blockId: null, itemId: torch, quantity: 2, remaining: null },
    ],
  });
  const translated = { ...view, mats: [{ ...view.mats[0], name: '壁の松明', have: 0, need: 4, got: false }] };
  assert.equal(materialsJson(translated, { checked: true }), json);
  assert.deepEqual(
    JSON.parse(materialsJson(view, { checked: true, hideItems: true })).rows,
    JSON.parse(json).rows.slice(0, 1),
  );
});

test('only verified complete rows have zero remaining, even with partial progress', () => {
  const mats = [
    { n: water, item: 'minecraft:air', total: 8, left: 0, unverified: true },
    { n: wall, item: torch, total: 12, left: 0 },
  ];
  const data = { ...view, mats };
  const rows = (checked) => JSON.parse(materialsJson(data, { checked, hideItems: true })).rows;
  assert.deepEqual(
    rows(false).map((row) => row.remaining),
    [null, null],
  );
  assert.deepEqual(
    rows(true).map((row) => row.remaining),
    [0, null],
  );
  assert.equal(rows(true)[1].itemId, null);
});

test('an unknown block keeps its ID without guessing a placement item', () => {
  const sign = 'minecraft:pale_oak_wall_sign';
  const data = { ...view, unknown: [sign], mats: [{ n: sign, item: sign, total: 3 }] };
  const row = { category: 'block', blockId: sign, itemId: null, quantity: 3, remaining: null };
  assert.deepEqual(JSON.parse(materialsJson(data, { hideItems: true })).rows, [row]);
  const raw = { raw: [[sign, 3]], left: [] };
  assert.deepEqual(JSON.parse(materialsJson(data, { raw })).rows, [{ ...row, category: 'raw' }]);
});

test('never exports a legacy container name as an ID, even if it looks like one', () => {
  const name = 'private:note';
  const [[item, total]] = containerItems({ chest: [[0, 2, name]] });
  const cmats = [{ id: name, item, total, name }];
  const json = materialsJson({ ...view, cmats }, {});
  assert.ok(!json.includes(name));
  assert.equal(JSON.parse(json).rows.find((row) => row.category === 'container').itemId, null);
});

test('raw output uses computed recipe results, not translated notes or the original materials', () => {
  const raw = {
    raw: [
      [water, 3],
      [torch, 16],
    ],
    left: [[wall, 2]],
    note: 'Übrig: 2 Wandfackeln',
  };
  const data = { ...view, mats: [{ n: water, item: 'minecraft:air', total: 9 }] };
  const json = materialsJson(data, { raw, hideItems: true });
  assert.deepEqual(JSON.parse(json), {
    version: 1,
    mode: 'raw',
    rows: [
      { category: 'leftover', blockId: null, itemId: wall, quantity: 2, remaining: null },
      { category: 'raw', blockId: null, itemId: torch, quantity: 16, remaining: null },
      { category: 'raw', blockId: water, itemId: null, quantity: 3, remaining: null },
    ],
  });
  assert.equal(materialsJson(data, { raw: { ...raw, raw: raw.raw.toReversed() } }), json);
});

test('uses the swapped block and placement item, skipping unused palette entries', () => {
  const from = 'minecraft:stone';
  const data = { ...view, palette: [{ n: from, p: '' }], tex: [] };
  applySwaps(data, [{ from, to: wall }], new Map([[wall, { states: [{ n: wall, i: torch, p: '' }], def: '' }]]));
  const [target] = data.palette;
  data.mats = [
    { n: from, item: from, total: 0 },
    { n: target.n, item: target.i, total: 5, left: 0 },
  ];
  assert.deepEqual(JSON.parse(materialsJson(data, { hideItems: true, checked: false })).rows, [
    { category: 'block', blockId: wall, itemId: torch, quantity: 5, remaining: null },
  ]);
});

test('a late poll cannot undo a claim, double-click or send private data', async () => {
  const sent = [];
  const scope = { session: 'one', id: 'first', updated: 3 };
  const row = 'block|minecraft:torch';
  const claims = materialClaims(
    () => scope,
    (body) => {
      const { promise, resolve } = Promise.withResolvers();
      sent.push({ body, resolve });
      return promise;
    },
    () => {},
    () => assert.fail(),
  );
  const initial = claims.poll();
  sent[0].resolve({ generation: 'start', rows: {} });
  await initial;
  const stale = claims.poll();
  const write = claims.change(row, 'start', '');
  await claims.change(row, 'start', '');
  await claims.poll();
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[2].body, { ...scope, row, generation: 'start', expected: '' });
  sent[2].resolve({ generation: 'start', rows: { [row]: { name: 'A', token: 'new' } } });
  await write;
  sent[1].resolve({ generation: 'start', rows: {} });
  await stale;
  assert.equal(claims.visible().rows[row].token, 'new');
});

test('a stale release cannot target a newer claim on the same row and generation', async () => {
  const row = 'block|minecraft:torch';
  const sent = [];
  const errors = [];
  let token = 'first';
  const claims = materialClaims(
    () => ({ session: 'one', id: 'shared', updated: 3 }),
    async (body) => {
      sent.push(body);
      return { generation: 'same', rows: body.row ? {} : { [row]: { name: 'Alice', token } } };
    },
    () => {},
    (conflict) => errors.push(conflict),
  );
  await claims.poll();
  const old = claims.visible().rows[row].token;
  token = 'second';
  await claims.poll();
  await claims.change(row, 'same', old);
  assert.equal(sent.length, 2);
  assert.deepEqual(errors, [true]);
  assert.equal(claims.visible().rows[row].token, 'second');
  await claims.change(row, 'same', 'second');
  assert.equal(sent[2].expected, 'second');
  assert.deepEqual(claims.visible().rows, {});
});

test('claims follow server conflicts and clear on failure, revoked access, changed copy or reconnect', async () => {
  const row = 'entity|minecraft:torch';
  const read = { generation: 'start', rows: {} };
  let scope = { session: 'one', id: 'first', updated: 3 };
  let response = read;
  const errors = [];
  const claims = materialClaims(
    () => scope,
    async () => {
      if (!response) throw new Error('offline');
      return response;
    },
    () => {},
    (conflict) => errors.push(conflict),
  );
  await claims.poll();
  response = { ...read, rows: { [row]: { name: 'Bob' } }, conflict: true, full: true };
  await claims.change(row, 'start', '');
  assert.deepEqual(errors, [true]);
  assert.deepEqual(claims.visible().rows[row], { name: 'Bob' });
  assert.equal(claims.visible().full, true);
  response = { ...read, full: false };
  await claims.poll();
  assert.equal(claims.visible().full, false);
  for (const change of [{ id: 'second' }, { updated: 4 }, { session: 'two' }]) {
    const late = claims.poll();
    scope = { ...scope, ...change };
    await late;
    assert.equal(claims.visible(), null);
    await claims.poll();
    assert.deepEqual(claims.visible().rows, {});
  }
  response = null;
  await claims.change(row, 'start', '');
  assert.deepEqual(errors, [true, false]);
  assert.equal(claims.visible(), null);
  response = read;
  await claims.poll();
  scope = null;
  await claims.poll();
  assert.equal(claims.visible(), null);
});

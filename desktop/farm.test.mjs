// Run with: node --test desktop/farm.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { blockAt, fromBytes, fromDense, toDense } from '../src/client/resources/web/sections.js';
import {
  argFiles,
  blockOf,
  blocksDir,
  blocksOf,
  blockTable,
  farmNotice,
  farmRunning,
  jobOf,
  keepAwake,
  namesOf,
  schematicFiles,
  sectionsBody,
  unlessLost,
  viewOf,
} from './farm.js';

const schematic = {
  size: [2, 1, 1],
  palette: [{ id: 'minecraft:air' }],
  blocks: fromDense([2, 1, 1], new Uint16Array(2)),
  dataVersion: 5023,
};
const job = (query) => jobOf(schematic, 'f1', new URLSearchParams(query));

test("a file's blocks reach the viewer as bytes, apart from its view, and come back the same", () => {
  const size = [40, 3, 17];
  const dense = new Uint16Array(40 * 3 * 17).map((_, i) => (i % 9 ? 0 : 1 + (i % 4)));
  const s = { size, palette: [{ id: 'minecraft:air' }], blocks: fromDense(size, dense), entities: [] };
  assert.equal(viewOf(s, { states: {} }, 'a b', 7).sections, 'api/view/sections?id=a%20b&modified=7');
  assert.equal(viewOf(s, { states: {} }, 'a b', 7).blocks, undefined);
  const body = sectionsBody(s);
  const back = fromBytes(size, body.buffer.slice(body.byteOffset, body.byteOffset + body.length));
  assert.deepEqual(toDense(back), dense);
  assert.equal(blockAt(back, 9 * 7), dense[63]);
  // The farm test's server still takes one block per position.
  const job = Buffer.from(jobOf(s, 'f1', new URLSearchParams('ticks=20')).blocks, 'base64');
  assert.deepEqual(new Uint16Array(Uint8Array.from(job).buffer), dense);
  // It takes up to 16,777,216 positions, air included.
  const big = { ...s, size: [256, 256, 257], blocks: fromDense([1, 1, 1], new Uint16Array(1)) };
  assert.throws(() => jobOf(big, 'f1', new URLSearchParams('ticks=20')), /up to 16,777,216 blocks/);
});

test('a farm job keeps the chosen containers full', () => {
  const j = job('ticks=72000&flip=1,64,0&feed=0,64,0,minecraft:raw_iron;1,65,0,minecraft:coal');
  assert.deepEqual(j.feed, [
    [0, 64, 0, 'minecraft:raw_iron'],
    [1, 65, 0, 'minecraft:coal'],
  ]);
  assert.deepEqual(j.flips, [[1, 64, 0]]);
  assert.deepEqual(job('ticks=72000').feed, []);
});

test('a farm job refuses what the viewer could not have sent', () => {
  assert.throws(() => job('ticks=72000&feed=0,64,0,minecraft:Raw Iron'), /Unknown item/);
  assert.throws(() => job('ticks=72000&feed=0,64,minecraft:coal'), /Bad coordinates/);
  assert.throws(() => job('ticks=5'), /between/);
  for (const flag of ['maybe', '', 'true&force=false'])
    assert.throws(() => job(`ticks=72000&force=${flag}`), /Bad force flag/);
});

test('a farm job sets force only when explicitly requested', () => {
  assert.equal('force' in job('ticks=72000'), false);
  assert.equal('force' in job('ticks=72000&force=0'), false);
  assert.equal('force' in job('ticks=72000&force=false'), false);
  assert.equal(job('ticks=72000&force=1').force, true);
  assert.equal(job('ticks=72000&force=true').force, true);
});

test("the block table's names, by language; one saved before it had them gives none", () => {
  const de = { 'minecraft:stone': 'Stein' };
  assert.equal(namesOf({ names: { de_de: de } }, 'de_de'), de);
  assert.equal(namesOf({ names: { de_de: de } }, 'constructor'), null);
  assert.equal(namesOf({}, 'de_de'), null);
  assert.equal(namesOf(null, 'de_de'), null); // the game hasn't run yet
});

test("blocks from an older Minecraft draw in their closest state; only blocks the table doesn't have are listed", () => {
  const leaf = (d, p, w) => `minecraft:oak_leaves[distance=${d},persistent=${p},waterlogged=${w}]`;
  const wall = (e) => `minecraft:cobblestone_wall[east=${e},north=none,south=none,up=true,waterlogged=false,west=none]`;
  const keys = ['minecraft:air', 'minecraft:stone', 'minecraft:short_grass'];
  for (const d of [1, 7]) for (const p of [true, false]) for (const w of [true, false]) keys.push(leaf(d, p, w));
  for (const a of ['x', 'y'])
    for (const w of [true, false]) keys.push(`minecraft:iron_chain[axis=${a},waterlogged=${w}]`);
  for (const e of ['none', 'low', 'tall']) keys.push(wall(e));
  const table = {
    tex: [{ id: 'minecraft:block/stone' }],
    states: Object.fromEntries(
      keys.map((k) => {
        const [n, p = ''] = k.replaceAll(']', '').split('[');
        return [k, n === 'minecraft:air' ? { n, p, air: true } : { n, p, air: false, q: [[0, 1]] }];
      }),
    ),
    defaults: {
      'minecraft:oak_leaves': 'distance=7,persistent=false,waterlogged=false',
      'minecraft:iron_chain': 'axis=y,waterlogged=false',
      'minecraft:cobblestone_wall': 'east=none,north=none,south=none,up=true,waterlogged=false,west=none',
    },
  };
  const old = [
    { Name: 'minecraft:stone' },
    { Name: 'create:cogwheel', Properties: { axis: 'y' } },
    // pre-1.19, no waterlogged
    { Name: 'minecraft:oak_leaves', Properties: { distance: '1', persistent: 'true' } },
    // a value the table doesn't have falls back to the default
    { Name: 'minecraft:oak_leaves', Properties: { distance: '9', persistent: 'true', waterlogged: 'true' } },
    { Name: 'minecraft:grass' },
    { Name: 'minecraft:chain', Properties: { axis: 'x' } },
    // pre-1.16 wall side
    {
      Name: 'minecraft:cobblestone_wall',
      Properties: { east: 'true', north: 'false', south: 'false', up: 'true', west: 'false' },
    },
  ];
  const s = {
    size: [7, 1, 1],
    palette: [{ id: 'minecraft:air' }, ...old],
    blocks: new Uint16Array([1, 2, 3, 4, 5, 6, 7]),
    entities: [],
  };
  const v = viewOf(s, table, 'f1');
  assert.deepEqual(v.unknown, ['create:cogwheel']);
  assert.deepEqual(
    v.palette.map((e) => [e.n, e.p, e.q?.length]),
    [
      ['minecraft:air', '', undefined],
      ['minecraft:stone', '', 1],
      ['create:cogwheel', 'axis=y', 6],
      ['minecraft:oak_leaves', 'distance=1,persistent=true,waterlogged=false', 1],
      ['minecraft:oak_leaves', 'distance=7,persistent=true,waterlogged=true', 1],
      ['minecraft:short_grass', '', 1],
      ['minecraft:iron_chain', 'axis=x,waterlogged=false', 1],
      ['minecraft:cobblestone_wall', 'east=low,north=none,south=none,up=true,waterlogged=false,west=none', 1],
    ],
  );
  // Entity items get their icons from the table's items; a table saved before it listed them gives none.
  const entities = [{ id: 'minecraft:item_frame', items: [['minecraft:diamond', 1]] }, { id: 'minecraft:marker' }];
  const items = { 'minecraft:item_frame': 'minecraft:item/item_frame', 'minecraft:diamond': 'minecraft:item/diamond' };
  assert.deepEqual(viewOf({ ...s, entities }, { ...table, items }, 'f1').icons, items);
  assert.deepEqual(viewOf({ ...s, entities }, table, 'f1').icons, {});
  // A frame's item is drawn from the table's looks, the plain item's, sent once however many frames hold it.
  const looks = { 'minecraft:diamond': [['minecraft:item/diamond', 0, -1, 1, 3]], 'minecraft:stick': [] };
  const held = viewOf({ ...s, entities: [...entities, entities[0]] }, { ...table, items, looks }, 'f1');
  assert.deepEqual(
    held.entities.map((e) => e.held),
    ['minecraft:diamond', undefined, 'minecraft:diamond'],
  );
  assert.deepEqual(held.looks, { 'minecraft:diamond': looks['minecraft:diamond'] });
  const map = { id: 'minecraft:item_frame', items: [['minecraft:filled_map', 1]] }; // drawn from its icon, as live views do
  const mapLooks = { 'minecraft:filled_map': looks['minecraft:diamond'] };
  assert.deepEqual(viewOf({ ...s, entities: [map] }, { ...table, items, looks: mapLooks }, 'f1').looks, {});
  assert.deepEqual(viewOf({ ...s, entities }, table, 'f1').looks, {});
  // Paintings get their texture and size from the table, and positions move with the view's origin.
  const painting = { id: 'minecraft:painting', pos: [1.5, 0.5, 0], face: 2, variant: 'minecraft:kebab' };
  const paintings = { 'minecraft:kebab': ['minecraft:painting/kebab', 1, 1] };
  const [drawn] = viewOf({ ...s, entities: [painting] }, { ...table, paintings }, 'f1').entities;
  assert.deepEqual(drawn, {
    id: 'minecraft:painting',
    pos: [1.5, 64.5, 0],
    face: 2,
    art: paintings['minecraft:kebab'],
  });
  assert.equal(viewOf({ ...s, entities: [painting] }, table, 'f1').entities[0].art, undefined);
  // An entity of a kind the game recorded is drawn from that kind's look; the kind itself isn't sent.
  const kinds = { 'minecraft:armor_stand arms': [['minecraft:entity/armorstand/armorstand', 2, -1, 1, 3]] };
  const stands = [
    { id: 'minecraft:armor_stand', kind: 'minecraft:armor_stand arms' },
    { id: 'minecraft:armor_stand', kind: 'minecraft:armor_stand small' },
  ];
  const kindView = viewOf({ ...s, entities: stands }, { ...table, entities: kinds }, 'f1');
  assert.deepEqual(kindView.entities, [
    { id: 'minecraft:armor_stand', look: 'entity minecraft:armor_stand arms' },
    { id: 'minecraft:armor_stand' },
  ]);
  assert.deepEqual(kindView.looks, { 'entity minecraft:armor_stand arms': kinds['minecraft:armor_stand arms'] });
  // Sign text and banner layers are keyed by world position, like the mod's; a file with none adds neither key.
  const sign = [[0, -1, [['Hi', -1, 0]], [], [], []], null];
  const banner = [[0, 'minecraft:entity/banner/cross', 0xb02e26]];
  const blockEntities = [
    { pos: [1, 0, 0], sign },
    { pos: [0, 0, 1], layers: banner },
  ];
  const be = viewOf({ ...s, entities: [], blockEntities }, table, 'f1');
  assert.deepEqual([be.signs, be.layers], [{ '1,64,0': sign }, { '0,64,1': banner }]);
  assert.ok(!('signs' in v) && !('layers' in v));
  // An id that is also a name on every object is an unknown block, not Object's own property.
  const odd = viewOf({ ...s, palette: [{ id: 'minecraft:air' }, { Name: 'constructor' }] }, table, 'f1');
  assert.deepEqual(odd.unknown, ['constructor']);
  // A table saved before the mod listed defaults: a missing property still lands on false.
  delete table.defaults;
  assert.equal(viewOf(s, table, 'f1').palette[3].p, 'distance=1,persistent=true,waterlogged=false');
});

test('a farm test that ends gets one notification naming the farm, shown only in the background', () => {
  assert.deepEqual(farmNotice({ state: 'done' }, 'Iron farm', false), {
    show: true,
    title: 'Iron farm: farm test finished',
    body: 'Click to see what it made in the Farm Test window.',
  });
  assert.deepEqual(farmNotice({ state: 'error', error: 'Out of memory' }, 'Iron farm', false), {
    show: true,
    title: 'Iron farm: farm test failed',
    body: 'Out of memory',
  });
  assert.equal(farmNotice({ state: 'done' }, 'Iron farm', true).show, false, 'the player is looking at the window');
  assert.equal(farmNotice({ state: 'error' }, 'Iron farm', false), null, 'the message comes in the next line');
  assert.equal(farmNotice({ state: 'error', error: '' }, 'Iron farm', false).show, true);
  for (const state of ['server', 'sent', 'clearing', 'baseline', 'pasting', 'loading', 'running', 'stopped', 'busy'])
    assert.equal(farmNotice({ state }, 'Iron farm', false), null, state);
});

test('a busy conflict exposes active test metadata without looking live or lost', () => {
  const active = { id: 'f1', state: 'running', ticks: 40, target: 72000 };
  const busy = { id: 'f2', state: 'busy', conflict: true, error: 'Already running', active };
  const server = { running: true, starts: 1, rejectedFarm: busy };
  const sent = { id: 'f2', state: 'sent' };
  const error = unlessLost(sent, server, 1, 'gone');
  assert.deepEqual(error, { ...busy, state: 'error' });
  assert.equal(farmNotice(error, 'Iron farm', false).body, busy.error);
  assert.equal(farmRunning(error, server, 1), false);
  assert.equal(unlessLost(active, server, 1, 'gone'), active);
  assert.equal(unlessLost(sent, server, 0, 'gone').error, 'gone');
});

test('server startup stages attach only while waiting on the server', () => {
  const stage = { stage: 'vanilla-server', message: 'Downloading Minecraft server…' };
  const waiting = { id: 'f1', state: 'server' };
  const server = { stage, running: true, starts: 1 };
  assert.deepEqual(unlessLost(waiting, server), { ...waiting, stage });
  assert.equal(unlessLost(waiting, { stage: null }), waiting);
  const running = { id: 'f1', state: 'running' };
  assert.equal(unlessLost(running, server, 1), running);
});

// A fake powerSaveBlocker and LocalServer, and a farm test driven through the states farmStatus() reports. live() is the
// one farmwindow.js gives keepAwake; sync() is what its one-second timer, Run, and closing the window call.
function farmTest() {
  const t = {
    status: {},
    server: { running: false, starts: 0 },
    sentTo: undefined,
    open: true,
    held: new Set(),
    taken: 0,
  };
  const blocker = {
    start: (type) => {
      assert.equal(type, 'prevent-app-suspension');
      t.held.add(t.taken);
      return t.taken++; // Electron's ids start at 0
    },
    stop: (id) => assert.ok(t.held.delete(id), 'stopped a blocker it does not hold'),
  };
  t.sync = keepAwake(blocker, () => {
    if (t.status === 'throw') throw new Error('broken');
    return t.open && farmRunning(t.status, t.server, t.sentTo);
  });
  t.to = (status) => {
    t.status = status;
    t.sync();
  };
  // Run: the server starts for the test, which then goes through every state the mod reports.
  t.start = () => {
    t.to({ state: 'server' });
    assert.equal(t.held.size, 1, 'held from the start');
    t.server = { running: true, starts: t.server.starts + 1 };
    t.sentTo = t.server.starts;
    for (const state of ['sent', 'clearing', 'baseline', 'pasting', 'loading', 'running']) {
      t.to({ state });
      assert.equal(t.held.size, 1, `still held while ${state}`);
    }
  };
  return t;
}

test('a farm test whose server is gone has failed, and one that ended keeps its result', () => {
  const up = { running: true, starts: 2 };
  const running = { id: 'f1', state: 'running', ticks: 40 };
  const lost = { ...running, state: 'error', error: 'gone' };
  assert.equal(unlessLost(running, up, 2, 'gone'), running);
  assert.deepEqual(unlessLost(running, { running: false, starts: 2 }, 2, 'gone'), lost);
  assert.deepEqual(unlessLost(running, up, 1, 'gone'), lost, 'the server was started again since');
  const starting = { state: 'server' };
  assert.equal(unlessLost(starting, { running: false, starts: 0 }, undefined, 'gone'), starting);
  const done = { id: 'f1', state: 'done' };
  assert.equal(unlessLost(done, { running: false, starts: 2 }, 2, 'gone'), done);
});

const ENDINGS = {
  finishes: (t) => t.to({ state: 'done' }),
  'fails on the server': (t) => t.to({ state: 'error', error: 'Unknown block' }),
  'is cancelled': (t) => t.to({ state: 'stopped' }),
  'loses its server mid-test': (t) => {
    t.server = { ...t.server, running: false };
    t.sync();
  },
  'has its window closed': (t) => {
    t.open = false;
    t.sync();
  },
  'trips an error while checking': (t) => t.to('throw'),
};

for (const [how, end] of Object.entries(ENDINGS))
  test(`the computer may sleep again once a farm test ${how}`, () => {
    const t = farmTest();
    t.start();
    end(t);
    assert.equal(t.held.size, 0);
    t.sync();
    assert.equal(t.taken, 1, 'not taken again after the test');
  });

test('a farm test that fails or is cancelled while the server starts lets go', () => {
  for (const state of ['error', 'stopped']) {
    const t = farmTest();
    t.to({ state: 'server' });
    t.to({ state });
    assert.equal(t.held.size, 0, state);
  }
});

test('a test server started again after a crash does not bring back the crashed test', () => {
  const t = farmTest();
  t.start();
  t.server = { ...t.server, running: false }; // crashed; its last report still says running
  t.sync();
  t.server = { running: true, starts: t.server.starts + 1 }; // started again from the Test Server window
  t.sync();
  assert.equal(t.held.size, 0);
  assert.equal(t.taken, 1);
});

test('running an edited schematic again over its own test keeps the computer awake', () => {
  const t = farmTest();
  t.start();
  t.to({ state: 'server' }); // Run again: the server is up, so the job goes straight out
  t.to({ state: 'sent' });
  t.to({ state: 'stopped' }); // the mod stops the old test, which has the same id, before the new one reports
  t.to({ state: 'clearing' });
  assert.equal(t.held.size, 1);
  t.to({ state: 'done' });
  assert.equal(t.held.size, 0);
});

test('a new farm test started over a running one keeps the one blocker', () => {
  const t = farmTest();
  t.start();
  t.to({ state: 'server' });
  t.to({ state: 'running' });
  assert.equal(t.taken, 1);
  t.to({ state: 'done' });
  assert.equal(t.held.size, 0);
});

test('a launch names files by path, relative path or file:// URL; switches, folders and links are skipped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  try {
    const a = path.join(dir, 'a farm.litematic');
    const b = path.join(dir, 'b.png');
    for (const f of [a, b]) fs.writeFileSync(f, '');
    const argv = [
      '/Apps/Litescape',
      '.',
      '--user-data-dir=/x',
      'a farm.litematic',
      pathToFileURL(b).href,
      'litescape://open',
      'gone.litematic',
    ];
    // b.png still counts: the app says it can't open it rather than ignoring it.
    assert.deepEqual(argFiles(argv, dir), [a, b]);
    assert.deepEqual(argFiles(['/Apps/Litescape'], dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('a file the player opened stays listed however many newer files the folders hold', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  try {
    const old = path.join(elsewhere, 'old.LITEMATIC');
    fs.writeFileSync(old, '');
    fs.utimesSync(old, 1, 1);
    for (let i = 0; i < 501; i++) fs.writeFileSync(path.join(dir, `${i}.litematic`), '');
    fs.writeFileSync(path.join(dir, 'tower.schem'), '');
    fs.writeFileSync(path.join(dir, 'notes.txt'), '');
    const files = schematicFiles([dir], [old, path.join(dir, 'gone.litematic')]);
    assert.equal(files.length, 501);
    assert.ok(files.some((f) => f.name === 'tower.schem'));
    assert.equal(files.at(-1).path, old);
    assert.equal(files.at(-1).name, 'old');
  } finally {
    fs.rmSync(dir, { recursive: true });
    fs.rmSync(elsewhere, { recursive: true });
  }
});

test('blocks look as in the wanted Minecraft version, or else the one last played', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  const root = path.join(home, '.litescape', 'blocks');
  const save = (mc, time) => {
    fs.mkdirSync(path.join(root, mc), { recursive: true });
    fs.writeFileSync(path.join(root, mc, 'key.txt'), '');
    fs.utimesSync(path.join(root, mc, 'key.txt'), time, time);
  };
  try {
    assert.equal(blocksDir('26.3', home), path.join(root, '26.3'));
    save('1.21.11', 200);
    save('26.1', 100);
    save('1.21.8.tmp', 400); // half-written
    assert.equal(blocksDir('26.3', home), path.join(root, '1.21.11'));
    save('26.3', 50);
    assert.equal(blocksDir('26.3', home), path.join(root, '26.3'));
  } finally {
    fs.rmSync(home, { recursive: true });
  }
});

test('a folder two instances link to is listed once', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  try {
    fs.mkdirSync(path.join(dir, 'shared'));
    fs.writeFileSync(path.join(dir, 'shared', 'farm.litematic'), '');
    const links = ['a', 'b'].map((n) => path.join(dir, n));
    for (const l of links) fs.symlinkSync('shared', l);
    const files = schematicFiles([...links, path.join(dir, 'missing')]);
    assert.deepEqual(
      files.map((f) => f.path),
      [path.join(dir, 'a', 'farm.litematic')],
    );
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('the block table takes entity looks saved for it, and a broken entities file leaves them out', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litweb-table-'));
  try {
    const gz = (v) => zlib.gzipSync(JSON.stringify(v));
    fs.writeFileSync(path.join(dir, 'key.txt'), 'k1');
    fs.writeFileSync(path.join(dir, 'states.json.gz'), gz({ states: {} }));
    fs.writeFileSync(path.join(dir, 'entities.json.gz'), gz({ entities: { 'minecraft:oak_boat': [] } }));
    assert.equal(blockTable(dir).entities, undefined); // no entities-key.txt yet
    fs.writeFileSync(path.join(dir, 'entities-key.txt'), 'k1');
    assert.deepEqual(blockTable(dir).entities, { 'minecraft:oak_boat': [] });
    fs.writeFileSync(path.join(dir, 'entities.json.gz'), 'not gzip');
    fs.writeFileSync(path.join(dir, 'key.txt'), 'k2');
    fs.writeFileSync(path.join(dir, 'entities-key.txt'), 'k2');
    assert.equal(blockTable(dir).entities, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('the swap picker lists blocks the table draws, and one block brings all its states with their textures', () => {
  const table = {
    tex: [{ id: 'minecraft:block/stone' }, { id: 'minecraft:block/oak_planks' }],
    states: {
      'minecraft:air': { n: 'minecraft:air', p: '', air: true },
      'minecraft:barrier': { n: 'minecraft:barrier', p: '', air: false, fallback: true, q: [[0, 1]] },
      'minecraft:wall_torch[facing=north]': {
        n: 'minecraft:wall_torch',
        p: 'facing=north',
        i: 'minecraft:torch',
        q: [],
      },
      'minecraft:oak_sign[rotation=0]': { n: 'minecraft:oak_sign', p: 'rotation=0', be: 'minecraft:sign', q: [[1, 1]] },
      'minecraft:oak_sign[rotation=1]': { n: 'minecraft:oak_sign', p: 'rotation=1', be: 'minecraft:sign', q: [[1, 2]] },
    },
    defaults: {
      'minecraft:air': '',
      'minecraft:barrier': '',
      'minecraft:wall_torch': 'facing=north',
      'minecraft:oak_sign': 'rotation=0',
    },
    items: { 'minecraft:torch': 'minecraft:block/torch' },
  };
  assert.deepEqual(blocksOf(table).blocks, [
    ['minecraft:wall_torch', 'minecraft:block/torch', 'facing', ''],
    ['minecraft:oak_sign', 'minecraft:block/oak_planks', 'rotation', 'minecraft:sign'],
  ]);
  const b = blockOf(table, 'minecraft:oak_sign');
  assert.deepEqual(b.tex, [{ id: 'minecraft:block/oak_planks' }]);
  assert.deepEqual(
    b.states.map((e) => [e.p, e.q]),
    [
      ['rotation=0', [[0, 1]]],
      ['rotation=1', [[0, 2]]],
    ],
  );
  assert.equal(b.def, 'rotation=0');
  assert.equal(blockOf(table, 'constructor'), null);
});

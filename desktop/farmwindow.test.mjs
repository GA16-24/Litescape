import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { counts } from '../src/client/resources/web/sections.js';
import { zip } from '../web-dev/zip.mjs';
import { sectionsBody } from './farm.js';
import { readNbt, readSchematic, stateKey } from './litematic.js';
import { nbt, overlap, pack, short } from './nbt-fixture.mjs';
import { BrowserWindow, dialog, nativeTheme, screen, session, stub, utilityProcess } from './stub-electron.mjs';
import { assertPlankCopy, plankHouse } from './studio-spatial-fixture.mjs';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const { setupFarm } = await import('./farmwindow.js');
const cottage = fs.readFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url));

const viewerAsset = (name) => fs.readFileSync(new URL(`../src/client/resources/web/${name}`, import.meta.url));
const comparisonAssets = {
  'web/comparison.js': viewerAsset('comparison.js'),
  'web/comparison.css': viewerAsset('comparison.css'),
  'web/comparison-locales.js': viewerAsset('comparison-locales.js'),
};

function comparisonFixture(context, assets = comparisonAssets) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-compare-'));
  stub.userData = root;
  context.mock.method(os, 'homedir', () => root);
  context.mock.timers.enable({ apis: ['setTimeout'] });
  context.after(() => {
    for (const w of BrowserWindow.getAllWindows()) w.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const file = path.join(root, 'mod.jar');
  fs.writeFileSync(file, zip({ 'web/index.html': viewerAsset('index.html'), ...assets }));
  const sessions = new Map();
  context.mock.method(session, 'fromPartition', (partition) => ({
    registerPreloadScript() {},
    protocol: {
      handle: (_, handler) => sessions.set(partition, handler),
      unhandle: () => sessions.delete(partition),
    },
  }));
  const farm = setupFarm({ mod: { mc: '26.3', file }, server: new EventEmitter(), instanceDirs: () => [] });
  const baseline = path.join(root, 'build.litematic');
  const candidate = path.join(root, 'revision', 'build.litematic');
  const revised = fs.readFileSync(
    new URL('../src/gametest/resources/litescape/cottage-replaced.litematic', import.meta.url),
  );
  fs.mkdirSync(path.dirname(candidate));
  fs.writeFileSync(baseline, cottage);
  fs.writeFileSync(candidate, revised);
  const picks = [];
  const picker = context.mock.method(dialog, 'showOpenDialog', async () => {
    const choice = picks.shift();
    return { canceled: !choice, filePaths: choice ? [choice] : [] };
  });
  const warnings = [];
  context.mock.method(dialog, 'showMessageBox', async (_win, box) => warnings.push(box.detail));
  const compare = (...paths) => {
    picks.push(...paths);
    return farm.compareFiles();
  };
  return { root, farm, baseline, candidate, revised, compare, picker, warnings, sessions };
}

test('Compare snapshots both files in order and keeps the original window, storage and bytes untouched', async (context) => {
  const { root, farm, baseline, candidate, revised, compare, picker, warnings, sessions } = comparisonFixture(context);
  await farm.openFiles([baseline]);
  const [original] = BrowserWindow.getAllWindows();
  original.focus();
  const originalUrl = original.webContents.getURL();
  const compareOnce = compare(baseline, candidate);
  await farm.compareFiles();
  await compareOnce;
  assert.deepEqual(warnings, []);
  assert.deepEqual(
    picker.mock.calls.map(({ arguments: [, options] }) => options.message),
    ['Choose the original schematic', 'Choose the revision to compare with build.litematic'],
  );
  const [, win] = BrowserWindow.getAllWindows();
  const { partition } = win.opts.webPreferences;
  assert.match(partition, /^comparison-/);
  assert.deepEqual(win.webContents.openHandler({}), { action: 'deny' });
  const get = (route, method = 'GET') =>
    sessions.get(partition)(new Request(`litescape-app://viewer/${route}`, { method }));
  assert.match(await (await get('index.html')).text(), /data-comparison/);
  for (const [asset, content] of Object.entries(comparisonAssets)) {
    const response = await get(path.basename(asset));
    assert.equal(response.headers.get('Content-Type'), asset.endsWith('.css') ? 'text/css' : 'text/javascript');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), content);
  }
  const state = await (await get('api/state')).json();
  assert.equal(state.comparison, true);
  assert.equal(state.inWorld, false);
  assert.equal(state.files.length, 1);
  const [{ id }] = state.files;
  assert.equal(win.webContents.getURL(), `litescape-app://viewer/index.html#/file/${id}`);
  const view = await (await get(`api/view?id=${id}`)).json();
  assert.equal(view.comparison.baseline, 'build.litematic');
  assert.equal(view.comparison.candidate, 'build.litematic');
  assert.deepEqual(view.comparison.origin, [0, 0, 0]);
  assert.equal(view.comparison.result.complete, true);
  assert.equal(view.comparison.result.totals.changed, 313);
  const change = view.comparison.result.changes[0];
  assert.equal(change.before.id, 'minecraft:oak_planks');
  assert.equal(change.after.id, 'minecraft:spruce_planks');
  assert.ok(!view.canSaveReplacements);
  assert.ok(!JSON.stringify([view, state]).includes(root));
  assert.equal((await get('api/view?id=another')).status, 404);
  assert.equal((await get(`api/file/check?id=${id}`)).status, 404);
  for (const api of ['file/save', 'app/open', 'farm', 'farm/stop'])
    assert.equal((await get(`api/${api}?id=${id}`, 'POST')).status, 403);
  assert.deepEqual(fs.readFileSync(baseline), cottage);
  assert.deepEqual(fs.readFileSync(candidate), revised);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'schematics.json'))), [baseline]);
  const bytes = sectionsBody(readSchematic(candidate));
  fs.rmSync(candidate);
  assert.deepEqual(Buffer.from(await (await get(view.sections)).arrayBuffer()), bytes);
  win.close();
  assert.ok(!sessions.has(partition));
  assert.equal(original.webContents.getURL(), originalUrl);
  assert.deepEqual(BrowserWindow.getAllWindows(), [original]);
});

test('Compare cancels at either picker and rejects missing, unsupported, damaged and duplicate inputs', async (context) => {
  const { root, baseline, candidate, compare, warnings } = comparisonFixture(context);
  await compare(null);
  await compare(baseline, null);
  assert.deepEqual(warnings, []);
  await compare(baseline, path.join(root, 'gone.schem'));
  await compare(baseline, 'other.txt');
  fs.writeFileSync(candidate, 'not gzip');
  await compare(candidate, baseline);
  await compare(baseline, candidate);
  await compare(baseline, baseline);
  const partial = path.join(root, 'partial.schem');
  fs.writeFileSync(
    partial,
    nbt({
      Version: 2,
      Width: short(1),
      Height: short(1),
      Length: short(1),
      Metadata: { WEOffsetX: 1 },
      Palette: { 'minecraft:stone': 0 },
      BlockData: Buffer.from([0]),
    }),
  );
  await compare(baseline, partial);
  assert.match(warnings[0], /can't read/);
  assert.match(warnings[1], /Litematica/);
  assert.match(warnings[2], /damaged/);
  assert.match(warnings[3], /damaged/);
  assert.match(warnings[4], /different files/);
  assert.match(warnings[5], /cannot be aligned/);
  assert.equal(BrowserWindow.getAllWindows().length, 0);
  assert.equal(fs.existsSync(path.join(root, 'schematics.json')), false);
  assert.deepEqual(fs.readFileSync(baseline), cottage);
});

for (const asset of Object.keys(comparisonAssets))
  for (const defect of ['missing', 'empty'])
    test(`a viewer with ${defect} ${asset} cannot start a comparison`, async (context) => {
      const assets = { ...comparisonAssets };
      if (defect === 'missing') delete assets[asset];
      else assets[asset] = Buffer.alloc(0);
      const { farm, picker } = comparisonFixture(context, assets);
      assert.equal(farm.canCompare, false);
      await farm.compareFiles();
      assert.equal(picker.mock.callCount(), 0);
    });

async function fixture(context, name = 'original.litematic') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-copy-'));
  context.after(() => {
    for (const w of BrowserWindow.getAllWindows()) w.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  context.mock.timers.enable({ apis: ['setTimeout'] });
  context.mock.method(os, 'homedir', () => root);
  const blocks = path.join(root, '.litescape', 'blocks', '26.3');
  fs.mkdirSync(blocks, { recursive: true });
  const states = {
    'minecraft:oak_planks': { n: 'minecraft:oak_planks', q: [] },
    'minecraft:spruce_planks': { n: 'minecraft:spruce_planks', q: [] },
    'minecraft:stone': { n: 'minecraft:stone', q: [] },
    'minecraft:chest[facing=north,type=single,waterlogged=false]': {
      n: 'minecraft:chest',
      p: 'facing=north,type=single,waterlogged=false',
      be: 'minecraft:chest',
      q: [],
    },
    'minecraft:barrel[facing=north,open=false]': {
      n: 'minecraft:barrel',
      p: 'facing=north,open=false',
      be: 'minecraft:barrel',
      q: [],
    },
  };
  for (const n of ['minecraft:oak_log', 'minecraft:spruce_log'])
    for (const p of ['axis=x', 'axis=z']) states[`${n}[${p}]`] = { n, p, q: [] };
  fs.writeFileSync(path.join(blocks, 'states.json.gz'), zlib.gzipSync(JSON.stringify({ states })));
  fs.writeFileSync(path.join(blocks, 'key.txt'), 'test');
  stub.userData = root;
  const dir = path.join(root, 'schematics');
  fs.mkdirSync(dir);
  const source = path.join(dir, name);
  fs.writeFileSync(source, cottage);
  fs.utimesSync(source, 1, 1);
  const dest = path.join(dir, 'copy.litematic');
  let handle;
  session.fromPartition = () => ({
    registerPreloadScript() {},
    protocol: {
      handle(_scheme, handler) {
        handle = handler;
      },
    },
  });
  const farm = setupFarm({
    mod: { mc: '26.3' },
    server: new EventEmitter(),
    serverDir: () => root,
    instanceDirs: () => [root],
  });
  const api = (route, options) => handle(new Request(`litescape-app://viewer/api/${route}`, options));
  const { files } = await (await api('state')).json();
  const [{ id, modified }] = files;
  const oak = readSchematic(source).palette.findIndex((block) => stateKey(block) === 'minecraft:oak_planks');
  const body = JSON.stringify({ states: [[oak, 'minecraft:spruce_planks', '']], revision: hash('sha256', cottage) });
  const save = async (...choices) => {
    const prompts = [];
    dialog.showSaveDialog = async (_window, options) => {
      prompts.push(options.defaultPath);
      assert.ok(options.properties.includes('showOverwriteConfirmation'));
      const filePath = choices.shift();
      return { canceled: !filePath, filePath };
    };
    const response = await api(`file/save?id=${id}&modified=${modified}`, { method: 'POST', body });
    assert.deepEqual(fs.readFileSync(source), cottage);
    return { status: response.status, result: await response.json(), prompts };
  };
  return { root, source, dest, bare: path.join(dir, 'copy'), dir, save, api, id, modified, farm, handle };
}

test('Save a copy uses the file extension even when the display name ends in .schem', async (context) => {
  const { api, id } = await fixture(context, 'cottage.schem.litematic');
  const view = await (await api(`view?id=${id}`)).json();
  assert.equal(view.canSaveReplacements, true);
});

test('Farm Test checks the displayed version against disk even while the file list is cached', async (context) => {
  const { source, api, id, modified } = await fixture(context);
  const run = () =>
    api(`farm?id=${id}&modified=${modified}&revision=${hash('sha256', cottage)}&ticks=12000`, { method: 'POST' });
  assert.deepEqual(await (await run()).json(), { error: 'Agree to the Minecraft EULA first' });
  fs.utimesSync(source, 2, 2);
  const stale = await run();
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { error: 'This file changed since you opened it' });
});

test('Farm Test refuses a different schematic even when its timestamp is preserved', async (context) => {
  const { source, dest, api, id, save } = await fixture(context);
  const view = await (await api(`view?id=${id}`)).json();
  assert.equal(view.revision, hash('sha256', cottage));
  assert.equal((await api(view.sections.slice(4))).status, 200);
  assert.equal((await save(dest)).status, 200);
  fs.copyFileSync(dest, source);
  fs.utimesSync(source, 1, 1);
  const run = await api(`farm?id=${id}&modified=${view.modified}&revision=${view.revision}&ticks=12000`, {
    method: 'POST',
  });
  assert.equal(run.status, 409);
  assert.deepEqual(await run.json(), { error: 'This file changed since you opened it' });
});

async function farmFixture(context) {
  const { BrowserWindow, powerSaveBlocker } = await import('./stub-electron.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-farm-'));
  stub.userData = root;
  fs.mkdirSync(path.join(root, 'schematics'));
  for (const name of ['first', 'second']) fs.writeFileSync(path.join(root, 'schematics', `${name}.litematic`), cottage);
  fs.writeFileSync(path.join(root, 'eula.txt'), 'eula=true');
  const server = Object.assign(new EventEmitter(), { running: true, starts: 1, whenRunning: async () => {} });
  const commands = [];
  server.send = (command) => commands.push(command);
  let handle;
  session.fromPartition = () => ({
    registerPreloadScript() {},
    protocol: {
      handle: (_scheme, handler) => {
        handle = handler;
      },
    },
  });
  const blocker = context.mock.method(powerSaveBlocker, 'stop');
  const farm = setupFarm({ mod: { mc: '26.3' }, server, serverDir: () => root, instanceDirs: () => [root] });
  farm.openFarm();
  const win = BrowserWindow.getAllWindows().at(-1);
  win.isFocused = () => true;
  context.after(() => {
    win.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const api = (route, method = 'GET') => handle(new Request(`litescape-app://viewer/api/${route}`, { method }));
  const { files } = await (await api('state')).json();
  const start = ({ id, modified }, extra = '') =>
    api(`farm?id=${id}&modified=${modified}&revision=${hash('sha256', cottage)}&ticks=12000${extra}`, 'POST');
  const status = async () => (await api('farm')).json();
  const stop = () => api('farm/stop', 'POST');
  const job = () => JSON.parse(fs.readFileSync(path.join(root, 'litweb-farm', 'job.json'), 'utf8'));
  const report = (value) => server.emit('farm', { id: job().id, ...value });
  return { server, commands, blocker, start, status, stop, report, files, job };
}

test('competing submissions during startup and after dispatch preserve the first test and its results', async (context) => {
  const {
    server,
    commands,
    blocker,
    start,
    status,
    stop,
    report,
    files: [a, b],
  } = await farmFixture(context);
  const ready = Promise.withResolvers();
  server.whenRunning = () => ready.promise;
  server.stage = { stage: 'booting' };
  assert.equal((await start(a)).status, 200);
  assert.deepEqual((await status()).stage, server.stage);
  const busy = await start(b);
  assert.equal(busy.status, 409);
  assert.equal((await busy.json()).active.id, a.id);
  assert.deepEqual(commands, []);
  ready.resolve();
  await ready.promise;
  assert.equal((await start(b)).status, 409);
  report({ state: 'running', ticks: 123 });
  const conflict = await start(b);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).active.ticks, 123);
  assert.equal(blocker.mock.callCount(), 0);
  report({ state: 'done', ticks: 12000, items: [['minecraft:iron_ingot', 'Iron Ingot', 42]] });
  assert.equal(blocker.mock.callCount(), 1);
  report({ id: b.id, state: 'error', error: 'Another command failed' });
  await stop();
  assert.equal((await status()).items[0][2], 42);
  assert.deepEqual(commands, ['litweb-farm run']);
  assert.equal((await start(b)).status, 200);
  assert.equal((await status()).id, b.id);
  assert.equal(commands.length, 2);
});

test('busy and invalid force replies survive other reports and never stop the other farm', async (context) => {
  const {
    commands,
    job,
    start,
    status,
    stop,
    report,
    files: [a, b],
  } = await farmFixture(context);
  await start(b);
  const refused = job().id;
  await stop();
  report({ state: 'busy', conflict: true, active: { id: a.id }, error: 'Another farm is running' });
  report({ id: a.id, state: 'error', error: 'Loading timed out' });
  assert.equal((await status()).active.id, a.id);
  assert.equal((await status()).state, 'error');
  assert.deepEqual(commands, ['litweb-farm run']);
  await start(b, '&force=1&biome=minecraft:missing');
  assert.notEqual(job().id, refused);
  report({ id: refused, state: 'running' });
  assert.equal((await status()).state, 'sent');
  report({ state: 'error', rejected: true, error: 'Missing biome' });
  report({ id: a.id, state: 'done' });
  assert.equal((await status()).error, 'Missing biome');
  await start(b);
  await stop();
  report({ state: 'clearing', execution: 'original' });
  report({ state: 'running', execution: 'replacement' });
  assert.equal((await status()).state, 'clearing');
  report({ state: 'stopped', execution: 'original' });
  assert.equal((await status()).state, 'stopped');
  assert.deepEqual(commands, ['litweb-farm run', 'litweb-farm run', 'litweb-farm run', 'litweb-farm stop original']);
});

test('Stop targets only the accepted execution and older servers can finish reporting an error', async (context) => {
  const {
    start,
    status,
    stop,
    report,
    commands,
    files: [a],
  } = await farmFixture(context);
  await start(a);
  report({ state: 'running', execution: 'first' });
  await stop();
  assert.equal(commands.at(-1), 'litweb-farm stop first');
  report({ state: 'stopped', execution: 'first' });
  await start(a);
  report({ state: 'error' });
  report({ state: 'error', error: 'Details from the older server' });
  assert.equal((await status()).error, 'Details from the older server');
});

test('Save as refuses the original and its other names', async (context) => {
  const { source, dest, bare, save } = await fixture(context);
  fs.linkSync(source, dest);
  for (const name of [source, dest, bare]) {
    assert.equal((await save(name)).status, 409);
    assert.equal(fs.statSync(dest).ino, fs.statSync(source).ino);
  }
  if (process.platform !== 'win32') {
    fs.symlinkSync(dest, `${dest}.litematic`);
    assert.equal((await save(`${dest}.litematic`)).status, 409);
  }
});

test('Save as opens the complete copy and only replaces the exact name confirmed', async (context) => {
  const { dest, bare, save } = await fixture(context);
  const created = await save(bare);
  assert.ok(created.result.id);
  assert.ok(readSchematic(dest).palette.some((block) => stateKey(block) === 'minecraft:spruce_planks'));
  fs.writeFileSync(dest, 'keep');
  const canceled = await save(bare, null);
  assert.equal(canceled.prompts[1], dest);
  assert.deepEqual(canceled.result, {});
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  const replaced = await save(bare, dest);
  assert.equal(replaced.result.id, created.result.id);
  assert.ok(readSchematic(dest).palette.some((block) => stateKey(block) === 'minecraft:spruce_planks'));
});

async function studioFixture(context, bytes = cottage) {
  const f = await fixture(context);
  fs.writeFileSync(f.source, bytes);
  fs.utimesSync(f.source, 1, 1);
  const view = await (await f.api(`view?id=${f.id}`)).json();
  const oak = view.palette.findIndex((e) => e.n === 'minecraft:oak_planks');
  const raw = readSchematic(f.source);
  const used = raw.storedCounts ?? counts(raw.blocks, raw.palette.length);
  const save = async (filePath, states = [[oak, 'minecraft:spruce_planks', '']], stored = used[oak], cells) => {
    dialog.showSaveDialog = async () => ({ canceled: !filePath, filePath });
    const response = await f.api(`file/save?id=${f.id}&modified=${view.modified}`, {
      method: 'POST',
      body: JSON.stringify({ states, stored, cells, revision: view.revision, studio: true }),
    });
    const result = await response.json();
    if (!response.ok) {
      assert.ok(result.error);
      assert.equal(result.id, undefined);
      assert.equal(result.revision, undefined);
    }
    return { status: response.status, result };
  };
  return { ...f, oak, save };
}

test('Erase checks the last occupied block at preview, save and explicit reopen', async (context) => {
  const bytes = nbt({
    Metadata: { TotalBlocks: 1, TotalVolume: 3 },
    Regions: {
      Row: {
        Position: { x: 0, y: 0, z: 0 },
        Size: { x: 3, y: 1, z: 1 },
        BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: 'minecraft:oak_planks' }],
        BlockStates: pack([0, 1, 0], 2),
      },
    },
  });
  const { api, id, dir, dest, source } = await studioFixture(context, bytes);
  const { revision, modified } = await (await api(`view?id=${id}`)).json();
  const draft = {
    studio: true,
    revision,
    states: [],
    stored: 1,
    cells: [[1, 'minecraft:air', '', [1]]],
    shifts: { steps: [['erase', 1, 1, 'minecraft:oak_planks']], paint: [] },
  };
  const post = (route, body = draft) =>
    api(`file/${route}?id=${id}&modified=${modified}`, { method: 'POST', body: JSON.stringify(body) });
  dialog.showSaveDialog = () => assert.fail('unexpected dialog');
  assert.deepEqual(await (await post('move')).json(), { ok: true });
  assert.equal((await post('move', { ...draft, shifts: undefined })).status, 400);
  dialog.showSaveDialog = async () => ({ canceled: true });
  assert.deepEqual(await (await post('save')).json(), { canceled: true });
  assert.deepEqual(fs.readdirSync(dir), [path.basename(source)]);
  dialog.showSaveDialog = async () => ({ filePath: dest });
  const copy = await (await post('save')).json();
  const saved = fs.readFileSync(dest);
  assert.equal(copy.revision, hash('sha256', saved));
  assert.equal(readNbt(saved).Metadata.TotalBlocks, 0);
  assert.deepEqual(readNbt(saved).Regions.Row.BlockStates, pack([0, 0, 0], 2));
  assert.equal((await api(`view?id=${copy.id}&revision=${copy.revision}`)).status, 200);
  assert.deepEqual(fs.readFileSync(source), bytes);
  fs.writeFileSync(dest, bytes);
  fs.utimesSync(dest, 1, 1);
  assert.equal((await api(`view?id=${copy.id}&revision=${copy.revision}`)).status, 409);
  fs.unlinkSync(dest);
  fs.writeFileSync(source, cottage);
  fs.utimesSync(source, 1, 1);
  for (const route of ['move', 'save']) assert.equal((await post(route)).status, 409);
  assert.deepEqual(fs.readdirSync(dir), [path.basename(source)]);
});

test('Move preflight never opens a picker, and saving checks the same revision and the actual copy', async (context) => {
  const bytes = nbt({
    Regions: {
      Beam: {
        Position: { x: 1, y: 0, z: 0 },
        Size: { x: -2, y: 1, z: 1 },
        BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: 'minecraft:oak_planks' }],
        BlockStates: pack([1, 0], 2),
      },
    },
  });
  const { api, id, dest, source } = await studioFixture(context, bytes);
  const { revision, modified } = await (await api(`view?id=${id}`)).json();
  const draft = {
    studio: true,
    revision,
    states: [],
    stored: 2,
    cells: [
      [1, 'minecraft:air', '', [0]],
      [0, 'minecraft:oak_planks', '', [1]],
    ],
    shifts: { steps: [[[1, 0, 0], [0]]], paint: [] },
  };
  const post = (route, body = draft) =>
    api(`file/${route}?id=${id}&modified=${modified}`, { method: 'POST', body: JSON.stringify(body) });
  dialog.showSaveDialog = () => assert.fail('unexpected dialog');
  assert.deepEqual(await (await post('move')).json(), { ok: true });
  for (const shifts of [undefined, null, { steps: [], paint: [] }, { steps: [[[1, 0, 0], [1]]], paint: [] }]) {
    assert.ok((await post('move', { ...draft, shifts })).status >= 400);
  }
  assert.equal(fs.existsSync(dest), false);
  dialog.showSaveDialog = async () => ({ filePath: dest });
  const result = await (await post('save')).json();
  assert.equal(result.revision, hash('sha256', fs.readFileSync(dest)));
  assert.deepEqual(readNbt(fs.readFileSync(dest)).Regions.Beam.BlockStates, pack([0, 1], 2));
  assert.deepEqual(fs.readFileSync(source), bytes);
  fs.unlinkSync(dest);
  fs.writeFileSync(source, cottage);
  fs.utimesSync(source, 1, 1);
  for (const route of ['move', 'save']) assert.equal((await post(route)).status, 409);
  assert.equal(fs.existsSync(dest), false);
});

const spruce = (indices) => [[1, 'minecraft:spruce_planks', '', indices]];

for (const indices of [[21], [18, 19, 20, 21, 22, 23]]) {
  test(`Studio saves and reopens exactly ${indices.length} roof plank(s) and leaves the floor intact`, async (context) => {
    const { save, source, dest, api } = await studioFixture(context, plankHouse());
    const cells = spruce(indices);
    assert.deepEqual((await save(null, [], indices.length, cells)).result, { canceled: true });
    assert.equal((await save(source, [], indices.length, cells)).status, 409);
    const { status, result } = await save(dest, [], indices.length, cells);
    assert.equal(status, 200);
    assertPlankCopy(fs.readFileSync(source), fs.readFileSync(dest), indices);
    assert.equal(result.revision, hash('sha256', fs.readFileSync(dest)));
    const view = await (await api(`view?id=${result.id}&revision=${result.revision}`)).json();
    assert.equal(view.revision, result.revision);
    assert.deepEqual(view.size, [3, 4, 2]);
    assert.equal(view.palette[4].n, 'minecraft:spruce_planks');
    assert.equal((await api(view.sections.slice(4))).status, 200);
    assert.equal((await save(dest, [], indices.length, cells)).status, 409);
  });
}

test('a malformed selection never widens to a whole material or reaches the ordinary save path', async (context) => {
  const bytes = plankHouse();
  const { save, source, dest, dir, api, id, modified } = await studioFixture(context, bytes);
  const states = [[1, 'minecraft:spruce_planks', '']];
  for (const cells of [null, [], spruce([]), spruce([21])])
    assert.equal((await save(dest, states, 12, cells)).status, 400);
  for (const indices of [[21, 21], [6], [24], [-1], [0.5]])
    assert.ok((await save(dest, [], indices.length, spruce(indices))).status >= 400);
  assert.equal((await save(dest, [], 2, spruce([21]))).status, 400);
  const ordinary = await api(`file/save?id=${id}&modified=${modified}`, {
    method: 'POST',
    body: JSON.stringify({ states, cells: spruce([21]), revision: hash('sha256', bytes) }),
  });
  assert.equal(ordinary.status, 400);
  assert.deepEqual(fs.readdirSync(dir), ['original.litematic']);
  assert.deepEqual(fs.readFileSync(source), bytes);
});

test('a short selection write or same-time source change leaves no copy or staging directory', async (context) => {
  const bytes = plankHouse();
  const { save, source, dest, dir } = await studioFixture(context, bytes);
  const write = fs.writeFileSync;
  const shortWrite = context.mock.method(fs, 'writeFileSync', (file, data, options) =>
    write(file, data.subarray(0, 10), options),
  );
  assert.equal((await save(dest, [], 1, spruce([21]))).status, 500);
  shortWrite.mock.restore();
  assert.deepEqual(fs.readFileSync(source), bytes);
  const changed = plankHouse([1]);
  fs.writeFileSync(source, changed);
  fs.utimesSync(source, 1, 1);
  assert.equal((await save(dest, [], 1, spruce([21]))).status, 409);
  assert.deepEqual(fs.readdirSync(dir), ['original.litematic']);
  assert.deepEqual(fs.readFileSync(source), changed);
});

test('Studio cancel returns no receipt and zero net edits create no file', async (context) => {
  const { save, oak, dir, dest, source } = await studioFixture(context);
  assert.deepEqual((await save(null)).result, { canceled: true });
  for (const states of [[], [[oak, 'minecraft:oak_planks', '']], [[0, 'minecraft:spruce_planks', '']]]) {
    assert.equal((await save(dest, states)).status, 400);
  }
  assert.deepEqual(fs.readdirSync(dir), ['original.litematic']);
  assert.deepEqual(fs.readFileSync(source), cottage);
});

test('Studio never overwrites the source, aliases, existing files or a concurrent creator', async (context) => {
  const { source, dest, bare, save } = await studioFixture(context);
  assert.equal((await save(source)).status, 409);
  fs.linkSync(source, dest);
  assert.equal((await save(bare)).status, 409);
  fs.unlinkSync(dest);
  if (process.platform !== 'win32') {
    fs.symlinkSync(source, dest);
    assert.equal((await save(dest)).status, 409);
    fs.unlinkSync(dest);
  }
  fs.writeFileSync(dest, 'keep');
  assert.equal((await save(dest)).status, 409);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  fs.unlinkSync(dest);
  const link = fs.linkSync;
  context.mock.method(fs, 'linkSync', (tmp, target) => {
    fs.writeFileSync(target, 'first', { flag: 'wx' });
    link(tmp, target);
  });
  assert.equal((await save(dest)).status, 409);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'first');
  assert.deepEqual(fs.readFileSync(source), cottage);
});

test('Studio rechecks source bytes even at the same timestamp and leaves failed writes unpublished', async (context) => {
  const { source, dest, save, dir } = await studioFixture(context);
  const write = fs.writeFileSync;
  const partial = context.mock.method(fs, 'writeFileSync', (file, data, options) => {
    write(file, data.subarray(0, 10), options);
    throw new Error('Disk full');
  });
  assert.equal((await save(dest)).status, 500);
  partial.mock.restore();
  assert.deepEqual(fs.readFileSync(source), cottage);
  fs.writeFileSync(source, zlib.gzipSync(zlib.gunzipSync(cottage), { level: 0 }));
  fs.utimesSync(source, 1, 1);
  assert.equal((await save(dest)).status, 409);
  assert.deepEqual(fs.readdirSync(dir), ['original.litematic']);
});

test('Studio stops before publication if the source changes during the write', async (context) => {
  const { source, dest, save } = await studioFixture(context);
  const write = fs.writeFileSync;
  context.mock.method(fs, 'writeFileSync', (...args) => {
    write(...args);
    write(source, 'new source');
    fs.utimesSync(source, 1, 1);
  });
  assert.equal((await save(dest)).status, 409);
  assert.equal(fs.readFileSync(source, 'utf8'), 'new source');
  assert.equal(fs.existsSync(dest), false);
});

test('Studio rejects a writer that puts the right block counts in the wrong positions', async (context) => {
  const pair = (wood, cells) =>
    nbt({
      Regions: {
        pair: {
          Position: { x: 0, y: 0, z: 0 },
          Size: { x: 2, y: 1, z: 1 },
          BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: wood }],
          BlockStates: pack(cells, 2),
        },
      },
    });
  const { dest, save } = await studioFixture(context, pair('minecraft:oak_planks', [1, 0]));
  const wrong = pair('minecraft:spruce_planks', [0, 1]);
  context.mock.method(zlib, 'gzipSync', () => wrong);
  const { status, result } = await save(dest);
  assert.equal(status, 409);
  assert.equal(result.error, 'The copy did not match the preview');
});

test('Studio waits for disk verification and never navigates away from a new selection', async (context) => {
  const { root, source, save, farm, api } = await studioFixture(context);
  const dest = path.join(root, 'outside.litematic');
  const other = path.join(root, 'other.litematic');
  fs.writeFileSync(other, cottage);
  const otherId = await farm.openFiles([other], null);
  await farm.openFiles([source]);
  const win = BrowserWindow.getAllWindows().at(-1);
  const reading = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const fork = utilityProcess.fork;
  context.mock.method(utilityProcess, 'fork', (file) => {
    const child = fork(file);
    const post = child.postMessage;
    child.postMessage = async (data) => {
      if (data.file === dest) {
        reading.resolve();
        await resume.promise;
      }
      return post(data);
    };
    return child;
  });
  let finished = false;
  const pending = save(dest).finally(() => {
    finished = true;
  });
  await reading.promise;
  assert.ok(fs.existsSync(dest));
  assert.ok(!(await (await api('state')).json()).files.some((f) => f.name === 'outside'));
  const selected = `litescape-app://viewer/index.html#/file/${otherId}`;
  await win.loadURL(selected);
  assert.equal(finished, false);
  resume.resolve();
  const { result: copy } = await pending;
  assert.equal(copy.revision, hash('sha256', fs.readFileSync(dest)));
  assert.ok((await (await api('state')).json()).files.some((f) => f.id === copy.id));
  assert.equal(win.webContents.getURL(), selected);
  assert.deepEqual(fs.readFileSync(source), cottage);
  assert.deepEqual(fs.readFileSync(other), cottage);
});

test('Studio reads back the published file and rejects corrupt, stale and recompressed output', async (context) => {
  const { source, dest, save } = await studioFixture(context);
  const link = fs.linkSync;
  for (const substitute of [
    () => 'corrupt',
    () => cottage,
    (out) => zlib.gzipSync(zlib.gunzipSync(out), { level: 0 }),
  ]) {
    const change = context.mock.method(fs, 'linkSync', (tmp, target) => {
      link(tmp, target);
      fs.writeFileSync(target, substitute(fs.readFileSync(tmp)));
    });
    assert.equal((await save(dest)).status, 409);
    change.mock.restore();
    fs.unlinkSync(dest);
  }
  assert.deepEqual(fs.readFileSync(source), cottage);
});

const drawer = 'storagedrawers:oak_full_drawers_1';
const chest = { Name: 'minecraft:chest', Properties: { facing: 'north', type: 'single', waterlogged: 'false' } };
const barrel = [1, 'minecraft:barrel', 'facing=north,open=false'];

// The cap covers the second cell of a negative-width region. Both entities use region-local coordinates.
function storage(covered, first = { Name: drawer, Properties: { facing: 'north' } }) {
  const item = { Slot: 0, id: 'minecraft:diamond', count: 19, components: { 'minecraft:custom_name': 'Keep me' } };
  const entity = (id, x) => ({ x, y: 0, z: 0, id, Items: [item], Custom: { serial: 42n } });
  const base = {
    Position: { x: 1, y: 0, z: 0 },
    Size: { x: -2, y: 1, z: 1 },
    BlockStatePalette: [first, { Name: drawer, Properties: { facing: 'south' } }],
    BlockStates: pack([0, 1], 2),
    TileEntities: [entity('storagedrawers:standard_drawers_1', 1)],
  };
  if (first.Name === chest.Name) base.TileEntities.push(entity(chest.Name, 0));
  const cap = {
    Position: base.Position,
    Size: { x: 1, y: 1, z: 1 },
    BlockStatePalette: [{ Name: 'minecraft:stone' }],
    BlockStates: pack([0], 2),
  };
  return { Version: 6, MinecraftDataVersion: 3953, Regions: covered ? { base, cap } : { base } };
}

for (const covered of [false, true]) {
  test(`Studio refuses an unknown drawer with items before writing (covered = ${covered})`, async (context) => {
    const bytes = nbt(storage(covered));
    const { source, dest, save } = await studioFixture(context, bytes);
    for (const [n, p] of [['minecraft:stone', ''], barrel.slice(1)]) {
      const states = [1, 2].map((i) => [i, n, p]);
      const { status, result } = await save(dest, states, 2);
      assert.equal(status, 409);
      assert.equal(result.error, 'This swap would lose block data. Choose another material.');
      assert.equal(fs.existsSync(dest), false);
    }
    assert.deepEqual(fs.readFileSync(source), bytes);
  });
}

test('Studio refuses an entity whose type disagrees with the source block table', async (context) => {
  const root = storage(true, chest);
  root.Regions.base.TileEntities[1].id = 'example:locked_chest';
  const bytes = nbt(root);
  const { source, dest, save } = await studioFixture(context, bytes);
  const { status, result } = await save(dest, [barrel], 1);
  assert.equal(status, 409);
  assert.equal(result.error, 'This swap would lose block data. Choose another material.');
  assert.equal(fs.existsSync(dest), false);
  assert.deepEqual(fs.readFileSync(source), bytes);
});

test('Studio transfers chest items to a barrel without touching a covered drawer', async (context) => {
  const expected = storage(true, chest);
  const bytes = nbt(expected);
  const { source, dest, save } = await studioFixture(context, bytes);
  const { status, result } = await save(dest, [barrel], 1);
  assert.equal(status, 200);
  expected.Regions.base.BlockStatePalette[0] = { Name: barrel[1], Properties: { facing: 'north', open: 'false' } };
  expected.Regions.base.TileEntities[1].id = barrel[1];
  const saved = fs.readFileSync(dest);
  assert.equal(result.revision, hash('sha256', saved));
  assert.deepEqual(zlib.gunzipSync(saved), zlib.gunzipSync(nbt(expected)));
  assert.deepEqual(fs.readFileSync(source), bytes);
});

test('Studio rejects writer output that loses transferred or unrelated block entity data', async (context) => {
  const bytes = nbt(storage(true, chest));
  const { source, dest, save } = await studioFixture(context, bytes);
  const gzip = zlib.gzipSync;
  for (const i of [0, 1]) {
    const writer = context.mock.method(zlib, 'gzipSync', (data) => {
      const wrong = readNbt(gzip(data));
      wrong.Regions.base.TileEntities[i].Items = [];
      writer.mock.restore();
      return nbt(wrong);
    });
    const { status, result } = await save(dest, [barrel], 1);
    assert.equal(status, 409);
    assert.equal(result.error, 'The copy did not match the preview');
    fs.unlinkSync(dest);
  }
  assert.deepEqual(fs.readFileSync(source), bytes);
});

const spruceX = [1, 'minecraft:spruce_log', 'axis=x'];
const spruceZ = [2, 'minecraft:spruce_log', 'axis=z'];

test('Studio refuses an incomplete material replacement even if the visible positions match', async (context) => {
  const { dest, save } = await studioFixture(context, overlap());
  for (const [states, stored] of [
    [[spruceX], 1],
    [[spruceX], 2],
    [[spruceX, spruceZ], 1],
    [[spruceX, spruceZ], undefined],
    [[spruceX, [2, 'minecraft:spruce_planks', '']], 2],
  ]) {
    assert.equal((await save(dest, states, stored)).status, 409);
    assert.equal(fs.existsSync(dest), false);
  }
});

test('Studio checks packed positions under a cap even when writer bytes and merged view agree', async (context) => {
  const bytes = overlap();
  const { dest, save } = await studioFixture(context, bytes);
  for (const change of [
    ({ base }) => (base.BlockStates = pack([0, 0], 2)),
    ({ base }) => (base.BlockStatePalette[1].Name = 'minecraft:oak_log'),
    ({ base, cap }) => {
      base.Position.x++;
      cap.Position.x++;
    },
  ]) {
    const wrong = readNbt(bytes);
    for (const state of wrong.Regions.base.BlockStatePalette) state.Name = 'minecraft:spruce_log';
    change(wrong.Regions);
    const out = nbt(wrong);
    const writer = context.mock.method(zlib, 'gzipSync', () => out);
    const { status, result } = await save(dest, [spruceX, spruceZ], 2);
    assert.equal(status, 409);
    assert.equal(result.error, 'The copy did not match the preview');
    writer.mock.restore();
    fs.unlinkSync(dest);
  }
});

test('Studio saves a covered property-only change after a material round trip', async (context) => {
  const bytes = overlap();
  const { dest, save } = await studioFixture(context, bytes);
  const { status } = await save(dest, [[2, 'minecraft:oak_log', 'axis=x']], 1);
  assert.equal(status, 200);
  assert.deepEqual(readNbt(fs.readFileSync(dest)), readNbt(overlap({ axis: 'x' })));
});

for (const [name, options, stored] of [
  ['covered variant', {}, 2],
  ['same state twice', { axis: 'x' }, 2],
  ['oak cap', { cap: 'minecraft:oak_log' }, 3],
  ['air cap', { cap: 'minecraft:air' }, 2],
  ['disjoint regions', { x: 2 }, 2],
]) {
  test(`Studio verifies all stored logs with ${name}`, async (context) => {
    const bytes = overlap(options);
    const { source, dest, save } = await studioFixture(context, bytes);
    const states = options.axis === 'x' ? [spruceX] : [spruceX, spruceZ];
    const { status, result } = await save(dest, states, stored);
    assert.equal(status, 200);
    const expected = readNbt(bytes);
    for (const r of Object.values(expected.Regions)) {
      for (const entry of r.BlockStatePalette)
        if (entry.Name === 'minecraft:oak_log') entry.Name = 'minecraft:spruce_log';
    }
    assert.deepEqual(zlib.gunzipSync(fs.readFileSync(dest)), zlib.gunzipSync(nbt(expected)));
    assert.equal(result.revision, hash('sha256', fs.readFileSync(dest)));
    assert.deepEqual(fs.readFileSync(source), bytes);
  });
}

test('Studio verifies a signed multi-region copy, lists it and rechecks bytes on explicit reopen', async (context) => {
  const region = (x, width, names, cells) => ({
    Position: { x, y: 1, z: 0 },
    Size: { x: width, y: 1, z: 1 },
    BlockStatePalette: names.map((n) => ({ Name: `minecraft:${n}` })),
    BlockStates: pack(cells, 2),
    TileEntities: [],
    Extra: 'keep',
  });
  const bytes = nbt({
    Metadata: { Name: 'Test' },
    Regions: {
      a: region(-2, 3, ['air', 'oak_planks', 'spruce_planks'], [1, 0, 2]),
      b: region(8, -4, ['air', 'stone', 'oak_planks'], [1, 2, 1, 2]),
    },
  });
  const { source, dest, bare, save, api, id } = await studioFixture(context, bytes);
  const { result: copy } = await save(bare);
  assert.equal(copy.name, 'copy.litematic');
  assert.notEqual(copy.id, id);
  assert.equal(copy.revision, hash('sha256', fs.readFileSync(dest)));
  assert.deepEqual(fs.readFileSync(source), bytes);
  const expected = readNbt(bytes);
  expected.Regions.a.BlockStatePalette[1].Name = 'minecraft:spruce_planks';
  expected.Regions.b.BlockStatePalette[2].Name = 'minecraft:spruce_planks';
  assert.deepEqual(zlib.gunzipSync(fs.readFileSync(dest)), zlib.gunzipSync(nbt(expected)));
  const { files } = await (await api('state')).json();
  assert.ok(files.some((f) => f.id === copy.id && f.modified === copy.modified));
  const reopen = () => api(`view?id=${copy.id}&revision=${copy.revision}`);
  const view = await (await reopen()).json();
  assert.equal(view.revision, copy.revision);
  assert.equal((await api(view.sections.slice(4))).status, 200);
  fs.utimesSync(dest, 2, 2);
  const fresh = await (await reopen()).json();
  fs.copyFileSync(source, dest);
  fs.utimesSync(dest, 2, 2);
  assert.equal((await api(fresh.sections.slice(4))).status, 409);
  assert.equal((await reopen()).status, 409);
});

test('Studio checks the disk again after preparing a copy, even when the timestamp is restored', async (context) => {
  const { dest, save, api, source } = await studioFixture(context);
  const { result: copy } = await save(dest);
  fs.utimesSync(dest, 2, 2);
  const view = await (await api(`view?id=${copy.id}&revision=${copy.revision}`)).json();
  assert.equal((await api(view.sections.slice(4))).status, 200);
  const check = () => api(`file/check?id=${copy.id}&revision=${copy.revision}&modified=${view.modified}`);
  assert.equal((await check()).status, 200);
  fs.copyFileSync(source, dest);
  fs.utimesSync(dest, 2, 2);
  assert.equal((await check()).status, 409);
});

test('a partial write leaves the existing copy intact and no temporary files', async (context) => {
  const { dest, dir, save } = await fixture(context);
  fs.writeFileSync(dest, 'keep');
  const write = fs.writeFileSync;
  const partial = context.mock.method(fs, 'writeFileSync', (file, data, options) => {
    write(file, data.subarray(0, 10), options);
    throw new Error('Disk full');
  });
  assert.equal((await save(dest)).status, 500);
  assert.equal(partial.mock.callCount(), 1);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['copy.litematic', 'original.litematic']);
});

test('a failed rename leaves the previous copy in place', async (context) => {
  const { dest, dir, save } = await fixture(context);
  fs.writeFileSync(dest, 'keep');
  const rename = context.mock.method(fs, 'renameSync', () => {
    throw new Error('File busy');
  });
  assert.equal((await save(dest)).status, 500);
  assert.equal(rename.mock.callCount(), 1);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['copy.litematic', 'original.litematic']);
});

test('a file that appears while the copy is written is not replaced', async (context) => {
  const { dest, dir, save } = await fixture(context);
  const write = fs.writeFileSync;
  context.mock.method(fs, 'writeFileSync', (...args) => {
    write(...args);
    write(dest, 'keep', { flag: 'wx' });
  });
  assert.equal((await save(dest)).status, 500);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['copy.litematic', 'original.litematic']);
});

test('local file and Farm Test windows persist bounds separately and ignore off-screen bounds', async (context) => {
  const { root, source, farm } = await fixture(context);
  const displays = [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }];
  context.mock.method(screen, 'getAllDisplays', () => displays);

  await farm.openFiles([source]);
  const fileWin = BrowserWindow.getAllWindows().at(-1);
  assert.equal(fileWin.opts.width, 1280);
  assert.equal(fileWin.opts.height, 820);
  fileWin.getNormalBounds = () => ({ x: 120, y: 80, width: 1100, height: 760 });
  fileWin.isMaximized = () => true;
  fileWin.close();

  const savedFile = JSON.parse(fs.readFileSync(path.join(root, 'file-window.json'), 'utf8'));
  assert.deepEqual(savedFile, { x: 120, y: 80, width: 1100, height: 760, maximized: true });
  assert.equal(fs.existsSync(path.join(root, 'farm-window.json')), false);

  let maximized = 0;
  const origMaximize = BrowserWindow.prototype.maximize;
  context.mock.method(BrowserWindow.prototype, 'maximize', function () {
    maximized++;
    return origMaximize.call(this);
  });
  await farm.openFiles([source]);
  const reopened = BrowserWindow.getAllWindows().at(-1);
  assert.equal(reopened.opts.x, 120);
  assert.equal(reopened.opts.y, 80);
  assert.equal(reopened.opts.width, 1100);
  assert.equal(reopened.opts.height, 760);
  assert.equal(maximized, 1);
  reopened.close();

  // Off-screen saved bounds for Farm Test fall back to default 1280x820
  fs.writeFileSync(
    path.join(root, 'farm-window.json'),
    JSON.stringify({ x: 3000, y: 50, width: 1000, height: 700, maximized: false }),
  );
  await farm.openFarm();
  const farmWin = BrowserWindow.getAllWindows().at(-1);
  assert.equal(farmWin.opts.x, undefined);
  assert.equal(farmWin.opts.width, 1280);
  assert.equal(farmWin.opts.height, 820);
  farmWin.getNormalBounds = () => ({ x: 200, y: 90, width: 1020, height: 710 });
  farmWin.close();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'farm-window.json'), 'utf8')), {
    x: 200,
    y: 90,
    width: 1020,
    height: 710,
    maximized: false,
  });
});

test('pickSchematic enables multiSelections and records all selected files', async (context) => {
  const { root, source, dir, farm } = await fixture(context);
  const second = path.join(dir, 'second.litematic');
  fs.writeFileSync(second, cottage);
  let seenProps;
  context.mock.method(dialog, 'showOpenDialog', async (_win, options) => {
    seenProps = options.properties;
    return { canceled: false, filePaths: [source, second] };
  });
  await farm.pickSchematic();
  const win = BrowserWindow.getAllWindows().at(-1);
  win.close();
  assert.deepEqual(seenProps, ['openFile', 'multiSelections']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'schematics.json'), 'utf8')), [source, second]);
});

test('local windows sync prefs, theme, language and focus while rejecting unrelated senders', async (context) => {
  const { root, source, farm } = await fixture(context);
  const prevTheme = nativeTheme.themeSource;
  const { use, lang } = await import('./i18n.js');
  const prevLang = lang;
  context.after(async () => {
    nativeTheme.themeSource = prevTheme;
    await use(prevLang);
  });

  const waiting = new BrowserWindow({ title: 'Litescape' });
  await waiting.loadFile('waiting.html');
  let reloaded = 0;
  waiting.webContents.reload = () => reloaded++;
  const other = new BrowserWindow({ title: 'Settings' });

  await farm.openFiles([source]);
  const fileWin = BrowserWindow.getAllWindows().at(-1);
  await farm.openFarm();
  const farmWin = BrowserWindow.getAllWindows().at(-1);

  const fromFile = { sender: fileWin.webContents, senderFrame: { url: 'litescape-app://viewer/index.html' } };
  const fromFarm = { sender: farmWin.webContents, senderFrame: { url: 'litescape-app://viewer/farm.html' } };
  const fromCrash = { sender: fileWin.webContents, senderFrame: { url: 'data:text/html,crash' } };
  const fromOther = { sender: other.webContents, senderFrame: { url: 'litescape-app://viewer/index.html' } };

  const positions = [];
  fileWin.setWindowButtonPosition = (position) => positions.push(position);
  fileWin.webContents.getZoomFactor = () => 1.25;
  for (const sender of [fromFarm, fromOther, fromCrash]) stub.listeners['studio-titlebar'](sender, true);
  stub.listeners['studio-titlebar'](fromFile, 'true');
  assert.deepEqual(positions, []);
  stub.listeners['studio-titlebar'](fromFile, true);
  stub.listeners['studio-titlebar'](fromFile, false);
  assert.deepEqual(
    positions,
    process.platform === 'darwin'
      ? [
          { x: 16, y: 26 },
          { x: 18, y: 20 },
        ]
      : [],
  );

  const badPrefs = { ...fromOther, returnValue: undefined };
  stub.listeners['farm-prefs'](badPrefs);
  assert.equal(badPrefs.returnValue, null);
  const goodPrefs = { ...fromFile, returnValue: undefined };
  stub.listeners['farm-prefs'](goodPrefs);
  assert.deepEqual(goodPrefs.returnValue, { theme: '', lang: 'en' });

  stub.listeners['farm-theme'](fromOther, 'dark');
  stub.listeners['farm-theme'](fromCrash, 'dark');
  stub.listeners['farm-theme'](fromFile, 'invalid');
  assert.equal(nativeTheme.themeSource, prevTheme);
  stub.listeners['farm-theme'](fromFile, 'dark');
  assert.equal(nativeTheme.themeSource, 'dark');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'theme.json'), 'utf8')), 'dark');
  const darkPrefs = { ...fromFarm, returnValue: undefined };
  stub.listeners['farm-prefs'](darkPrefs);
  assert.deepEqual(darkPrefs.returnValue, { theme: 'dark', lang: 'en' });
  stub.listeners['farm-theme'](fromFarm, '');
  assert.equal(nativeTheme.themeSource, 'system');

  await stub.listeners['farm-lang'](fromOther, 'de');
  await stub.listeners['farm-lang'](fromCrash, 'de');
  assert.equal(reloaded, 0);
  await stub.listeners['farm-lang'](fromFile, 'not-a-lang');
  assert.equal(reloaded, 0);
  await stub.listeners['farm-lang'](fromFile, 'de');
  assert.equal(reloaded, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'lang.json'), 'utf8')), 'de');
  assert.equal(farmWin.getTitle(), 'Farmtest');

  // Overlapping switches serialize so reverting before an earlier import resolves keeps the latest language.
  const firstSwitch = stub.listeners['farm-lang'](fromFile, 'fr');
  const secondSwitch = stub.listeners['farm-lang'](fromFile, 'en');
  await Promise.all([firstSwitch, secondSwitch]);
  const finalPrefs = { ...fromFile, returnValue: undefined };
  stub.listeners['farm-prefs'](finalPrefs);
  assert.equal(finalPrefs.returnValue.lang, 'en');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'lang.json'), 'utf8')), 'en');
  assert.equal(farmWin.getTitle(), 'Farm Test');

  stub.focused = null;
  let restored = 0;
  farmWin.isMinimized = () => true;
  farmWin.restore = () => restored++;
  stub.listeners['farm-focus'](fromOther);
  assert.equal(stub.focused, null);
  stub.listeners['farm-focus'](fromFarm);
  assert.equal(stub.focused, farmWin);
  assert.equal(restored, 1);

  fileWin.close();
  farmWin.close();
  other.close();
  waiting.close();
});

test('home-schematics and open-schematic-id serve recent and local lists only to waiting.html', async (context) => {
  const { root, source, dir } = await fixture(context);
  const second = path.join(dir, 'extra.litematic');
  fs.writeFileSync(second, cottage);
  fs.utimesSync(second, 5, 5);
  const worldEditDir = path.join(root, 'config', 'worldedit', 'schematics');
  fs.mkdirSync(worldEditDir, { recursive: true });
  const weFile = path.join(worldEditDir, 'bridge.litematic');
  fs.writeFileSync(weFile, cottage);
  fs.utimesSync(weFile, 3, 3);
  const outsideDir = path.join(root, 'Downloads');
  fs.mkdirSync(outsideDir);
  const recentFile = path.join(outsideDir, 'recent-build.litematic');
  fs.writeFileSync(recentFile, cottage);
  fs.writeFileSync(path.join(root, 'schematics.json'), JSON.stringify([recentFile, source]));

  const homeEvent = { senderFrame: { url: 'file:///app/waiting.html' } };
  const settingsEvent = { senderFrame: { url: 'file:///app/settings.html' } };
  const spoofEvent = { senderFrame: { url: 'file:///app/settings.html?x=/waiting.html' } };
  const webEvent = { senderFrame: { url: 'http://127.0.0.1:8723/' } };
  assert.throws(() => stub.handlers['home-schematics'](webEvent), /Not allowed/);
  assert.throws(() => stub.handlers['home-schematics'](settingsEvent), /Not allowed/);
  assert.throws(() => stub.handlers['home-schematics'](spoofEvent), /Not allowed/);
  await assert.rejects(() => stub.handlers['open-schematic-id'](webEvent, 'abc'), /Not allowed/);
  await assert.rejects(() => stub.handlers['open-schematic-id'](settingsEvent, 'abc'), /Not allowed/);
  await assert.rejects(() => stub.handlers['open-schematic-id'](spoofEvent, 'abc'), /Not allowed/);

  const listed = stub.handlers['home-schematics'](homeEvent);
  assert.deepEqual(
    listed.recent.map((f) => [f.name, f.folder]),
    [
      ['recent-build', 'Downloads'],
      ['original', path.basename(root)],
    ],
  );
  assert.deepEqual(
    listed.local.map((f) => [f.name, f.folder]),
    [
      ['extra', path.basename(root)],
      ['bridge', `${path.basename(root)} · WorldEdit`],
    ],
  );
  assert.equal('path' in listed.recent[0], false);

  assert.deepEqual(await stub.handlers['open-schematic-id'](homeEvent, ''), { ok: false, missing: true });
  assert.deepEqual(await stub.handlers['open-schematic-id'](homeEvent, 'does-not-exist'), { ok: false, missing: true });

  // Deleting a file within the 3s cache window immediately reports missing instead of reading stale cache.
  fs.rmSync(weFile);
  assert.deepEqual(await stub.handlers['open-schematic-id'](homeEvent, listed.local[1].id), {
    ok: false,
    missing: true,
  });

  const opened = await stub.handlers['open-schematic-id'](homeEvent, listed.local[0].id);
  assert.equal(opened.ok, true);
  assert.equal(opened.id, listed.local[0].id);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'schematics.json'), 'utf8'))[0], second);
  BrowserWindow.getAllWindows().at(-1).close();
});

test('local names follow changes to the selected version and pack without disclosing either path or key', async (t) => {
  const { api, root } = await fixture(t);
  const dir = path.join(root, '.litescape', 'blocks', '26.3');
  const revision = async () => {
    const state = await (await api('state')).json();
    assert.ok(!JSON.stringify(state).includes('private-pack'));
    return state.nameRevision;
  };
  const initial = await revision();
  assert.match(initial, /^[0-9a-f]{64}$/);
  assert.equal(await revision(), initial);
  fs.writeFileSync(path.join(dir, 'key.txt'), 'private-pack');
  const pack = await revision();
  assert.notEqual(pack, initial);
  const other = path.join(root, '.litescape', 'blocks', '26.2');
  fs.renameSync(dir, other);
  const moved = await revision();
  assert.ok(moved && moved !== pack);
  fs.unlinkSync(path.join(other, 'key.txt'));
  assert.equal(await revision(), undefined);
});

test('late entity models change readiness independently of the block catalog and file identity', async (t) => {
  const { api, root, source, dir, id } = await fixture(t);
  const table = path.join(root, '.litescape', 'blocks', '26.3');
  const boat = 'minecraft:oak_boat';
  const region = {
    Position: { x: 0, y: 0, z: 0 },
    Size: { x: 1, y: 1, z: 1 },
    BlockStatePalette: [{ Name: 'minecraft:air' }],
    BlockStates: pack([0], 2),
  };
  const schematic = (id) => nbt({ Regions: { a: { ...region, Entities: [{ id, Pos: [0, 0, 0] }] } } });
  fs.writeFileSync(source, schematic(boat));
  fs.utimesSync(source, 1, 1);
  fs.writeFileSync(path.join(dir, 'other.litematic'), schematic('minecraft:minecart'));
  const now = Date.now() + 4000;
  t.mock.method(Date, 'now', () => now); // expire the file list before checking the table
  const state = async () => (await api('state')).json();
  const view = async (file) => (await api(`view?id=${file}`)).json();
  const before = await state();
  const original = await view(id);
  assert.equal(before.entityModelsReady, false);
  assert.equal(original.entityModelsReady, false);
  assert.equal(original.entities[0].look, undefined);

  const publish = (key) => fs.writeFileSync(path.join(table, 'entities-key.txt'), key);
  fs.writeFileSync(path.join(table, 'entities.json.gz'), 'not gzip');
  publish('test');
  assert.deepEqual(await state(), before);

  const models = { [boat]: [['test:boat', 2, -1, 0, 0]] };
  fs.writeFileSync(path.join(table, 'entities.json.gz'), zlib.gzipSync(JSON.stringify({ entities: models })));
  publish('other');
  assert.deepEqual(await state(), before);
  assert.deepEqual(await view(id), original);
  publish('test');
  const ready = await state();
  assert.deepEqual(ready, { ...before, entityModelsReady: true });
  assert.deepEqual(await state(), ready);
  const shown = await view(id);
  assert.equal(shown.entityModelsReady, true);
  assert.equal(shown.revision, original.revision);
  assert.equal(shown.entities[0].look, `entity ${boat}`);
  assert.deepEqual(shown.looks[shown.entities[0].look], models[boat]);
  const other = await view(ready.files.find((f) => f.id !== id).id);
  assert.equal(other.entityModelsReady, true);
  assert.equal(other.entities[0].id, 'minecraft:minecart');
  assert.equal(other.entities[0].look, undefined);
  assert.deepEqual(other.looks, {});
  fs.writeFileSync(path.join(table, 'key.txt'), 'next');
  const next = await state();
  assert.equal(next.entityModelsReady, false);
  assert.notEqual(next.nameRevision, ready.nameRevision);
  assert.deepEqual(await view(id), original);
});

test('Desktop never retrieves languages on open, GET, a stale version, or an invalid locale', async (context) => {
  const network = context.mock.method(globalThis, 'fetch', async () => new Response('corrupt'));
  const { api, root } = await fixture(context);
  const revision = async () => (await (await api('state')).json()).nameRevision;
  const before = await revision();
  const names = async () => await (await api('names?lang=zh_cn&search')).json();
  assert.ok((await names()).download);
  const route = 'names/download?lang=zh_cn&version=26.3';
  const post = { method: 'POST' };
  assert.equal((await api(route)).status, 400);
  assert.equal((await api(route.replace('26.3', '26.2'), post)).status, 400);
  assert.equal((await (await api(route.replace('zh_cn', 'constructor'), post)).json()).ok, false);
  assert.equal(network.mock.callCount(), 0);
  assert.equal((await (await api(route, post)).json()).ok, false);
  assert.equal(network.mock.callCount(), 1);
  assert.equal(await revision(), before);
  assert.ok((await names()).download);
  assert.equal(fs.existsSync(path.join(root, 'block-names')), false);
});

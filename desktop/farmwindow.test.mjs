import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { readSchematic, stateKey } from './litematic.js';
import { BrowserWindow, dialog, nativeTheme, screen, session, stub } from './stub-electron.mjs';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const { setupFarm } = await import('./farmwindow.js');
const cottage = fs.readFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url));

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
  const states = { 'minecraft:spruce_planks': {}, 'minecraft:chest': { be: 'minecraft:chest' } };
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

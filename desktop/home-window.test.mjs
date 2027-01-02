import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, dialog, session, stub, utilityProcess } from './stub-electron.mjs';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const windows = BrowserWindow.getAllWindows;
const local = () => windows().find((w) => w.webContents.getURL().includes('#/file/'));
const until = async (ok) => {
  for (let i = 0; i < 200 && !ok(); i++) await delay(5);
  assert.ok(ok(), 'timed out');
};

async function start(ctx, launch, bounds) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-open-'));
  stub.userData = dir;
  if (bounds) fs.writeFileSync(path.join(dir, 'window.json'), JSON.stringify(bounds));
  ctx.mock.method(os, 'homedir', () => dir);
  const files = ['One', 'Two'].map((name) => {
    const file = path.join(dir, `${name}.litematic`);
    fs.copyFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url), file);
    return file;
  });
  const ready = Promise.withResolvers();
  ctx.mock.method(app, 'whenReady', () => ready.promise);
  const picker = ctx.mock.method(dialog, 'showOpenDialog', async () => ({ canceled: false, filePaths: files }));
  const warnings = ctx.mock.method(dialog, 'showMessageBox');
  let live = false;
  const timers = [];
  const later = globalThis.setTimeout;
  ctx.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => {
    const timer = later(fn, ms === 2000 ? 10 : ms, ...args);
    timers.push(timer);
    return timer;
  });
  const every = globalThis.setInterval;
  ctx.mock.method(globalThis, 'setInterval', (...args) => {
    const timer = every(...args);
    timers.push(timer);
    return timer;
  });
  ctx.mock.method(globalThis, 'fetch', async () => ({ ok: live }));
  process.getSystemVersion = () => '1';
  const argv = process.argv;
  process.argv = launch === 'argv' ? [process.execPath, ...files] : [process.execPath];
  ctx.after(() => {
    process.argv = argv;
    for (const w of windows()) w.close();
    app.removeAllListeners();
    for (const timer of timers) clearTimeout(timer);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await import(`./main.js?${encodeURIComponent(ctx.name)}`);
  const finder = (file) => app.emit('open-file', { preventDefault() {} }, file);
  if (launch === 'finder') files.forEach(finder);
  if (launch === 'slow') finder(files[0]);
  if (launch === 'bad') finder(path.join(dir, 'missing.litematic'));
  ready.resolve();
  await until(() => windows().length);
  const [home] = windows();
  const frame = { sender: home.webContents, senderFrame: { url: home.webContents.getURL() } };
  const open = () => stub.handlers['open-schematic'](frame);
  const connect = () => {
    live = true;
    return until(() => home.webContents.getURL().startsWith('http:'));
  };
  return { home, files, dir, open, frame, finder, picker, warnings, connect };
}

for (const launch of ['argv', 'finder']) {
  test(`${launch} cold launch never shows Home until the file viewer closes`, async (ctx) => {
    const { home, files, dir } = await start(ctx, launch);
    assert.equal(home.opts.show, false);
    await until(local);
    assert.equal(home.isVisible(), false);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'schematics.json'))), files);
    assert.equal(windows().length, 2);
    local().close();
    assert.equal(home.isVisible(), true);
    assert.deepEqual(windows(), [home]);
  });
}

test('failed cold launch restores one Home', async (ctx) => {
  const { home, warnings } = await start(ctx, 'bad');
  await until(() => warnings.mock.callCount());
  assert.equal(home.isVisible(), true);
  assert.deepEqual(windows(), [home]);
});

test('Open, Recents, drops and OS handoffs share one viewer and restore Home once', async (ctx) => {
  const { home, files, open, frame, finder, dir, picker } = await start(ctx);
  let shows = 0;
  home.on('show', () => shows++);
  picker.mock.mockImplementationOnce(async () => ({ canceled: true }));
  await open();
  assert.equal(home.isVisible(), true);
  const id = await open();
  assert.equal(home.isVisible(), false);
  const file = local();
  file.webContents.executeJavaScript = async () => {};
  await open();
  assert.equal(local(), file);
  file.close();
  assert.equal(shows, 1);
  for (const act of [
    () => stub.handlers['open-schematic-id'](frame, id),
    () => stub.listeners['open-files'](frame, files),
    () => finder(files[0]),
    () => app.emit('second-instance', {}, [process.execPath, ...files], dir),
  ]) {
    await act();
    await until(() => local() && !home.isVisible());
    local().close();
    assert.equal(home.isVisible(), true);
  }
  assert.equal(shows, 5);
});

test('New Window reveals Home without duplicating it, and a deliberate close sticks', async (ctx) => {
  const { home, open } = await start(ctx);
  await open();
  stub.menu.template
    .flatMap((m) => m.submenu)
    .find((i) => i.label === 'New Window')
    .click();
  assert.equal(home.isVisible(), true);
  assert.equal(windows().length, 2);
  home.close();
  local().close();
  assert.equal(windows().length, 0);
});

test('a live connection reveals the game and a file open leaves it alone', async (ctx) => {
  const { home, open, connect } = await start(ctx);
  await open();
  assert.equal(home.isVisible(), false);
  await connect();
  assert.equal(home.isVisible(), true);
  local().close();
  await open();
  assert.equal(home.isVisible(), true);
});

test('quit does not reshow Home', async (ctx) => {
  const { home, open } = await start(ctx);
  await open();
  app.emit('before-quit', {});
  local().close();
  assert.equal(home.isVisible(), false);
});

test('a failed file window load returns cold and warm opens to a usable Home', async (ctx) => {
  ctx.mock.method(BrowserWindow.prototype, 'loadURL', async () => {
    throw new Error('Load failed');
  });
  const { home, open, warnings } = await start(ctx, 'argv');
  await until(() => warnings.mock.callCount());
  assert.equal(home.isVisible(), true);
  assert.equal(await open(), undefined);
  assert.equal(home.isVisible(), true);
  assert.deepEqual(windows(), [home]);
});

test('closing during load cannot hide Home later', async (ctx) => {
  const { home, open } = await start(ctx);
  const loading = Promise.withResolvers();
  ctx.mock.method(BrowserWindow.prototype, 'loadURL', () => loading.promise);
  const result = open();
  await until(() => windows().length === 2);
  assert.equal(home.isVisible(), true);
  windows().at(-1).close();
  loading.resolve();
  assert.equal(await result, undefined);
  assert.equal(home.isVisible(), true);
});

test('a minimized Home or an extra window is left as the user arranged it', async (ctx) => {
  const { home, open } = await start(ctx);
  home.isMinimized = () => true;
  await open();
  assert.equal(home.isVisible(), true);
  local().close();
  home.isMinimized = () => false;
  stub.menu.template
    .flatMap((m) => m.submenu)
    .find((i) => i.label === 'New Window')
    .click();
  await open();
  assert.equal(windows().filter((w) => w.isVisible()).length, 3);
});

test('an installation in progress keeps Home visible', async (ctx) => {
  const { home, open, frame } = await start(ctx);
  const loading = Promise.withResolvers();
  const load = BrowserWindow.prototype.loadURL;
  ctx.mock.method(BrowserWindow.prototype, 'loadURL', async function (url) {
    await load.call(this, url);
    await loading.promise;
  });
  const result = open();
  await until(local);
  loading.resolve();
  const install = assert.rejects(stub.handlers.install(frame, 'gone'), /instance changed/);
  await result;
  await install;
  assert.equal(home.isVisible(), true);
});

for (const quit of [true, false]) {
  test(`a previously maximized Home keeps its bounds on cold ${quit ? 'quit' : 'return'}`, async (ctx) => {
    const bounds = { x: 80, y: 36, width: 1100, height: 800, maximized: true };
    const maximize = ctx.mock.method(BrowserWindow.prototype, 'maximize');
    const { home, dir } = await start(ctx, 'argv', bounds);
    await until(local);
    assert.equal(maximize.mock.callCount(), 0);
    if (quit) app.emit('before-quit', {});
    local().close();
    assert.equal(maximize.mock.callCount(), quit ? 0 : 1);
    if (quit) {
      home.close();
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'window.json'))), bounds);
    }
  });
}

test('a slow failed startup read cannot uncover Home over a newer file', async (ctx) => {
  const reader = utilityProcess.fork();
  reader.postMessage = () => {};
  ctx.mock.method(utilityProcess, 'fork').mock.mockImplementationOnce(() => reader);
  const { home, files, finder, warnings } = await start(ctx, 'slow');
  finder(files[1]);
  await until(local);
  reader.emit('message', { error: 'Bad file' });
  await until(() => warnings.mock.callCount());
  assert.equal(home.isVisible(), false);
  local().close();
  assert.equal(home.isVisible(), true);
});

for (const result of ['failed', 'closed', 'loaded']) {
  test(`Recents waits for a concurrent file viewer navigation that ${result}`, async (ctx) => {
    const { home, open, frame, files, dir } = await start(ctx);
    const loading = Promise.withResolvers();
    ctx.mock.method(BrowserWindow.prototype, 'loadURL', () => loading.promise);
    const first = open();
    await until(() => windows().length === 2);
    const viewer = windows().at(-1);
    const sent = [];
    viewer.webContents.executeJavaScript = async (script) => sent.push(script);
    const { recent } = stub.handlers['home-schematics'](frame);
    const second = stub.handlers['open-schematic-id'](frame, recent[1].id);
    await until(() => JSON.parse(fs.readFileSync(path.join(dir, 'schematics.json')))[0] === files[1]);
    const premature = sent.length;
    if (result === 'closed') viewer.close();
    if (result === 'failed') loading.reject(new Error('Load failed'));
    else loading.resolve();
    const [id, response] = await Promise.all([first, second]);
    assert.equal(premature, 0);
    assert.equal(Boolean(id), result === 'loaded');
    assert.equal(response.ok, result === 'loaded');
    assert.equal(home.isVisible(), result !== 'loaded');
    if (result === 'loaded') {
      assert.deepEqual(sent, [`location.hash = "#/file/${recent[1].id}"`]);
      viewer.webContents.executeJavaScript = async () => {
        throw new Error('Navigation failed');
      };
      assert.equal((await stub.handlers['open-schematic-id'](frame, recent[0].id)).ok, false);
      viewer.close();
    }
    assert.deepEqual(windows(), [home]);
    assert.equal(home.isVisible(), true);
  });
}

test('a failed first handoff waits for another outstanding startup read', async (ctx) => {
  const readers = [utilityProcess.fork(), utilityProcess.fork()];
  for (const reader of readers) reader.postMessage = () => {};
  let n = 0;
  ctx.mock.method(utilityProcess, 'fork', () => readers[n++]);
  const { home, files, finder, warnings } = await start(ctx, 'slow');
  finder(files[1]);
  await until(() => n === 2);
  readers[0].emit('message', { error: 'First read failed' });
  await until(() => warnings.mock.callCount());
  assert.equal(home.isVisible(), false);
  readers[1].emit('message', { s: {} });
  await until(local);
  assert.equal(home.isVisible(), false);
  local().close();
  assert.equal(home.isVisible(), true);
});

for (const scenario of ['in order', 'older finishes last', 'newer fails', 'reselect current', 'viewer picker']) {
  test(`separate file opens follow the last successful choice: ${scenario}`, async (ctx) => {
    let api;
    const partition = session.fromPartition();
    ctx.mock.method(session, 'fromPartition', () => partition);
    ctx.mock.method(partition.protocol, 'handle', (_scheme, handler) => {
      api = handler;
    });
    const { files, dir, frame, warnings, open, picker } = await start(ctx);
    const [a, b] = files;
    const recent = () => stub.handlers['home-schematics'](frame).recent;
    const sent = [];
    const record = () => {
      local().webContents.executeJavaScript = async (script) => sent.push(script);
    };
    const inViewer = scenario === 'viewer picker';
    if (scenario === 'reselect current' || inViewer) {
      picker.mock.mockImplementation(async () => ({ canceled: false, filePaths: [b] }));
      await open();
      local().focus();
      record();
    }

    // Delay the independent file reads, leaving viewer navigation synchronous.
    const readers = [];
    const fork = utilityProcess.fork;
    ctx.mock.method(utilityProcess, 'fork', (...args) => {
      const reader = fork(...args);
      const send = reader.postMessage;
      reader.postMessage = (file) => readers.push(() => send(file));
      return reader;
    });
    const request = (file) => app.emit('second-instance', {}, [process.execPath, file], dir);
    request(a);
    const picked = inViewer ? api({ url: 'litescape-app://viewer/api/app/open', method: 'POST' }) : request(b);
    await until(() => readers.length === 2);
    const reverse = scenario !== 'in order';
    const failed = scenario === 'newer fails';
    if (failed) fs.writeFileSync(b, 'damaged');
    await readers[reverse ? 1 : 0]();
    await until(() => (failed ? warnings.mock.callCount() : local()));
    if (!failed) record();
    await readers[reverse ? 0 : 1]();
    await until(() => recent().length === (failed ? 1 : 2));
    const [selected] = recent();
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'schematics.json'))), failed ? [a] : [b, a]);
    assert.equal(selected.name, failed ? 'One' : 'Two');
    if (inViewer) assert.equal((await (await picked).json()).id, selected.id);
    if (failed || scenario === 'older finishes last' || inViewer) {
      assert.equal(new URL(local().webContents.getURL()).hash, `#/file/${selected.id}`);
      assert.deepEqual(sent, []);
    } else {
      assert.deepEqual(sent, [`location.hash = "#/file/${selected.id}"`]);
    }
    assert.equal(warnings.mock.callCount(), Number(failed));
  });
}

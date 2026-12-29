// Run with: node --test desktop/windows.test.mjs
// Runs the real main.js under Node with stub-electron.mjs in place of Electron, which needs a GUI session to start.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { app, BrowserWindow, dialog, nativeTheme, stub } from './stub-electron.mjs';
import { argOpenTarget, freeNumber, openTarget, resume, VIEWERS, windowTitle } from './windows.js';

test('window numbers fill the lowest gap', () => {
  assert.equal(freeNumber(new Set()), 1);
  assert.equal(freeNumber(new Set([1, 2, 4])), 3);
});

test('only windows from the second on carry a number', () => {
  assert.equal(windowTitle('Litescape', 1), 'Litescape');
  assert.equal(windowTitle('Main base · Litescape', 3), 'Main base · Litescape (3)');
});

test('a window goes back to its view only on the same address', () => {
  const at = 'http://127.0.0.1:8723/?server=x#/file/a';
  assert.equal(resume(at, 'http://127.0.0.1:8723/'), at);
  assert.equal(resume(at, 'http://127.0.0.1:8724/'), 'http://127.0.0.1:8724/');
  assert.equal(resume('file:///app/waiting.html', 'http://127.0.0.1:8723/'), 'http://127.0.0.1:8723/');
  assert.equal(resume(at, null), null);
});

test('openTarget accepts only litescape://open with a port in 8723-8732', () => {
  assert.equal(openTarget('litescape://open?port=8723'), 'http://127.0.0.1:8723/');
  assert.equal(openTarget('litescape://open?port=8732'), 'http://127.0.0.1:8732/');
  assert.equal(openTarget('litescape://open/?port=8724'), 'http://127.0.0.1:8724/');
  assert.equal(openTarget('LITESCAPE://open?port=8725&host=evil.test'), 'http://127.0.0.1:8725/');
  for (const bad of [
    null,
    '',
    'litescape://open',
    'litescape://open?port=',
    'litescape://open?port=8722',
    'litescape://open?port=8733',
    'litescape://open?port=8723abc',
    'litescape://open?port=0x2213',
    'litescape://open?port=+8723',
    'litescape://open?port=8723&port=8724',
    'litescape://other?port=8724',
    'litescape://open/extra?port=8724',
    'litescape://u:p@open?port=8724',
    'litescape://open:8724/?port=8724',
    'http://127.0.0.1:8724/',
    'https://open?port=8724',
  ]) {
    assert.equal(openTarget(bad), null, String(bad));
  }
  assert.equal(argOpenTarget([process.execPath, '--flag', 'litescape://open?port=8724']), 'http://127.0.0.1:8724/');
  assert.equal(argOpenTarget([process.execPath, 'litescape://open']), null);
});

const VIEWER = 'http://127.0.0.1:8723/';
const VIEWER2 = 'http://127.0.0.1:8724/';
let serving = false; // false, true (8723), 'stuck', or a Set of viewer URLs
let polls = 0;
globalThis.fetch = async (url) => {
  polls++;
  if (serving === 'stuck') throw new DOMException('timed out', 'TimeoutError');
  const ok =
    serving instanceof Set
      ? [...serving].some((base) => String(url).startsWith(base))
      : serving && String(url).startsWith(VIEWER);
  return { ok, json: async () => ({}) };
};
process.getSystemVersion = () => '1';
// tick() polls every 2 s; the test makes that 5 ms. No timer keeps the test process alive.
const { setTimeout: later, setInterval: every } = globalThis;
globalThis.setTimeout = (fn, ms, ...args) => later(fn, ms === 2000 ? 5 : ms, ...args).unref();
globalThis.setInterval = (fn, ms, ...args) => every(fn, ms, ...args).unref();
const until = async (ok) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => later(r, 5));
  assert.ok(ok(), 'timed out');
};

stub.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-windows-'));
after(() => fs.rmSync(stub.userData, { recursive: true, force: true }));
registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
await import('./main.js');

const viewers = () =>
  BrowserWindow.getAllWindows().filter(
    (w) => w.opts.title?.startsWith('Litescape') && !w.opts.webPreferences?.partition,
  );
const item = (label) => stub.menu.template.flatMap((m) => m.submenu).find((i) => i.label === label);
const fromPage = (w, url = w.webContents.getURL()) => ({ sender: w.webContents, senderFrame: { url } });

function checkChrome(win) {
  const mac = process.platform === 'darwin';
  assert.equal(win.opts.titleBarStyle, mac ? 'hiddenInset' : undefined);
  assert.deepEqual(win.opts.trafficLightPosition, mac ? { x: 18, y: 20 } : undefined);
  const sheets = [];
  win.webContents.executeJavaScript = async () => {};
  win.webContents.insertCSS = (css) => sheets.push(css);
  win.webContents.emit('dom-ready');
  win.webContents.emit('dom-ready');
  assert.equal(sheets.length, mac ? 2 : 0);
  for (const css of sheets) {
    assert.match(css, /-webkit-app-region: drag/);
    assert.match(css, /-webkit-app-region: no-drag/);
  }
}

test('the app opens one viewer window, on the waiting page until the game serves the viewer', async () => {
  await until(() => viewers().length === 1);
  const [main] = viewers();
  checkChrome(main);
  assert.equal(main.webContents.getURL(), 'file:///app/waiting.html');
  serving = true;
  await until(() => main.webContents.getURL() === VIEWER);
});

test('Settings keeps its title and shares the viewer window controls', () => {
  item('Settings…').click();
  const settings = BrowserWindow.getAllWindows().at(-1);
  assert.equal(settings.getTitle(), 'Settings');
  checkChrome(settings);
  settings.close();
});

test('a game too slow to answer keeps its viewer open', async () => {
  const [main] = viewers();
  serving = 'stuck';
  const from = polls;
  await until(() => polls > from + 3);
  assert.equal(main.webContents.getURL(), VIEWER);
  serving = true;
});

test('File > New Window opens the front viewer window on its view', async () => {
  const [main] = viewers();
  main.webContents.url = `${VIEWER}?server=a#/file/one`;
  main.focus();
  item('New Window').click();
  const [, second] = viewers();
  assert.equal(second.webContents.getURL(), `${VIEWER}?server=a#/file/one`);
  assert.equal(second.opts.x, main.getNormalBounds().x + 28); // just off the window it came from
  second.emit('page-title-updated', { preventDefault() {} }, 'Litescape');
  assert.equal(second.getTitle(), 'Litescape (2)');
  main.emit('page-title-updated', { preventDefault() {} }, 'Litescape');
  assert.equal(main.getTitle(), 'Litescape');
});

test('a new viewer gets one history step per shortcut on each page', () => {
  const { webContents } = viewers()[1];
  const mac = process.platform === 'darwin';
  for (let page = 0; page < 2; page++) {
    const steps = [];
    const window = new EventTarget();
    window.history = { go: (n) => steps.push(n) };
    webContents.executeJavaScript = async (script) => runInNewContext(script, { window });
    webContents.emit('dom-ready');
    const press = (side, modified) => {
      const event = new Event('keydown', { cancelable: true });
      Object.assign(
        event,
        mac ? { code: `Bracket${side}`, metaKey: modified } : { key: `Arrow${side}`, altKey: modified },
      );
      window.dispatchEvent(event);
      assert.equal(event.defaultPrevented, modified);
    };
    press('Left', false);
    press('Left', true);
    press('Right', true);
    assert.deepEqual(steps, [-1, 1]);
  }
});

test('Settings opens as a child of the focused viewer', () => {
  const [first, second] = viewers();
  for (const viewer of [second, first]) {
    viewer.focus();
    item('Settings…').click();
    const settings = BrowserWindow.getAllWindows().at(-1);
    const parent = settings.opts.parent;
    settings.close();
    assert.equal(parent, viewer);
  }
});

test('Windows and Linux list the viewer windows in the Window menu', { skip: process.platform === 'darwin' }, () => {
  const windowMenu = stub.menu.template.find((m) => m.role === 'windowMenu').submenu;
  assert.deepEqual(
    windowMenu.slice(-2).map((i) => i.label),
    ['Litescape', 'Litescape (2)'],
  );
});

test('the viewer opens a view in a new window at its own address, and nothing else can', async () => {
  const [main] = viewers();
  const open = stub.handlers['open-window'];
  assert.equal(await open(fromPage(main), '#/shared/two'), true);
  assert.equal(viewers()[2].webContents.getURL(), `${VIEWER}?server=a#/shared/two`);
  // A bundled page, a window that isn't a viewer, and a page on another address are refused.
  assert.equal(await open(fromPage(main, 'file:///app/waiting.html'), ''), false);
  const settings = new BrowserWindow({ title: 'Settings' });
  assert.equal(await open(fromPage(settings, VIEWER), ''), false);
  settings.close();
  assert.equal(await open(fromPage(main, 'https://example.com/'), ''), false);
  assert.equal(viewers().length, 3);
});

test('a ⌘/Ctrl-clicked view link opens a viewer window, any other link the browser', () => {
  const [main] = viewers();
  main.webContents.openHandler({ url: `${VIEWER}?server=a#/shared/three` });
  const added = viewers().at(-1);
  assert.equal(added.webContents.getURL(), `${VIEWER}?server=a#/shared/three`);
  main.webContents.openHandler({ url: 'https://example.com/' });
  assert.deepEqual(stub.opened, ['https://example.com/']);
  added.close();
});

test(`at ${VIEWERS} viewer windows New Window turns off and the viewer is told no`, async () => {
  const [main] = viewers();
  assert.equal(await stub.handlers['open-window'](fromPage(main), ''), true);
  assert.equal(viewers().length, VIEWERS);
  assert.equal(item('New Window').enabled, false);
  assert.equal(await stub.handlers['open-window'](fromPage(main), ''), false);
  viewers().at(-1).close();
  assert.equal(item('New Window').enabled, true);
});

test('every window shows the waiting page while the game is gone, and its own view when it comes back', async () => {
  const [, second, third] = viewers();
  serving = false;
  await until(() => viewers().every((w) => w.webContents.getURL() === 'file:///app/waiting.html'));
  serving = true;
  await until(() => second.webContents.getURL() === `${VIEWER}?server=a#/file/one`);
  assert.equal(third.webContents.getURL(), `${VIEWER}?server=a#/shared/two`);
});

test('only the bundled top-level Home document can request launcher icons', async () => {
  const icons = stub.handlers['home-launcher-icons'];
  const url = new URL('./waiting.html', import.meta.url).href;
  const frame = { url };
  const sender = { mainFrame: frame };
  assert.deepEqual(await icons({ sender, senderFrame: frame }, '/untrusted'), {});
  assert.throws(() => icons({ sender, senderFrame: { url } }), /Not allowed/);
  for (const other of [VIEWER, 'file:///tmp/waiting.html', new URL('./settings.html', url).href]) {
    const f = { url: other };
    assert.throws(() => icons({ sender: { mainFrame: f }, senderFrame: f }), /Not allowed/);
  }
});

test('a library search is local to the app session and stale installer actions are rejected', async (ctx) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-session-'));
  ctx.after(() => fs.rmSync(home, { recursive: true, force: true }));
  ctx.mock.method(os, 'homedir', () => home);
  const pack = path.join(home, 'Library1', 'Pack');
  fs.mkdirSync(pack, { recursive: true });
  const file = path.join(pack, 'instance.json');
  const save = (type) =>
    fs.writeFileSync(file, JSON.stringify({ id: '26.3', launcher: { name: 'Example', loaderVersion: { type } } }));
  save('Fabric');
  const page = fromPage(viewers()[0], 'file:///app/waiting.html');
  const handlers = stub.handlers;
  const picker = ctx.mock.method(dialog, 'showOpenDialog', async () => ({
    canceled: false,
    filePaths: [path.dirname(pack)],
  }));
  assert.throws(() => handlers['search-library'](fromPage(viewers()[0], VIEWER)), /Not allowed/);
  assert.equal(picker.mock.callCount(), 0);
  const saved = path.join(stub.userData, 'folders.json');
  fs.writeFileSync(saved, '{');
  await handlers.instances(page);
  assert.equal(fs.readFileSync(saved, 'utf8'), '{');
  fs.rmSync(saved);
  const folders = handlers.folders(page);
  const list = await handlers['search-library'](page);
  const row = list.instances.find((i) => i.name === 'Example');
  assert.equal(row.loader, 'Fabric');
  assert.equal(list.searched, true);
  assert.deepEqual(handlers.folders(page), folders);
  assert.ok((await handlers.instances(page)).instances.some((i) => i.key === row.key));
  save('Forge');
  await assert.rejects(handlers.install(page, row.key), /instance changed/);
  await assert.rejects(handlers.uninstall(page, pack), /instance changed/);
  assert.deepEqual(fs.readdirSync(pack), ['instance.json']);
});

test('Open a schematic on the waiting page only opens the viewer after a file is chosen', async (context) => {
  context.mock.method(os, 'homedir', () => stub.userData);
  const [main] = viewers();
  const open = stub.handlers['open-schematic'];
  const home = fromPage(main, 'file:///app/waiting.html');
  const recent = path.join(stub.userData, 'schematics.json');
  const file = path.join(stub.userData, 'cottage.litematic');
  fs.copyFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url), file);
  let canceled = true;
  const picker = context.mock.method(dialog, 'showOpenDialog', async () => ({ canceled, filePaths: [file] }));
  const count = BrowserWindow.getAllWindows().length;
  assert.throws(() => open(fromPage(main, VIEWER)), /Not allowed/);
  assert.equal(picker.mock.callCount(), 0);
  await open(home);
  assert.equal(BrowserWindow.getAllWindows().length, count);
  assert.equal(fs.existsSync(recent), false);
  // A malformed CurseForge profile breaks instance discovery, but the selected file is independent of it.
  const folders = path.join(stub.userData, 'folders.json');
  fs.writeFileSync(path.join(stub.userData, 'minecraftinstance.json'), '{"baseModLoader":{"name":42}}');
  fs.writeFileSync(folders, JSON.stringify([stub.userData]));
  canceled = false;
  await open(home);
  fs.rmSync(folders);
  const viewer = BrowserWindow.getAllWindows().at(-1);
  assert.match(viewer.webContents.getURL(), /^litescape-app:\/\/viewer\/index\.html#\/file\/.+/);
  assert.deepEqual(JSON.parse(fs.readFileSync(recent, 'utf8')), [file]);
  assert.equal(viewer.getTitle(), 'Litescape');

  await stub.handlers['open-farm'](home);
  const farm = BrowserWindow.getAllWindows().at(-1);
  for (const win of [viewer, farm]) {
    checkChrome(win);
    assert.deepEqual(win.opts.webPreferences, { partition: 'persist:farm-test' });
  }
  assert.equal(farm.getTitle(), 'Farm Test');
  assert.equal(farm.webContents.getURL(), 'litescape-app://viewer/farm.html');
  farm.focus();
  canceled = true;
  await open(home);
  assert.equal(stub.focused, farm);
  canceled = false;
  const hash = viewer.webContents.getURL().split('#')[1];
  const scripts = [];
  viewer.webContents.executeJavaScript = async (script) => scripts.push(script);
  await open(home);
  assert.equal(stub.focused, viewer);
  assert.deepEqual(scripts, [`location.hash = "#${hash}"`]);
  item('Farm Test…').click();
  assert.equal(stub.focused, farm);
  const command = item('Open a schematic…');
  assert.equal(command.accelerator, 'CmdOrCtrl+O');
  await command.click();
  assert.equal(stub.focused, viewer);
  const farmScripts = [];
  farm.webContents.executeJavaScript = async (script) => farmScripts.push(script);
  stub.listeners['open-files'](fromPage(farm), [file]);
  await until(() => stub.focused === farm);
  assert.deepEqual(farmScripts, [`location.hash = "#${hash}"`]);
  for (const target of [viewer, main]) {
    farm.focus();
    stub.listeners['open-files'](fromPage(target), [file]);
    await until(() => stub.focused === viewer);
  }
  assert.equal(BrowserWindow.getAllWindows().length, count + 2);
  viewer.close();
  farm.close();
});

test('Test Server… brings back its minimized window', () => {
  item('Test Server…').click();
  const server = BrowserWindow.getAllWindows().find((w) => w.opts.title === 'Test Server');
  checkChrome(server);
  let restored = 0;
  server.isMinimized = () => true;
  server.restore = () => restored++;
  item('Test Server…').click();
  assert.equal(restored, 1);
  assert.equal(BrowserWindow.getAllWindows().filter((w) => w.opts.title === 'Test Server').length, 1);
  server.close();
});

test('any viewer window sets the theme, other windows do not', () => {
  const [, second] = viewers();
  const settings = new BrowserWindow({ title: 'Settings' });
  stub.listeners.theme({ sender: settings.webContents }, 'dark');
  assert.equal(nativeTheme.themeSource, 'system');
  stub.listeners.theme({ sender: second.webContents }, 'light');
  assert.equal(nativeTheme.themeSource, 'light');
  settings.close();
});

test('only the main window saves its bounds; when it closes, the oldest other window takes over', () => {
  const file = path.join(stub.userData, 'window.json');
  const [main, second, third] = viewers();
  second.emit('close', {});
  assert.equal(fs.existsSync(file), false);
  main.close();
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).x, main.getNormalBounds().x);
  fs.rmSync(file);
  third.emit('close', {});
  assert.equal(fs.existsSync(file), false);
  second.close();
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).x, second.getNormalBounds().x);
  // A second launch brings the main window forward: now the third.
  stub.focused = null;
  app.emit('second-instance', {}, [process.execPath], os.tmpdir()); // Electron always passes argv and cwd
  assert.equal(stub.focused, third);
});

test('a second launch with every viewer window closed opens one', () => {
  viewers()[0].close();
  assert.equal(viewers().length, 0);
  app.emit('second-instance', {}, [process.execPath], os.tmpdir()); // Electron always passes argv and cwd
  assert.equal(viewers().length, 1);
});

test('open-url and second-instance route to the exact client port and fall back cleanly', async () => {
  const [main] = viewers();
  serving = new Set([VIEWER, VIEWER2]);
  stub.focused = null;
  stub.appFocus.length = 0;
  app.emit('open-url', { preventDefault() {} }, 'litescape://open?port=8724');
  await until(() => main.webContents.getURL() === VIEWER2);
  assert.equal(stub.focused, main);
  if (process.platform === 'darwin') assert.deepEqual(stub.appFocus, [{ steal: true }]);
  const before = polls;
  await until(() => polls > before + 3);
  assert.equal(main.webContents.getURL(), VIEWER2);

  // Invalid, dead, or omitted ports focus the window without dropping the active client.
  stub.focused = null;
  app.emit('open-url', { preventDefault() {} }, 'litescape://open?port=9999');
  app.emit('open-url', { preventDefault() {} }, 'litescape://open?port=8729');
  app.emit('open-url', { preventDefault() {} }, 'litescape://open');
  const afterBad = polls;
  await until(() => polls > afterBad + 2);
  assert.equal(main.webContents.getURL(), VIEWER2);
  assert.equal(stub.focused, main);

  // A second-instance launch with Client 1's port switches back to 8723.
  stub.focused = null;
  stub.appFocus.length = 0;
  app.emit('second-instance', {}, [process.execPath, 'litescape://open?port=8723'], os.tmpdir());
  await until(() => main.webContents.getURL() === VIEWER);
  assert.equal(stub.focused, main);
  if (process.platform === 'darwin') assert.deepEqual(stub.appFocus, [{ steal: true }]);
  serving = true;
});

test('a cold start with litescape://open?port=8724 connects to 8724 even when 8723 is running', () => {
  const script = `
    import fs from 'node:fs';
    import { registerHooks } from 'node:module';
    import os from 'node:os';
    import path from 'node:path';
    import { BrowserWindow, stub } from './stub-electron.mjs';
    globalThis.fetch = async (url) => ({ ok: /^http:\\/\\/127\\.0\\.0\\.1:872[34]\\//.test(String(url)), json: async () => ({}) });
    process.getSystemVersion = () => '1';
    const later = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...a) => later(fn, ms === 2000 ? 5 : ms, ...a).unref();
    stub.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-cold-'));
    registerHooks({ resolve: (s, c, n) => s === 'electron' ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true } : n(s, c) });
    await import('./main.js');
    for (let i = 0; i < 100; i++) {
      const w = BrowserWindow.getAllWindows().find((x) => x.opts.title === 'Litescape');
      if (w?.webContents.getURL() === 'http://127.0.0.1:8724/') {
        fs.rmSync(stub.userData, { recursive: true, force: true });
        process.stdout.write(w.webContents.getURL());
        process.exit(0);
      }
      await new Promise((r) => later(r, 5));
    }
    fs.rmSync(stub.userData, { recursive: true, force: true });
    process.exit(1);
  `;
  const out = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', script, '--', 'litescape://open?port=8724'],
    {
      cwd: import.meta.dirname,
      encoding: 'utf8',
    },
  );
  assert.equal(out, VIEWER2);
});

test('a window closing while the app quits does not take over and save its bounds', () => {
  const file = path.join(stub.userData, 'window.json');
  const [main] = viewers();
  item('New Window').click();
  const [, other] = viewers();
  app.emit('before-quit', { preventDefault() {} });
  main.close();
  fs.rmSync(file);
  other.close();
  assert.equal(fs.existsSync(file), false);
});

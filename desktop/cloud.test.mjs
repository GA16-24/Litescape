import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { zip } from '../web-dev/zip.mjs';
import { cloudLaunch, cloudTarget, original } from './cloud.js';
import { app, BrowserWindow, dialog, session, stub } from './stub-electron.mjs';
import { VIEWERS } from './windows.js';

const id = 'abcdefghijklmnop';
const key = 'abcdefghijklmnopqrstuvwxyz234567';
const uri = `litescape://open/${id}/${key}`;
const target = { id, key };
const closed = new AbortController().signal;

test('only one literal Cloud pair, separate from game ports and file paths', () => {
  assert.deepEqual(cloudTarget(uri), target);
  assert.deepEqual(cloudLaunch(['app', '--flag', uri]), target);
  for (const extra of [uri, 'a.schem', 'litescape://open?port=8724'])
    assert.equal(cloudLaunch(['app', extra, uri]), null);
  for (const raw of [
    null,
    [uri],
    'litescape://open?port=8724',
    uri.toUpperCase(),
    uri.slice(0, -1),
    `${uri}a`,
    uri.replace(id, `${id}2`),
    `litescape://open/%61${id.slice(1)}/${key}`,
    `litescape://open/${id}/%61${key.slice(1)}`,
    uri.replace(id, `a/../${id}`),
    uri.replace(key, `0${key.slice(1)}`),
    uri.replace('open', 'user@open'),
    uri.replace('open', 'open:443'),
    uri.replace('open', 'open.test'),
    `${uri}/`,
    `${uri}?port=8724`,
    `${uri}#`,
    `${uri}\n`,
    ` ${uri}`,
    'file:///a.schem',
    `https://cloud.test/${id}`,
  ])
    assert.equal(cloudTarget(raw), null, String(raw));
});

// Enable only a copy of the module with intercepted fetch. The endpoint stays pinned.
const source = fs.readFileSync(new URL('./cloud.js', import.meta.url), 'utf8');
const fixture = new URL(
  `data:text/javascript,${encodeURIComponent(source.replace('enabled = false', 'enabled = true'))}`,
).href;
const origin = 'https://cloud.litescapemc.com';
const trusted = await import(fixture);
test('the disabled release opens no window and makes no request', async (t) => {
  const hooks = registerHooks({
    resolve(spec, ctx, next) {
      if (spec === 'electron') return { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true };
      return next(spec, ctx);
    },
  });
  t.after(() => hooks.deregister());
  const { openCloud } = await import('./cloudwindow.js?disabled');
  const notice = t.mock.method(dialog, 'showMessageBox');
  const partition = t.mock.method(session, 'fromPartition');
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('unexpected network request');
  });
  assert.equal(original, null);
  openCloud({}, target);
  assert.equal(notice.mock.callCount(), 1);
  assert.equal(partition.mock.callCount(), 0);
  assert.equal(BrowserWindow.getAllWindows().length, 0);
  assert.equal(fetch.mock.callCount(), 0);
});

const bytes = new Uint8Array([31, 139, 8]);
const file = (ext = 'schem', extra = {}) =>
  new Response(bytes, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${id}.${ext}"`,
      'Content-Length': '3',
      ...extra,
    },
  });
const version = () => new Response(null, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

test('one fresh GET and a final HEAD for this pair, in order, before returning the exact bytes', async (t) => {
  for (const ext of ['schem', 'litematic', 'nbt']) {
    const fetch = t.mock.method(globalThis, 'fetch', (_url, options) => (options.method ? version() : file(ext)));
    assert.deepEqual(await trusted.original(target, closed), bytes);
    const calls = fetch.mock.calls.map((c) => c.arguments);
    assert.deepEqual(
      calls.map(([url, o]) => [url, o.method ?? 'GET']),
      [
        [`${origin}/${id}/file/${key}`, 'GET'],
        [`${origin}/${id}/v/${key}`, 'HEAD'],
      ],
    );
    for (const [, options] of calls) {
      assert.equal(options.cache, 'no-store');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
    }
    fetch.mock.restore();
  }
});

test('bad responses never reach the viewer or fall back to another version', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  const refused = [
    ...[302, 404, 410, 429, 503].map((status) => () => new Response(null, { status })),
    () => {
      throw new Error('offline');
    },
  ];
  for (const fail of [
    ...refused,
    version,
    () => file('zip'),
    () => file('nbt', { 'Content-Disposition': 'attachment; filename="other.nbt"' }),
    ...['0', '2', '4', '+3', '5242881'].map((length) => () => file('schem', { 'Content-Length': length })),
  ]) {
    fetch.mock.mockImplementation(fail);
    assert.equal(await trusted.original(target, closed), null);
    assert.equal(fetch.mock.callCount(), 1);
    fetch.mock.resetCalls();
  }
  for (const deny of [
    ...refused,
    () => new Response(null, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
    () => file(),
  ]) {
    fetch.mock.mockImplementation((_url, options) => (options.method ? deny() : file()));
    assert.equal(await trusted.original(target, closed), null);
    assert.equal(fetch.mock.callCount(), 2);
    fetch.mock.resetCalls();
  }
});

async function receiver(t) {
  const hooks = registerHooks({
    resolve(spec, ctx, next) {
      if (spec === 'electron') return { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true };
      if (spec === './cloud.js') return { url: fixture, shortCircuit: true };
      return next(spec, ctx);
    },
  });
  t.after(() => hooks.deregister());
  const { openCloud } = await import('./cloudwindow.js');
  const notice = t.mock.method(dialog, 'showMessageBox');
  const sessions = new Set();
  t.mock.method(session, 'fromPartition', (name, options) => {
    assert.ok(!name.startsWith('persist:') && !sessions.has(name));
    sessions.add(name);
    assert.equal(options.cache, false);
    return {
      setPermissionRequestHandler() {},
      protocol: {
        handle(_scheme, fn) {
          this.request = fn;
        },
        unhandle() {
          this.request = null;
        },
      },
    };
  });
  t.after(() => {
    for (const w of BrowserWindow.getAllWindows()) w.close();
  });
  return { openCloud, notice };
}

const request = (w, path = 'original') =>
  w.opts.webPreferences.session.protocol.request(new Request(`litescape-app://cloud/${path}`));

test('initial refusal closes only the empty window, failed reloads keep the first session without returning bytes', async (t) => {
  const { openCloud, notice } = await receiver(t);
  const fetch = t.mock.method(globalThis, 'fetch', (_url, options) => (options.method ? version() : file()));
  const first = openCloud({}, target);
  const other = openCloud({}, target);
  assert.equal((await request(first, 'api/state')).status, 404);
  assert.deepEqual(new Uint8Array(await (await request(first)).arrayBuffer()), bytes);
  fetch.mock.mockImplementation((_url, options) => (options.method ? new Response(null, { status: 404 }) : file()));
  assert.equal((await request(other)).status, 404);
  assert.ok(other.isDestroyed());
  assert.equal(notice.mock.callCount(), 1);
  for (const fail of [
    (_url, options) => (options.method ? new Response(null, { status: 404 }) : file()),
    () => new Response(null, { status: 410 }),
    () => {
      throw new Error('offline');
    },
  ]) {
    fetch.mock.mockImplementation(fail);
    const denied = await request(first);
    assert.equal(denied.status, 404);
    assert.equal(denied.body, null);
    assert.equal(denied.headers.get('Cache-Control'), 'no-store');
    assert.equal(notice.mock.callCount(), 1);
    assert.ok(!first.isDestroyed());
  }
  first.close();
  assert.equal(first.opts.webPreferences.session.protocol.request, null);
});

test('refusing the initial page warns once even if closing also rejects the navigation', async (t) => {
  const { openCloud, notice } = await receiver(t);
  const loading = Promise.withResolvers();
  t.mock.method(BrowserWindow.prototype, 'loadURL', () => loading.promise);
  t.mock.method(globalThis, 'fetch', () => new Response(null, { status: 410 }));
  const win = openCloud({}, target);
  const closing = t.mock.method(win, 'close', () => {});
  assert.equal((await request(win, 'shared.html')).status, 204);
  loading.reject(new Error('ERR_ABORTED'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(closing.mock.callCount(), 1);
  assert.equal(notice.mock.callCount(), 1);
  closing.mock.restore();
  win.close();
});

test('overlapping reads share the charge, discard the older reply and recheck on the next attempt', async (t) => {
  const { openCloud, notice } = await receiver(t);
  const window = openCloud({}, target);
  const checking = Promise.withResolvers();
  const result = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, 'fetch', (_url, options) => {
    if (!options.method) return file();
    checking.resolve();
    return result.promise;
  });
  const older = request(window);
  await checking.promise;
  const newer = request(window);
  result.resolve(version());
  assert.equal((await older).body, null);
  assert.deepEqual(new Uint8Array(await (await newer).arrayBuffer()), bytes);
  assert.equal(fetch.mock.callCount(), 2);
  fetch.mock.mockImplementation(() => new Response(null, { status: 410 }));
  assert.equal((await request(window)).body, null);
  assert.equal(fetch.mock.callCount(), 3);
  assert.ok(!window.isDestroyed());
  assert.equal(notice.mock.callCount(), 0);
});

test('full reload commits only a checked document, with a clean shell for export', async (t) => {
  const { openCloud, notice } = await receiver(t);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-cloud-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const jar = path.join(root, 'mock.jar');
  const shell = fs.readFileSync(new URL('../src/client/resources/web/index.html', import.meta.url));
  fs.writeFileSync(jar, zip({ 'web/index.html': shell }));
  const win = openCloud({ file: jar }, target);
  const page = win.webContents.getURL();
  const route = new URL(page).pathname.slice(1);
  const preventDefault = t.mock.fn();
  win.webContents.emit('will-navigate', { url: page, preventDefault });
  assert.equal(preventDefault.mock.callCount(), 0);
  for (const url of [`${page}?other`, 'https://cloud.test/', 'litescape-app://cloud/index.html'])
    win.webContents.emit('will-navigate', { url, preventDefault });
  assert.equal(preventDefault.mock.callCount(), 3);
  const fetch = t.mock.method(globalThis, 'fetch', (_url, options) => (options.method ? version() : file()));
  win.webContents.executeJavaScript = t.mock.fn(async () => {});
  const loaded = await request(win, route);
  assert.equal(loaded.headers.get('cache-control'), 'no-store');
  assert.match(await loaded.text(), /name="litescape-temporary".*content="H4sI"/);
  assert.equal(await (await request(win, 'index.html')).text(), shell.toString());
  assert.equal(fetch.mock.callCount(), 2);
  for (const fail of [
    () => {
      throw new Error('offline');
    },
    () => new Response(null, { status: 410 }),
    (_url, options) => (options.method ? new Response(null, { status: 404 }) : file()),
  ]) {
    fetch.mock.mockImplementation(fail);
    const denied = await request(win, route);
    assert.equal(denied.status, 204);
    assert.equal(denied.body, null);
    assert.ok(!win.isDestroyed());
  }
  assert.equal(win.webContents.executeJavaScript.mock.callCount(), 3);
  assert.equal(notice.mock.callCount(), 0);
  fetch.mock.mockImplementation((_url, options) => (options.method ? version() : file()));
  assert.equal((await request(win, route)).status, 200);
});

test('at capacity explain how to retry, without spending a view until a window is free', async (t) => {
  const { openCloud, notice } = await receiver(t);
  const fetch = t.mock.method(globalThis, 'fetch', (_url, options) => (options.method ? version() : file()));
  const windows = Array.from({ length: VIEWERS }, () => openCloud({}, target));
  assert.equal(openCloud({}, target), undefined);
  assert.match(notice.mock.calls[0].arguments[0].message, /4 Cloud windows.*Close one.*again/);
  assert.equal(fetch.mock.callCount(), 0);
  windows[0].close();
  assert.equal((await request(openCloud({}, target))).status, 200);
  assert.equal(fetch.mock.callCount(), 2);
});

test('closing the window while the version check runs discards a successful response', async (t) => {
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', (_url, options) => {
    if (!options.method) return file();
    controller.abort();
    return version();
  });
  assert.equal(await trusted.original(target, controller.signal), null);
});

test('coalesce cold argv and early duplicates in order, then accept deliberate retries', async (t) => {
  const hooks = registerHooks({
    resolve(spec, ctx, next) {
      if (spec === 'electron') return { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true };
      if (spec === './cloudwindow.js')
        return {
          url: 'data:text/javascript,export function openCloud(mod,target){process.emit("test-cloud",target)}',
          shortCircuit: true,
        };
      return next(spec, ctx);
    },
  });
  stub.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-launch-'));
  const argv = process.argv;
  const version = process.getSystemVersion;
  const opened = [];
  const capture = (target) => opened.push(target);
  t.after(() => {
    app.emit('before-quit', { preventDefault() {} });
    process.off('test-cloud', capture);
    process.argv = argv;
    process.getSystemVersion = version;
    hooks.deregister();
    fs.rmSync(stub.userData, { recursive: true, force: true });
  });
  process.on('test-cloud', capture);
  process.getSystemVersion = () => '1';
  process.argv = [process.execPath, uri];
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  const ready = Promise.withResolvers();
  t.mock.method(app, 'whenReady', () => ready.promise);
  await import('./main.js');
  const second = { id, key: 'b'.repeat(32) };
  app.emit('open-url', { preventDefault() {} }, uri);
  app.emit('open-url', { preventDefault() {} }, `litescape://open/${id}/${second.key}`);
  app.emit('second-instance', {}, [process.execPath, uri], stub.userData);
  assert.deepEqual(opened, []);
  ready.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(opened, [target, second]);
  const main = BrowserWindow.getAllWindows().at(-1);
  const url = main.webContents.getURL();
  app.emit('open-url', { preventDefault() {} }, uri);
  app.emit('second-instance', {}, [process.execPath, '--flag', uri], stub.userData);
  app.emit('open-url', { preventDefault() {} }, `${uri}/`);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(opened, [target, second, target, target]);
  assert.equal(main.webContents.getURL(), url);
  assert.equal(BrowserWindow.getAllWindows().length, 1);
});

import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { app, BrowserWindow, shell, stub, utilityProcess } from './stub-electron.mjs';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const frame = (win, page) => {
  const sender = win.webContents;
  sender.mainFrame = { url: new URL(page, import.meta.url).href };
  sender.url = sender.mainFrame.url;
  return { sender, senderFrame: sender.mainFrame };
};

test('one update across windows, exact sender, deferred consent, busy guard, recheck and retry', async (ctx) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-updater-'));
  ctx.after(() => fs.rmSync(home, { recursive: true, force: true }));
  stub.userData = home;
  app.isPackaged = true;
  const platform = process.platform;
  const exe = process.execPath;
  Object.defineProperty(process, 'platform', { value: 'win32' });
  process.execPath = 'Litescape.exe';
  ctx.after(() => {
    Object.defineProperty(process, 'platform', { value: platform });
    process.execPath = exe;
  });
  const name = `Litescape-1.0.0-win-${process.arch}.exe`;
  const payload = Buffer.from('synthetic');
  const digest = `sha256:${hash('sha256', payload)}`;
  let downloads = 0;
  globalThis.fetch = async (url) =>
    String(url).startsWith('https://api.github.com/') ? Response.json({ tag_name: 'v1.0.0' }) : Response.error();
  stub.request = ({ url }) => {
    const req = new EventEmitter();
    req.setHeader = () => {};
    req.end = () => {
      const repo = url.includes('/Litescape/') ? 'Litescape' : 'homebrew-tap';
      const asset = {
        name,
        digest,
        size: payload.length,
        state: 'uploaded',
        uploader: { id: repo === 'Litescape' ? 41898282 : 207302983 },
        browser_download_url: `https://github.com/GA16-24/${repo}/releases/download/v1.0.0/${name}`,
      };
      let data = Buffer.from(JSON.stringify({ tag_name: 'v1.0.0', draft: false, prerelease: false, assets: [asset] }));
      if (url === asset.browser_download_url) {
        downloads++;
        data = payload;
      }
      req.emit('response', Object.assign(Readable.from([data]), { statusCode: 200 }));
    };
    return req;
  };
  const handoff = Promise.withResolvers();
  const opened = [];
  shell.openPath = (file) => {
    opened.push(path.basename(file));
    return handoff.promise;
  };
  const quit = ctx.mock.method(app, 'quit');
  process.resourcesPath = home;
  process.getSystemVersion = () => '1';
  process.argv = [process.execPath];
  ctx.mock.method(os, 'homedir', () => home);
  const { setInterval: every, setTimeout: later } = globalThis;
  globalThis.setInterval = (...args) => every(...args).unref();
  globalThis.setTimeout = (...args) => later(...args).unref();
  await import('./main.js');
  await setImmediate();
  const [launcher] = BrowserWindow.all;
  const homeFrame = frame(launcher, 'waiting.html');
  const send = stub.handlers.update;
  await assert.rejects(send(homeFrame, 'install'), /Not allowed/);
  await assert.rejects(send({ ...homeFrame, senderFrame: { ...homeFrame.senderFrame } }, 'download'), /Not allowed/);
  await assert.rejects(send(frame(new BrowserWindow({}), 'waiting.html'), 'download'), /Not allowed/);
  const windowsBefore = BrowserWindow.all.length;
  await assert.rejects(send(homeFrame, 'review'), /Not allowed/);
  const until = async (from, phase) => {
    for (let i = 0; i < 2000; i++, await setImmediate()) if ((await send(from)).phase === phase) return;
    assert.fail(`Expected ${phase}, saw ${(await send(from)).phase}`);
  };
  await until(homeFrame, 'available');
  const oldImage = process.env.APPIMAGE;
  try {
    Object.defineProperty(process, 'platform', { value: 'linux' });
    process.env.APPIMAGE = '/tmp/Caskroom/litescape/0.0.0/Litescape.AppImage';
    await send(homeFrame, 'check');
    await until(homeFrame, 'brew');
    const managed = await send(homeFrame);
    assert.equal((await send(homeFrame, 'check')).phase, 'checking');
    await send(homeFrame, 'cancel');
    await until(homeFrame, 'brew');
    assert.deepEqual(await send(homeFrame), managed);
  } finally {
    Object.defineProperty(process, 'platform', { value: 'win32' });
    if (oldImage === undefined) delete process.env.APPIMAGE;
    else process.env.APPIMAGE = oldImage;
  }
  await send(homeFrame, 'check');
  await until(homeFrame, 'available');
  assert.equal(downloads, 0);
  await send(homeFrame, 'download');
  await send(homeFrame, 'download');
  await until(homeFrame, 'ready');
  assert.equal(downloads, 1);
  assert.equal(BrowserWindow.all.length, windowsBefore);
  assert.deepEqual(opened, []);
  await assert.rejects(send(homeFrame, 'install'), /Not allowed/);
  await send(homeFrame, 'review');
  const first = BrowserWindow.all.at(-1);
  const source = frame(first, 'update.html');
  assert.equal((await send(source)).phase, 'ready');
  await assert.rejects(send(source, 'download'), /Not allowed/);
  first.close();
  const menu = stub.menu.template.flatMap((menu) => menu.submenu).find((item) => item.label === 'Check for Updates…');
  menu.click();
  assert.equal(stub.focused, launcher);
  assert.equal((await send(homeFrame)).phase, 'ready');
  launcher.webContents.url = 'http://127.0.0.1:8723/';
  menu.click();
  const fallback = BrowserWindow.all.at(-1);
  assert.equal(fallback.webContents.url, 'file:///app/waiting.html');
  assert.equal(launcher.webContents.url, 'http://127.0.0.1:8723/');
  const fallbackFrame = frame(fallback, 'waiting.html');
  assert.equal((await send(fallbackFrame)).phase, 'ready');
  await send(fallbackFrame, 'review');
  fallback.close();
  launcher.webContents.url = homeFrame.senderFrame.url;
  const second = frame(BrowserWindow.all.at(-1), 'update.html');
  await assert.rejects(send(source, 'install'), /Not allowed/);
  const filePath = path.join(home, 'cottage.litematic');
  fs.copyFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url), filePath);
  const reader = Object.assign(new EventEmitter(), { kill() {}, postMessage() {} });
  const reads = ctx.mock.method(utilityProcess, 'fork', () => reader);
  const drop = () => stub.listeners['open-files'](homeFrame, [filePath]);
  drop();
  assert.equal(reads.mock.callCount(), 1);
  await send(second, 'install');
  await until(second, 'busy');
  assert.equal(downloads, 1);
  reader.emit('message', { error: 'Read cancelled' });
  await setImmediate();
  launcher.webContents.url = 'http://127.0.0.1:8723/';
  await send(second, 'install');
  await until(second, 'busy');
  assert.deepEqual(opened, []);
  launcher.webContents.url = homeFrame.senderFrame.url;
  const [file] = fs.globSync(`.litescape-*/${name}`, { cwd: home });
  fs.writeFileSync(path.join(home, file), Buffer.alloc(payload.length));
  await send(second, 'install');
  await until(second, 'verificationFailed');
  assert.deepEqual(opened, []);
  assert.equal(fs.existsSync(path.join(home, file)), false);
  assert.equal(second.sender.owner.isDestroyed(), false);
  await send(homeFrame, 'download');
  await until(homeFrame, 'ready');
  assert.equal(second.sender.owner.isDestroyed(), true);
  assert.equal(downloads, 2);
  await assert.rejects(send(second, 'install'), /Not allowed/);
  await send(homeFrame, 'review');
  const final = frame(BrowserWindow.all.at(-1), 'update.html');
  await send(final, 'install');
  await until(final, 'installing');
  assert.deepEqual(opened, [name]);
  assert.equal(downloads, 2);
  const windows = BrowserWindow.all.length;
  drop();
  app.emit('second-instance', {}, [process.execPath, filePath], home);
  app.emit('open-file', { preventDefault() {} }, filePath);
  await new Promise((resolve) => later(resolve, 5));
  assert.equal(quit.mock.callCount(), 0);
  handoff.resolve('');
  await setImmediate();
  assert.equal(quit.mock.callCount(), 1);
  drop();
  assert.equal(reads.mock.callCount(), 1);
  assert.equal(BrowserWindow.all.length, windows);
  assert.equal(fs.existsSync(path.join(home, 'schematics.json')), false);
});

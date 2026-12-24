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
import { app, BrowserWindow, shell, stub } from './stub-electron.mjs';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const { setupUpdates } = await import('./updater.js');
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
  globalThis.fetch = async () => Response.json({ tag_name: 'v1.0.0' });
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
  let busy = true;
  const opened = [];
  shell.openPath = async (file) => {
    opened.push(path.basename(file));
    return '';
  };
  const launcher = new BrowserWindow({});
  const homeFrame = frame(launcher, 'waiting.html');
  const timer = globalThis.setInterval;
  globalThis.setInterval = (...args) => timer(...args).unref();
  const updater = setupUpdates(new Set([launcher]), () => busy);
  globalThis.setInterval = timer;
  const send = stub.handlers.update;
  await assert.rejects(send(homeFrame, 'install'), /Not allowed/);
  await assert.rejects(send({ ...homeFrame, senderFrame: { ...homeFrame.senderFrame } }, 'download'), /Not allowed/);
  await assert.rejects(send(frame(new BrowserWindow({}), 'waiting.html'), 'download'), /Not allowed/);
  await send(homeFrame, 'download');
  const first = BrowserWindow.all.at(-1);
  const source = frame(first, 'update.html');
  await send(homeFrame, 'download');
  assert.equal(first, BrowserWindow.all.at(-1));
  const until = async (from, phase) => {
    for (let i = 0; i < 2000; i++, await setImmediate()) if ((await send(from)).phase === phase) return;
    assert.fail(`Expected ${phase}, saw ${(await send(from)).phase}`);
  };
  await until(source, 'ready');
  first.close();
  updater.open();
  const second = frame(BrowserWindow.all.at(-1), 'update.html');
  await assert.rejects(send(source, 'install'), /Not allowed/);
  await send(second, 'install');
  await until(second, 'busy');
  assert.equal(downloads, 1);
  busy = false;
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
  await send(second, 'download');
  await until(second, 'ready');
  await send(second, 'install');
  await until(second, 'installing');
  assert.deepEqual(opened, [name]);
  assert.equal(downloads, 2);
});

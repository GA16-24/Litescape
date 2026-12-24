import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { test } from 'node:test';
import { distribution, install, replaceBundle, replaceImage } from './install-update.js';
import { allowedRedirect, download, filename, published, verify } from './release.js';

function home(ctx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-release-'));
  ctx.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  return dir;
}

const current = '0.6.1';
const version = '0.6.2';
const signal = new AbortController().signal;
const bytes = Buffer.from('test package');
const digest = `sha256:${hash('sha256', bytes)}`;
const name = 'Litescape-0.6.2-mac-universal.dmg';
const asset = { state: 'uploaded', name, size: bytes.length, digest };
const metadata = (url) => {
  const main = url.includes('/Litescape/');
  const repo = main ? 'Litescape' : 'homebrew-tap';
  assert.equal(url, `https://api.github.com/repos/GA16-24/${repo}/releases/${main ? 'tags/v0.6.2' : 'latest'}`);
  return {
    tag_name: 'v0.6.2',
    draft: false,
    prerelease: false,
    assets: [
      {
        ...asset,
        uploader: { id: main ? 41898282 : 207302983 },
        browser_download_url: `https://github.com/GA16-24/${repo}/releases/download/v0.6.2/${name}`,
      },
    ],
  };
};

test('matches the nine desktop release assets exactly', () => {
  for (const [kind, x64, arm] of [
    ['dmg', 'mac-universal.dmg', 'mac-universal.dmg'],
    ['exe', 'win-x64.exe', 'win-arm64.exe'],
    ['AppImage', 'linux-x86_64.AppImage', 'linux-arm64.AppImage'],
    ['deb', 'linux-amd64.deb', 'linux-arm64.deb'],
    ['rpm', 'linux-x86_64.rpm', 'linux-aarch64.rpm'],
  ]) {
    assert.equal(filename(version, kind, 'x64'), `Litescape-${version}-${x64}`);
    assert.equal(filename(version, kind, 'arm64'), `Litescape-${version}-${arm}`);
    assert.equal(filename(version, kind, 'ia32'), null);
  }
});

test('both stable releases must agree on one uploaded file from the expected publisher', async () => {
  const check = (read) => published(current, version, 'dmg', 'arm64', signal, read);
  assert.equal((await check(metadata)).digest, digest);
  for (const tag of ['0.6.0', '0.6.1', '00.6.2', '1.2.3-rc', '1.2.3/../x', '1.2', '1.2.3.4'])
    await assert.rejects(published(current, tag, 'dmg', 'arm64', signal, metadata), /Invalid update/);
  for (const change of [
    (r) => (r.draft = true),
    (r) => (r.prerelease = true),
    (r) => (r.tag_name = 'v0.6.3'),
    (r) => r.assets.push(r.assets[0]),
    (_, a) => (a.name = 'wrong'),
    (_, a) => (a.uploader.id = 1),
    (_, a) => (a.browser_download_url = 'file:///tmp/test'),
    (_, a) => (a.state = 'new'),
    (_, a) => a.size++,
    (_, a) => (a.size = 2 ** 31),
    (_, a) => (a.digest = null),
    (_, a) => (a.digest = `sha256:${'0'.repeat(64)}`),
  ]) {
    await assert.rejects(
      check((url) => {
        const release = metadata(url);
        if (url.includes('/Litescape/')) change(release, release.assets[0]);
        return release;
      }),
    );
  }
});

test('redirect stays on the release CDN and cannot supply credentials', () => {
  const host = 'release-assets.githubusercontent.com';
  const file = '/github-production-release-asset/1470984325/asset';
  assert.ok(allowedRedirect(`https://${host}${file}`));
  for (const dest of [
    `http://${host}`,
    `https://${host}.example.org`,
    `https://x@${host}`,
    `https://${host}:9443`,
    'file://',
  ])
    assert.ok(!allowedRedirect(dest + file));
});

test('streams exact length, verifies on disk and detects a changed file before install', async (ctx) => {
  const dir = home(ctx);
  const file = path.join(dir, name);
  const read = (data) => () => Readable.from([data]);
  const progress = [];
  await download(file, asset, signal, (p) => progress.push(p), read(bytes));
  await verify(file, asset, signal, (p) => progress.push(p));
  assert.deepEqual(progress, [1, 1]);
  await assert.rejects(
    download(file, asset, signal, () => {}, read(bytes)),
    { code: 'EEXIST' },
  );
  fs.writeFileSync(file, Buffer.alloc(bytes.length));
  await assert.rejects(
    verify(file, asset, signal, () => {}),
    /Checksum/,
  );
  for (const n of [-1, 1])
    await assert.rejects(
      download(path.join(dir, String(n)), asset, signal, () => {}, read(Buffer.alloc(bytes.length + n))),
    );
  const controller = new AbortController();
  const body = new PassThrough();
  const pending = download(
    path.join(dir, 'cancel'),
    asset,
    controller.signal,
    () => controller.abort(),
    () => body,
  );
  body.write(bytes);
  await assert.rejects(pending, { name: 'AbortError' });
});

test('cancellation waits for a pending file open and close before cleanup', async (ctx) => {
  const file = path.join(home(ctx), 'cancel');
  const controller = new AbortController();
  const { createWriteStream } = fs;
  let output;
  ctx.mock.method(fs, 'createWriteStream', (target, options) => {
    output = createWriteStream(target, {
      ...options,
      fs: { ...fs, open: (...args) => setImmediate(fs.open, ...args) },
    });
    return output;
  });
  const body = new PassThrough();
  const pending = download(
    file,
    asset,
    controller.signal,
    () => controller.abort(),
    () => body,
  );
  body.write(bytes);
  await assert.rejects(pending, { name: 'AbortError' });
  const closedAtCleanup = output.closed;
  fs.rmSync(file, { force: true });
  if (!closedAtCleanup) await new Promise((resolve) => output.once('close', resolve));
  assert.equal(fs.existsSync(file), false);
  assert.ok(closedAtCleanup);
});

test('requires package ownership, leaves Caskroom alone and rejects symlinked AppImages', async (ctx) => {
  const dir = home(ctx);
  const exe = path.join(dir, 'litescape');
  const linux = (env, stdout) => distribution('linux', exe, env, async () => ({ stdout }));
  assert.equal(await linux({}, 'foreign'), null);
  assert.deepEqual(await linux({}, `litescape: ${exe}`), { kind: 'deb' });
  assert.deepEqual(await linux({}, 'litescape'), { kind: 'rpm' });
  assert.deepEqual(await linux({ APPIMAGE: '/home/linuxbrew/.linuxbrew/Caskroom/litescape/1/Litescape.AppImage' }), {
    kind: 'brew',
  });
  if (process.platform === 'win32') return;
  const prefix = path.join(dir, 'brew');
  const appDir = path.join(dir, 'Applications');
  fs.mkdirSync(appDir);
  const moved = path.join(appDir, 'Litescape.AppImage');
  fs.writeFileSync(moved, bytes);
  const env = { APPIMAGE: fs.realpathSync(moved), APPDIR: dir, HOMEBREW_PREFIX: prefix };
  assert.equal(await linux(env), null);
  const cask = path.join(prefix, 'Caskroom', 'litescape', current);
  fs.mkdirSync(cask, { recursive: true });
  fs.symlinkSync(moved, path.join(cask, filename(current, 'AppImage', process.arch)));
  assert.deepEqual(await linux(env), { kind: 'brew' });
  const image = path.join(dir, filename(current, 'AppImage', process.arch));
  fs.writeFileSync(image, bytes);
  fs.symlinkSync(image, `${image}.AppImage`);
  assert.equal(await linux({ APPIMAGE: `${image}.AppImage`, APPDIR: dir }), null);
  assert.deepEqual(await linux({ APPIMAGE: fs.realpathSync(image), APPDIR: dir }), {
    kind: 'AppImage',
    target: fs.realpathSync(image),
  });
});

test('system installer needs consent and reports a refused handoff', async (ctx) => {
  for (const kind of ['exe', 'rpm', 'deb']) {
    const file = path.join(home(ctx), filename(version, kind, 'x64'));
    fs.writeFileSync(file, bytes);
    const calls = [];
    const open = async (error) =>
      install(
        { kind, file },
        signal,
        {},
        {
          openPath: (p) => {
            calls.push(p);
            return error;
          },
        },
        () => calls.push('consent'),
      );
    await assert.rejects(open('denied'), /Installer/);
    await open('');
    assert.deepEqual(calls, ['consent', file, 'consent', file]);
    if (kind === 'exe') assert.match(fs.readFileSync(`${file}:Zone.Identifier`, 'utf8'), /ZoneId=3/);
  }
});

test('a missing replacement or denied launch restores the running bundle', async (ctx) => {
  const dir = home(ctx);
  const target = path.join(dir, 'Litescape.app');
  const next = path.join(dir, 'stage', 'Litescape.app');
  fs.mkdirSync(target);
  fs.mkdirSync(path.dirname(next));
  const build = (app) => path.join(app, 'version');
  fs.writeFileSync(build(target), current);
  await assert.rejects(replaceBundle(target, next, assert.fail), { code: 'ENOENT' });
  fs.mkdirSync(next);
  fs.writeFileSync(build(next), version);
  await assert.rejects(
    replaceBundle(target, next, async () => {
      throw new Error('denied');
    }),
    /denied/,
  );
  assert.equal(fs.readFileSync(build(target), 'utf8'), current);
  await replaceBundle(target, next, async (app) => assert.equal(fs.readFileSync(build(app), 'utf8'), version));
});

test('AppImage restores on scheduling errors and retains a runnable backup across exit', (ctx) => {
  const dir = home(ctx);
  const target = path.join(dir, 'Litescape.AppImage');
  const file = path.join(dir, 'new.AppImage');
  fs.writeFileSync(target, current, { mode: 0o700 });
  fs.writeFileSync(file, version, { mode: 0o700 });
  assert.throws(
    () =>
      replaceImage(target, file, current, {
        relaunch() {
          throw new Error('failed');
        },
      }),
    /failed/,
  );
  assert.equal(fs.readFileSync(target, 'utf8'), current);
  assert.deepEqual(fs.readdirSync(dir), ['Litescape.AppImage']);
  fs.writeFileSync(file, version, { mode: 0o700 });
  let options;
  const backup = replaceImage(target, file, current, {
    relaunch: (o) => {
      options = o;
    },
  });
  assert.deepEqual(options, { execPath: target, args: [] });
  assert.equal(fs.readFileSync(target, 'utf8'), version);
  assert.equal(fs.readFileSync(backup, 'utf8'), current);
  fs.accessSync(backup, fs.constants.X_OK);
});

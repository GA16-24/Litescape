import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalog } from '../website/downloads.mjs';
import { architecture, asset, device, packages } from '../website/public/platform.js';

const read = (file) => readFileSync(new URL(`../website/${file}`, import.meta.url), 'utf8');
const { version, files, minecraft } = JSON.parse(read('public/downloads.json'));

test('the website pins every package to its published demo version (refresh with node website/downloads.mjs)', () => {
  assert.equal(version, JSON.parse(read('fixtures/state.json')).version.split('+')[0]);
  const installers = Object.values(packages)
    .flat()
    .map((suffix) => `Litescape-${version}-${suffix}`);
  assert.deepEqual(installers.sort(), Object.keys(files).sort());
  for (const size of Object.values(files)) assert.ok(size > 0);
  for (const prefix of ['', 'zh-cn/']) {
    const html = read(`public/${prefix}index.html`);
    assert.ok(html.match(/<p class="sub">.*?<\/p>/)[0].includes(` ${version} `));
    const expected = {};
    for (const [, line, games] of html.matchAll(/<code>\+([\d.]+)<\/code><\/td><td>([\d., ]+)<\/td>/g))
      for (const game of games.split(', ')) expected[game] = `litescape-${version}+${line}.jar`;
    assert.deepEqual(minecraft, expected);
  }
  assert.equal(
    asset(version, minecraft['1.21.8']),
    `https://github.com/GA16-24/Litescape/releases/download/v${version}/litescape-${version}%2B1.21.6.jar`,
  );
});

test('the two localized download routes link to each other, the appropriate homepage, jars and viewer', () => {
  for (const prefix of ['/', '/zh-cn/']) {
    const home = read(`public${prefix}index.html`);
    assert.ok(home.includes(`id="download" href="${prefix}download"`));
    assert.ok(home.includes(`href="${prefix}download#jar"`));
    const page = read(`public${prefix}download.html`);
    assert.ok(page.includes(`id="language" href="${prefix === '/' ? '/zh-cn/' : '/'}download"`));
    assert.ok(page.includes(`href="${prefix}#install"`));
    assert.ok(page.includes(`href="/view/${prefix === '/' ? '' : '?lang=zh-CN'}"`));
    assert.ok(page.includes('id="jar"'));
  }
});

test('phones and iPads get sharing, unknown computers get no automatic download', () => {
  const detect = (userAgent, maxTouchPoints = 0) => device({ userAgent, maxTouchPoints });
  assert.equal(device({ userAgent: 'Windows NT', maxTouchPoints: 0, userAgentData: { mobile: true } }), 'mobile');
  assert.equal(detect('Macintosh', 1), 'mac');
  assert.equal(detect('Macintosh', 2), 'mobile');
  assert.equal(detect('Macintosh; Intel Mac OS X', 5), 'mobile');
  assert.equal(detect('iPhone; CPU iPhone OS like Mac OS X'), 'mobile');
  assert.equal(detect('Linux; Android 16'), 'mobile');
  assert.equal(detect('X11; CrOS x86_64'), null);
  assert.equal(detect('X11; Linux; CrOS x86_64'), null);
  assert.equal(detect('FreeBSD'), null);
  assert.equal(detect('Windows NT 10.0; Win64; x64', 5), 'win');
  assert.equal(detect('Macintosh; Intel Mac OS X'), 'mac');
  assert.equal(detect('X11; Linux aarch64'), 'linux');
});

test('the download chooser selects x64 first and ARM64 second for Windows and Linux', () => {
  assert.deepEqual(packages.win, ['win-x64.exe', 'win-arm64.exe']);
  assert.deepEqual(packages.linux.slice(0, 2), ['linux-x86_64.AppImage', 'linux-arm64.AppImage']);
});

test('CPU hints take precedence over a frozen UA and denied hints do not prevent manual choice', async () => {
  const detect = (userAgent, hints) => architecture({ userAgent, userAgentData: { getHighEntropyValues: hints } });
  const win = 'Windows NT 10.0; Win64; x64';
  assert.equal(await detect(win, async () => ({ architecture: 'arm', bitness: '64' })), 'arm64');
  assert.equal(await detect(win, async () => ({ architecture: 'x86', bitness: '64' })), 'x64');
  assert.equal(await detect(win, async () => ({ architecture: 'x86', bitness: '32' })), null);
  assert.equal(await detect(win, () => Promise.reject(new Error('denied'))), null);
  assert.equal(await architecture({ userAgent: 'X11; Linux aarch64' }), 'arm64');
  assert.equal(await architecture({ userAgent: 'X11; Linux x86_64' }), 'x64');
});

test('a 32-bit hint rules out a 64-bit Linux download, but a denied hint still allows the UA fallback', async () => {
  const userAgent = 'X11; Linux x86_64';
  const detect = (getHighEntropyValues) => architecture({ userAgent, userAgentData: { getHighEntropyValues } });
  assert.equal(await detect(async () => ({ architecture: 'x86', bitness: '32' })), null);
  const hints = { architecture: 'arm', bitness: '64' };
  const read = async (keys) => Object.fromEntries(keys.map((key) => [key, hints[key]]));
  assert.equal(await detect(read), 'arm64');
  assert.equal(await detect(() => Promise.reject(new Error('denied'))), 'x64');
});

test('refresh refuses missing uploads and a release that differs from the demo', () => {
  const assets = [...Object.keys(files), ...new Set(Object.values(minecraft))].map((name) => ({
    name,
    state: 'uploaded',
    size: files[name] ?? 1,
  }));
  const release = { tag_name: `v${version}`, assets };
  assert.throws(() => catalog({ ...release, tag_name: 'v0.0.0' }), /Expected published release/);
  assert.throws(() => catalog({ ...release, assets: assets.slice(1) }), /Missing or incomplete upload/);
  assert.throws(
    () => catalog({ ...release, assets: assets.filter((item) => !item.name.endsWith('.jar')) }),
    /Missing or incomplete upload/,
  );
});

import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { hasName, matches, nameOf, useNames } from '../src/client/resources/web/names.js';
import { MC_LOCALE } from '../src/client/resources/web/translate.js';
import { zip } from '../web-dev/zip.mjs';
import { downloadNames } from './download-names.js';
import { gameNames, gameRoots, vanillaNames } from './game-names.js';
import { compare, defaultRoots, mcBase } from './instances.js';
import { clients, languages } from './language-hashes.js';

const oak = 'minecraft:oak_planks';
const repeater = 'minecraft:repeater';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'game-names-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  };
  const pins = { 26.3: {} };
  const files = new Map();
  for (const code of Object.values(MC_LOCALE)) {
    const text = Buffer.from(
      JSON.stringify({
        'block.minecraft.oak_planks': `fixture oak ${code}`,
        'block.minecraft.repeater': `fixture circuit ${code}`,
        'block.minecraft.blue_banner': `fixture banner ${code}`,
        'item.minecraft.repeater': 'not a block',
        'block.minecraft.repeater.desc': 'not a label',
        'block.other.oak_planks': 'other namespace',
      }),
    );
    const english = code === 'en_us';
    const digest = hash(english ? 'sha256' : 'sha1', text);
    pins['26.3'][code] = digest;
    const file = english
      ? path.join(root, 'versions/26.3/26.3.jar')
      : path.join(root, 'assets/objects', digest.slice(0, 2), digest);
    write(file, english ? zip({ 'assets/minecraft/lang/en_us.json': text }) : text);
    files.set(code, file);
  }
  return { root, pins, files };
}

test('every bundled Java line pins all viewer languages and no path comes from a query', () => {
  for (const dir of fs.readdirSync(new URL('../versions/', import.meta.url))) {
    if (!/^\d+\./.test(dir)) continue;
    const file = new URL(`../versions/${dir}/gradle.properties`, import.meta.url);
    const properties = fs.readFileSync(file, 'utf8');
    assert.equal(mcBase(/^minecraft_dependency=(.+)$/m.exec(properties)[1]), dir);
    for (const [, version] of properties.matchAll(/^test\.([0-9.]+)=/gm)) {
      if (version === dir || compare(version, '26.3') >= 0) {
        const [object, offset, length] = clients[version];
        assert.match(object, /^[a-f0-9]{40}$/);
        assert.ok(offset > 0 && length > 0 && length < 2 * 1024 * 1024);
      }
      // Desktop selects a jar's base. Only 26.3 and later can also write a table at the exact game version.
      for (const code of Object.values(MC_LOCALE)) {
        if (code === 'en_us' && version !== dir && compare(version, '26.3') < 0) continue;
        assert.match(languages[version][code], code === 'en_us' ? /^[a-f0-9]{64}$/ : /^[a-f0-9]{40}$/);
      }
    }
  }
  const roots = defaultRoots('/home/player', 'linux', {});
  const configured = gameRoots(['/games/custom', 'relative'], roots);
  for (const folder of [roots.vanilla[0], roots.prism[0], path.join(roots.modrinth[0], 'meta'), '/games/custom'])
    assert.ok(configured.includes(folder));
  assert.ok(!configured.includes('relative'));
});

test('verified caches follow the viewer, preserve exact keys, and never reuse a previous locale', (t) => {
  const { root, pins } = fixture(t);
  t.after(() => useNames({}));
  for (const code of [...Object.values(MC_LOCALE), 'en_us']) {
    const result = gameNames(null, '26.3', code, [root], true, pins);
    useNames(result.names, result.english, result.aliases);
    assert.equal(nameOf(repeater), `fixture circuit ${code}`);
    assert.equal(nameOf('minecraft:blue_wall_banner'), `fixture banner ${code}`);
    assert.equal(Object.keys(result.names).length, 4);
    assert.ok(!hasName('other:oak_planks'));
    assert.equal(nameOf('other:oak_planks'), 'Oak Planks');
    assert.ok(!matches(repeater, 'fixture circuit zh_cn') || code === 'zh_cn');
    for (const q of [repeater, 'repeater', 'fixture circuit en_us', `fixture circuit ${code}`])
      assert.ok(matches(repeater, q));
  }
  assert.equal(gameNames(null, '26.3', 'zh_cn', [root], false, pins), null);
});

test('a saved pack wins, both official labels remain searchable, and only the saved export map can be shared', (t) => {
  const { root, pins } = fixture(t);
  const saved = { [oak]: 'chosen', 'mod:pipe': 'mod label' };
  const table = { dir: path.join(root, '26.3'), names: { zh_cn: saved, en_us: { [oak]: 'chosen English' } } };
  const r = gameNames(table, '1.21.1', 'zh_cn', [root], true, pins);
  useNames(r.names, r.english, r.aliases);
  t.after(() => useNames({}));
  assert.equal(nameOf(oak), 'chosen');
  assert.equal(nameOf('mod:pipe'), 'mod label');
  for (const q of ['chosen english', 'fixture oak zh_cn', 'fixture oak en_us', 'oak planks', 'oak_planks', oak])
    assert.ok(matches(oak, q), q);
  assert.equal(gameNames(table, '1.21.1', 'zh_cn', [root], false, pins), saved);
});

test('damaged, absent and wrong-version sources fall through to English and then the readable ID', (t) => {
  const { root, pins, files } = fixture(t);
  t.after(() => useNames({}));
  for (const version of ['1.21.1', 'constructor', '../26.3'])
    assert.equal(vanillaNames([root], version, 'zh_cn', pins), null);
  for (const code of ['constructor', '../../secret', null])
    assert.equal(vanillaNames([root], '26.3', code, pins), null);
  fs.copyFileSync(files.get('de_de'), files.get('zh_cn'));
  const r = gameNames(null, '26.3', 'zh_cn', [root], true, pins);
  useNames(r.names, r.english);
  assert.equal(nameOf(repeater), 'fixture circuit en_us');
  assert.equal(hasName(repeater), false);
  fs.writeFileSync(files.get('en_us'), zip({ 'assets/minecraft/lang/en_us.json': Buffer.from('{}') }));
  const broken = gameNames(null, '26.3', 'zh_cn', [root], true, pins);
  useNames(broken.names, broken.english);
  assert.equal(nameOf(repeater), 'Repeater');
  assert.ok(matches(repeater, repeater));
});

test('legacy English copies yield to official names while marked tables preserve deliberate overrides', (t) => {
  const { root, pins } = fixture(t);
  t.after(() => useNames({}));
  const same = { [oak]: 'English oak', [repeater]: 'English circuit' };
  const table = { names: { en_us: same, zh_cn: { ...same } } };
  const load = (roots) => {
    const result = gameNames(table, '26.3', 'zh_cn', roots, true, pins);
    useNames(result.names, result.english, result.aliases);
  };
  load([root]);
  assert.equal(nameOf(oak), 'fixture oak zh_cn');
  assert.equal(nameOf(repeater), 'fixture circuit zh_cn');
  assert.ok(matches(oak, 'english oak'));
  load([]);
  assert.ok(!hasName(oak));
  assert.equal(nameOf(oak), same[oak]);
  table.inheritedEnglish = { zh_cn: { [oak]: true } };
  load([root]);
  assert.equal(nameOf(oak), 'fixture oak zh_cn');
  assert.ok(matches(oak, 'english oak'));
  assert.equal(nameOf(repeater), same[repeater]);
  assert.ok(hasName(repeater));
  assert.ok(matches(repeater, 'fixture circuit zh_cn'));
  load([]);
  assert.equal(nameOf(oak), same[oak]);
  assert.ok(!hasName(oak));
  assert.deepEqual(gameNames(table, '26.3', 'zh_cn', [], false, pins), same);
});

test('selected names download by content address, survive offline and never enter standalone exports', async (t) => {
  const { root, pins, files } = fixture(t);
  const cache = path.join(root, 'cache');
  const calls = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body, undefined);
    assert.deepEqual(options.headers, {});
    const digest = url.split('/').at(-1);
    assert.equal(url, `https://resources.download.minecraft.net/${digest.slice(0, 2)}/${digest}`);
    const code = Object.keys(pins['26.3']).find((c) => pins['26.3'][c] === digest);
    return new Response(fs.readFileSync(files.get(code)));
  });
  const same = { [oak]: 'English fixture' };
  const table = { names: { en_us: same, zh_cn: same } };
  const read = (lang, search = true) => gameNames(table, '26.3', lang, [], search, pins, cache);
  assert.ok(read('zh_cn').download);
  assert.equal(read('zh_cn').names[oak], undefined);
  for (const bad of ['../x', 'constructor', 'fr']) await assert.rejects(downloadNames(cache, '26.3', bad, pins));
  assert.equal(calls.mock.callCount(), 0);
  for (const code of Object.values(MC_LOCALE).filter((l) => l !== 'en_us')) {
    await downloadNames(cache, '26.3', code, pins);
    assert.equal(read(code).download, false);
    assert.equal(read(code).names[oak], `fixture oak ${code}`);
    assert.equal(read(code).names[repeater], `fixture circuit ${code}`);
  }
  assert.equal(read('zh_cn').names[oak], 'fixture oak zh_cn');
  assert.equal(read('zh_cn', false), same);
  assert.equal(read('fr_fr', false), null);
  assert.equal(calls.mock.callCount(), 9);
  fs.copyFileSync(files.get('de_de'), path.join(cache, pins['26.3'].zh_cn));
  assert.ok(read('zh_cn').download);
});

test('a client range is verified before caching, with no full-client fallback or unverified overwrite', async (t) => {
  const { root, pins } = fixture(t);
  const cache = path.join(root, 'cache');
  const raw = Buffer.from(JSON.stringify({ 'block.minecraft.repeater': 'English fixture' }));
  pins['26.3'].en_us = hash('sha256', raw);
  const body = deflateRawSync(raw);
  const ranges = { 26.3: ['example', 8, body.length] };
  let result;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://piston-data.mojang.com/v1/objects/example/client.jar');
    assert.deepEqual(options.headers, { Range: `bytes=8-${7 + body.length}` });
    return result;
  });
  const load = () => downloadNames(cache, '26.3', 'en_us', pins, ranges);
  result = new Response(body, { status: 206 });
  await load();
  for (const bad of [
    new Response(body),
    new Response(body, { status: 206, headers: { 'content-length': '999999999' } }),
    new Response(Buffer.concat([body, body]), { status: 206 }),
    new Response(deflateRawSync('wrong'), { status: 206 }),
  ]) {
    result = bad;
    await assert.rejects(load());
  }
  assert.deepEqual(fs.readdirSync(cache), [pins['26.3'].en_us]);
  assert.equal(vanillaNames([], '26.3', 'en_us', pins, cache)[repeater], 'English fixture');
});

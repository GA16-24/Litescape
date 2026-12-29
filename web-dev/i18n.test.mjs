// Every locale translates every string the page shows, and keeps each string's {placeholders} and HTML tags. The same
// goes for the desktop app's own text in desktop/locales.
// Run `node web-dev/i18n.test.mjs --keys` (or `--desktop-keys`) to print the English keys, e.g. to start a new locale.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import cloudLabels from '../src/client/resources/web/cloud-locales.js';
import labels from '../src/client/resources/web/comparison-locales.js';
import studioLabels from '../src/client/resources/web/studio-locales.js';
import { LANGS, translator } from '../src/client/resources/web/translate.js';

const WEB = new URL('../src/client/resources/web/', import.meta.url);
const DESKTOP = new URL('../desktop/', import.meta.url);
const read = (f, dir = WEB) => readFileSync(new URL(f, dir), 'utf8');

/** String literals in the first argument of each t(…) call, skipping those compared against (=== 'light'). */
export function sourceKeys(src, calls = /(?<![\w$.])t\(/g) {
  const keys = new Set();
  for (const m of src.matchAll(calls)) {
    let depth = 0;
    for (let i = m.index + m[0].length; i < src.length; i++) {
      const c = src[i];
      if (c === "'" || c === '"') {
        let j = i + 1;
        while (src[j] !== c) j += src[j] === '\\' ? 2 : 1;
        const compared = /[=!]==\s*$/.test(src.slice(0, i)) || /^\s*[=!]==/.test(src.slice(j + 1));
        if (!compared) keys.add(src.slice(i + 1, j).replace(/\\(.)/g, '$1'));
        i = j;
      } else if (c === '`')
        break; // none are keys; their ${} would confuse the scan
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) {
        if (!depth--) break;
      } else if (c === ',' && !depth) break;
    }
  }
  return keys;
}

/** Text and labels in index.html, which i18n.js translates on load. */
function htmlKeys(html) {
  const keys = new Set();
  const body = html.slice(html.indexOf('<body'));
  for (const [, s] of body.matchAll(/>([^<>]+)</g)) if (/[a-z]{2}/.test(s)) keys.add(s.trim());
  for (const [, s] of body.matchAll(/\s(?:placeholder|aria-label|data-tip|title)="([^"]+)"/g)) keys.add(s);
  return keys;
}

// Fixed messages the mod's web server and the server mod send back; api() translates them.
const SERVER = [
  'No area selection',
  'The selection has no complete boxes yet',
  'That placement no longer exists',
  'Modrinth has no Iris build of this pack',
  "This zip has no shaders folder, so it isn't a shader pack",
  'Shader pack is too large',
  'Download is too large',
  'No surroundings were captured for this schematic',
  'Selection has no complete boxes',
  'Schematic is too large to share',
  "This server no longer lets you capture surroundings, so they can't follow the move. Remove them in the Surroundings panel first.",
  "This server doesn't let you capture surroundings",
  'That schematic is no longer shared',
  'The server does not run Litescape',
  "This computer isn't on a local network",
  'Unknown shader pack',
  'Disconnected',
  'This schematic was shared without its Litematica placement. Ask its owner to update the copy.',
  'The placement is locked in Litematica. Unlock it to move it.',
  "Couldn't save the schematic",
  "Couldn't read the shared placement",
  "A schematic can't be connected to itself",
  'Only the owner of both schematics or an operator can connect them',
  "Redstone parts can't be substituted",
  'Unknown block',
  'Unknown block in a swap',
  'Only Litematica placements can be saved here',
  'Saving a schematic needs Litematica',
  'Only .litematic files can be saved with replaced blocks',
  'This file changed since you opened it',
  "Choose another name: Litescape doesn't change the file you opened",
  "Litescape can't save there. Choose another folder.",
  'A view can have at most 64 swaps',
  'Only the owner or an operator can pin notes',
  'A build can have at most 50 notes',
  'A note must be on a block of the build',
  'A note needs 1 to 200 characters',
  'No earlier copy of this build',
  'Litescape in Minecraft shows and shares builds of up to 16,777,216 blocks with the air. Open bigger ones from their file in the Litescape app.',
  // the desktop app's farm test window
  'That schematic file is gone',
  'Start Minecraft with Litescape once, so the app learns how blocks look',
  'Agree to the Minecraft EULA first',
  "This file is damaged, or it isn't a schematic",
  'This file is too large to open',
  'This schematic is larger than 1,073,741,824 blocks, the most Litescape can show',
  'This build has more blocks than this device can show',
  'The test server takes builds of up to 16,777,216 blocks with the air',
  'This schematic has more than 32,768 kinds of blocks, the most Litescape can show',
  // fileworker.js, which files.js translates
  "Couldn't download this build. Check your connection and try again.",
  "This build doesn't exist. Check that the link is complete.",
  'This build was removed',
];

const KEYS = new Set([
  ...sourceKeys(read('app.js')),
  ...sourceKeys(read('comparison.js')),
  ...sourceKeys(read('studio.js')),
  ...sourceKeys(read('studio-tools.js')),
  ...sourceKeys(read('studio-copy.js')),
  'Enter a nonzero offset in whole blocks.',
  'Another block is in the way.',
  'A block would leave the saved area.',
  'Move supports simple blocks without attached data.',
  'Erase supports simple blocks without attached data.',
  'The copy did not match the preview',
  'This swap would lose block data. Choose another material.',
  'Select both halves of the door to replace it.',
  'This file has overlapping regions.',
  'This selection would change too many blocks.',
  'This replacement could lose block data.',
  ...sourceKeys(read('connection.js')),
  ...sourceKeys(read('view-menu.js')),
  ...sourceKeys(read('files.js')),
  ...sourceKeys(read('notify.js')),
  ...sourceKeys(read('walk.js')),
  ...htmlKeys(read('index.html')),
  ...SERVER,
]);
for (const k of ['Litescape', 'Enter', 'Esc']) KEYS.delete(k); // names, and keys on the keyboard

const shape = (s) =>
  JSON.stringify([
    [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort(),
    [...s.matchAll(/<\/?(\w+)/g)].map((m) => m[0]).sort(),
  ]);

/** The desktop app's: t(…) calls, menu items' role(name, label) labels, and the bundled pages' text and labels. */
const desktopKeys = () => {
  const keys = new Set();
  for (const f of readdirSync(DESKTOP).filter((f) => /^(?!.*\.test\.).*\.(js|cjs)$/.test(f))) {
    const src = read(f, DESKTOP);
    for (const k of sourceKeys(src)) keys.add(k);
    for (const [, k] of src.matchAll(/\brole\('\w+', '([^']+)'\)/g)) keys.add(k);
  }
  for (const f of readdirSync(DESKTOP).filter((f) => f.endsWith('.html'))) {
    // data-html elements are translated whole, markup included (server.js)
    let html = read(f, DESKTOP).replace(/<style>[\s\S]*?<\/style>/, '');
    for (const [, , k] of html.matchAll(/<(\w+)[^>]*\sdata-html>([\s\S]*?)<\/\1>/g)) keys.add(k);
    html = html.replace(/(<(\w+)[^>]*\sdata-html>)[\s\S]*?(<\/\2>)/g, '$1$3');
    for (const [, s] of html.matchAll(/>([^<>]+)</g)) if (/[a-z]{2}/.test(s)) keys.add(s.trim());
    for (const [, s] of html.matchAll(/\s(?:placeholder|aria-label|title)="([^"]+)"/g)) keys.add(s);
  }
  keys.delete('Litescape');
  return keys;
};
const DESKTOP_KEYS = desktopKeys();

if (process.argv.includes('--keys')) console.log(JSON.stringify([...KEYS], null, 2));
if (process.argv.includes('--desktop-keys')) console.log(JSON.stringify([...DESKTOP_KEYS], null, 2));

for (const [name, dicts, keys] of [
  ['comparison', labels, sourceKeys(read('comparison.js'), /(?<![\w$.])labelFor\(/g)],
  ['Cloud', cloudLabels, sourceKeys(read('files.js'), /(?<![\w$.])label\(/g)],
])
  test(`the private ${name} labels cover every viewer language and preserve placeholders`, () => {
    assert.deepEqual(
      Object.keys(dicts).sort(),
      Object.keys(LANGS)
        .filter((code) => code !== 'en')
        .sort(),
    );
    for (const [code, dict] of Object.entries(dicts)) {
      assert.deepEqual(new Set(Object.keys(dict)), keys, code);
      for (const key of keys) {
        assert.ok(dict[key], code);
        assert.equal(shape(dict[key]), shape(key), code);
      }
    }
  });

test('finds the strings to translate', () => {
  assert.ok(KEYS.size > 200, `only ${KEYS.size} keys`);
  for (const k of ['Build progress', 'Language: {name}', 'Search servers…', 'Sunrise', 'Show problems only'])
    assert.ok(KEYS.has(k), k);
  for (const k of ['light', 'server', '']) assert.ok(!KEYS.has(k), `"${k}" is not UI text`);
});

test("finds the desktop app's strings", () => {
  for (const k of ['Copy Link', 'Toggle Developer Tools', 'Instance folders', 'Running at localhost', 'Test Server'])
    assert.ok(DESKTOP_KEYS.has(k), k);
  assert.ok(
    DESKTOP_KEYS.has('I agree to the <a href="https://aka.ms/MinecraftEULA" target="_blank">Minecraft EULA</a>'),
  );
  assert.ok(!DESKTOP_KEYS.has('I agree to the'), 'data-html text is one key');
});

test('picks the saved language, else the first system language we have, else English', async () => {
  const { choose } = await import(new URL('translate.js', WEB));
  assert.equal(choose('ja', ['de-DE']), 'ja');
  assert.equal(choose(null, ['nl-NL', 'fr-CA']), 'fr');
  assert.equal(choose('', ['zh-Hant-HK']), 'zh-TW');
  assert.equal(choose('xx', ['nl']), 'en');
  // corrupt saved values: not a language, even when `in` would say so
  for (const bad of ['constructor', '__proto__', ['de'], 7]) assert.equal(choose(bad, ['pt-PT']), 'pt-BR');
});

test('plural fallback uses English rules but keeps the reader’s number format', () => {
  const forms = { one: '{n} item', other: '{n} items' };
  const { t } = translator(
    'ru',
    { local: { one: 'one', few: 'few', other: 'other' }, empty: '' },
    { empty: forms, missing: forms },
  );
  assert.equal(t('local', { n: 21 }), 'one');
  assert.equal(t('local', { n: '21' }), 'one');
  assert.equal(t('local', { n: 22 }), 'few');
  assert.equal(t('local', { n: 25 }), 'other');
  assert.equal(t('empty', { n: 21 }), '21 items');
  assert.equal(t('missing', { n: 1 }), '1 item');
  assert.equal(t('missing', { n: 12345.5 }), `${new Intl.NumberFormat('ru').format(12345.5)} items`);
});

test('substitutions stay literal and a missing variable keeps its placeholder', () => {
  const { t } = translator('de', { label: '{name} · {n} · {name} · {missing}' }, {});
  const name = '<b>$&</b> {n}';
  assert.equal(t('label', { name, n: '1,5' }), `${name} · 1,5 · ${name} · {missing}`);
  assert.equal(t('Remove {name}', { name }), `Remove ${name}`);
});

test('the desktop app has a dictionary for every supported language except built-in English', async () => {
  const { LANGS } = await import('../src/client/resources/web/translate.js');
  const expected = Object.keys(LANGS)
    .filter((code) => code !== 'en')
    .map((code) => `${code}.js`);
  assert.deepEqual(new Set(readdirSync(new URL('locales/', DESKTOP))), new Set(expected));
});

const langs = read('translate.js');
for (const [dir, keys] of [
  [WEB, KEYS],
  [DESKTOP, DESKTOP_KEYS],
])
  for (const file of readdirSync(new URL('locales/', dir))) {
    test(`${new URL(`locales/${file}`, dir).pathname.split('/').slice(-3).join('/')} translates every string, keeping placeholders and tags`, async () => {
      const code = file.replace(/\.js$/, '');
      assert.ok(
        langs.includes(`'${code}'`) || langs.includes(`${code}:`),
        `${code} is missing from LANGS in translate.js`,
      );
      const shared = (await import(new URL(`locales/${file}`, dir))).default;
      const dict = dir === WEB ? { ...shared, ...studioLabels[code] } : shared;
      const missing = [...keys].filter((k) => !(k in dict));
      assert.deepEqual(missing, [], 'untranslated');
      const unused = Object.keys(dict).filter((k) => !keys.has(k));
      assert.deepEqual(unused, [], 'no longer in the page');
      const rules = new Intl.PluralRules(code);
      for (const [k, v] of Object.entries(dict)) {
        const forms = typeof v === 'string' ? { other: v } : v;
        assert.ok(forms.other, `${k}: needs an "other" form`);
        for (const [cat, s] of Object.entries(forms)) {
          assert.ok(rules.resolvedOptions().pluralCategories.includes(cat), `${k}: ${code} has no "${cat}" form`);
          // "one" can drop {n} ("un bloc"), so only require the placeholders the key itself names
          const want = cat === 'other' || !k.includes('{n}') ? shape(k) : shape(k.replace('{n}', ''));
          const got = cat === 'other' ? shape(s) : shape(s.replace('{n}', ''));
          assert.equal(got, want, `${k} → ${s}`);
        }
      }
    });
  }

test("the mod has the game's names in each of the page's languages", async () => {
  const { LANGS, MC_LOCALE } = await import('../src/client/resources/web/translate.js');
  const java = read('../../java/dev/ga16/litweb/client/Names.java').match(/LANGS = List\.of\(([^)]*)\)/)[1];
  assert.deepEqual(Object.keys(MC_LOCALE), Object.keys(LANGS));
  assert.deepEqual(java.match(/\w+/g), Object.values(MC_LOCALE));
});

test('locales.mjs merges two edits of a locale key by key', async () => {
  const { merge } = await import('./locales.mjs');
  const base = { a: 'A', b: 'B', c: { one: 'C', other: 'Cs' }, d: 'D' };
  const ours = { ...base, a: 'A2', x: 'X' };
  const theirs = { a: 'A', b: 'B', c: { other: 'Cs', one: 'C' }, y: { one: 'Y', other: 'Ys' } };
  assert.deepEqual(merge(base, ours, theirs), {
    out: { a: 'A2', b: 'B', c: base.c, x: 'X', y: theirs.y },
    clashes: [],
  });
  assert.deepEqual(merge(base, { ...base, x: 'X' }, { ...base, x: 'X' }).out, { ...base, x: 'X' });
  assert.deepEqual(merge(base, { ...base, a: '1' }, { ...base, a: '2' }), { out: { ...base, a: '1' }, clashes: ['a'] });
  assert.deepEqual(merge(base, { ...base, d: 'D2' }, theirs).clashes, ['d']);
  assert.deepEqual(merge(base, { a: 'A', b: 'B', c: base.c }, { ...base, b: 'B2' }).out, {
    a: 'A',
    b: 'B2',
    c: base.c,
  });
  assert.deepEqual(merge(base, { a: 'A', b: 'B', c: base.c }, { ...base, d: 'D2' }).clashes, ['d']);
  assert.deepEqual(merge(base, { ...base, x: '1' }, { ...base, x: '2' }).clashes, ['x']);
});

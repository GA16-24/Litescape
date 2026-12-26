import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const page = (path) => readFileSync(new URL(`../website/public/${path}index.html`, import.meta.url), 'utf8');
const en = page('');
const zh = page('zh-cn/');

test('each homepage links to the other language without scripts and has matching anchor targets', () => {
  assert.match(en, /<html lang="en">/);
  assert.match(zh, /<html lang="zh-CN">/);
  assert.match(en, /id="language" href="\/zh-cn\/"[^>]*>简体中文</);
  assert.match(zh, /id="language" href="\/"[^>]*>English</);
  for (const [, id] of (en + zh).matchAll(/href="#([^"]+)"/g)) {
    for (const html of [en, zh]) assert.ok(html.includes(`id="${id}"`), id);
  }
});

test('the Chinese homepage tracks the same releases, supported versions, assets and viewer routes', () => {
  const destinations = (html) => html.match(/(?:href|src|srcset)="(?:https:|\/(?:demo|view|assets)\/)[^"]+"/g);
  const localized = en
    .replaceAll('/demo/#', '/demo/?lang=zh-CN#')
    .replaceAll('/view/', '/view/?lang=zh-CN')
    .replaceAll('/assets/viewer-', '/assets/viewer-zh-cn-');
  assert.deepEqual(destinations(zh), destinations(localized));
  const versions = (html) =>
    html
      .match(/<p class="sub">.*?<\/p>|<tbody>.*?<\/tbody>/gs)
      .join('')
      .match(/\d+(?:\.\d+)+/g);
  assert.deepEqual(versions(zh), versions(en));
});

test('Chinese demo links force Chinese while file links respect viewer preferences', async (t) => {
  const links = [...zh.matchAll(/href="(\/demo\/[^"]+)"/g)].map((m) => m[1]);
  assert.equal(links.length, 2);
  assert.equal(links[0], links[1]);
  const demo = new URL(links[0], 'https://example.org');
  assert.equal(demo.search, '?lang=zh-CN');
  for (const theme of ['dark', 'light']) {
    const asset = `assets/viewer-zh-cn-${theme}.webp`;
    assert.ok(zh.includes(asset));
    const poster = readFileSync(new URL(`../website/public/${asset}`, import.meta.url));
    const english = readFileSync(new URL(`../website/public/assets/viewer-${theme}.webp`, import.meta.url));
    assert.equal(poster.toString('ascii', 8, 12), 'WEBP');
    assert.ok(!poster.equals(english), `${asset} duplicates the English poster`);
  }
  globalThis.location = demo;
  globalThis.document = { documentElement: { dataset: {} } };
  t.mock.getter(navigator, 'languages', () => ['en-US']);
  let saved = 'de';
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => (key === 'litweb.lang' ? saved : null) },
  });
  try {
    const { lang, pickLanguage } = await import('../src/client/resources/web/i18n.js');
    assert.equal(lang, 'zh-CN');
    for (const path of [
      '/demo/',
      '/demo/?lang=constructor',
      '/demo/?lang=__proto__',
      '/demo/?lang=fr%25s',
      '/view/?lang=zh-CN',
      '/?lang=zh-CN',
    ]) {
      globalThis.location = new URL(path, demo);
      assert.equal(pickLanguage(), 'de', path);
    }

    const files = [...zh.matchAll(/href="(\/view\/[^"]*)"/g)].map((m) => m[1]);
    assert.equal(files.length, 2);
    assert.equal(files[0], files[1]);
    globalThis.location = new URL(files[0], demo);
    document.documentElement.dataset.lang = 'ja';
    saved = 'en';
    assert.equal(pickLanguage(), 'en');
    saved = null;
    assert.equal(pickLanguage(), 'ja');
    delete document.documentElement.dataset.lang;
    assert.equal(pickLanguage(), 'zh-CN');
    for (const path of ['/view/', '/view/?lang=constructor', '/?lang=zh-CN']) {
      globalThis.location = new URL(path, demo);
      assert.equal(pickLanguage(), 'en', path);
    }
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage blocked');
      },
    });
    t.mock.getter(navigator, 'languages', () => ['xx', 'fr-CA']);
    assert.equal(pickLanguage(), 'fr');
  } finally {
    delete globalThis.location;
    delete globalThis.document;
    delete globalThis.localStorage;
  }
});

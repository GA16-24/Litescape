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
  assert.deepEqual(destinations(zh), destinations(en));
  const versions = (html) =>
    html
      .match(/<p class="sub">.*?<\/p>|<tbody>.*?<\/tbody>/gs)
      .join('')
      .match(/\d+(?:\.\d+)+/g);
  assert.deepEqual(versions(zh), versions(en));
});

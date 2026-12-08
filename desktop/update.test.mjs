// Run with: node --test desktop/update.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { check, DAY, firstNotice, newer, report } from './update.js';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-update-')), 'update.json');

// Answers the release API with this tag and counts the calls; a function stands in for a failure.
function github(tag) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (typeof tag === 'function') return tag();
    return new Response(JSON.stringify({ tag_name: tag }), { status: 200 });
  };
  return calls;
}

test('newer: only a higher version counts, compared as numbers', () => {
  assert.equal(newer('0.3.2', '0.4.0'), '0.4.0');
  assert.equal(newer('0.3.2', '0.3.10'), '0.3.10');
  assert.equal(newer('0.3.2', '1.0'), '1.0');
  assert.equal(newer('0.3.2', '0.3.2'), null);
  assert.equal(newer('0.3.2', '0.3.2.0'), null);
  assert.equal(newer('0.4.0', '0.3.2'), null); // a run from source ahead of the last release
  assert.equal(newer('0.3.2', undefined), null);
});

test('check: reads the version from the tag, then waits a day before asking again', async () => {
  const file = tmp();
  const calls = github('v0.4.0');
  assert.equal(await check(file, false, 1000), '0.4.0');
  assert.deepEqual(calls, ['https://api.github.com/repos/GA16-24/homebrew-tap/releases/latest']);
  assert.equal(await check(file, false, 1000 + DAY - 1), '0.4.0');
  assert.equal(calls.length, 1);
  github('v0.4.1');
  assert.equal(await check(file, false, 1000 + DAY), '0.4.1');
  github('v0.4.2');
  assert.equal(await check(file, true, 1000 + DAY), '0.4.2'); // Check for Updates doesn't wait
});

test('check: a failure keeps the last answer, throws with none or when forced, an odd tag is a failure', async () => {
  const file = tmp();
  github(() => new Response('rate limited', { status: 403 }));
  await assert.rejects(check(file, false, 0), /api\.github\.com answered 403/);
  github('v0.4.0');
  await check(file, false, 0);
  const calls = github(() => {
    throw new TypeError('fetch failed');
  });
  assert.equal(await check(file, false, DAY), '0.4.0');
  assert.equal(calls.length, 1); // it did ask
  await assert.rejects(check(file, true, DAY), { message: "Couldn't reach api.github.com" });
  github(() => new Response('<!DOCTYPE html>Sign in to Wi-Fi'));
  await assert.rejects(check(file, true, DAY), { message: "Couldn't reach api.github.com" });
  github('<b>v9</b>');
  await assert.rejects(check(file, true, DAY), /odd release tag/);
  assert.equal(await check(file, false, DAY), '0.4.0');
});

test('check: a clock that went back asks again instead of trusting the cache', async () => {
  const file = tmp();
  github('v0.4.0');
  await check(file, false, DAY);
  const calls = github('v0.4.1');
  assert.equal(await check(file, false, 0), '0.4.1');
  assert.equal(calls.length, 1);
});

test('check: keeps a notice recorded while its request was out', async () => {
  const file = tmp();
  let answer;
  globalThis.fetch = () => new Promise((r) => (answer = r));
  const pending = check(file, true, 0);
  firstNotice(file, '0.4.0');
  answer(new Response(JSON.stringify({ tag_name: 'v0.4.0' })));
  await pending;
  assert.equal(firstNotice(file, '0.4.0'), false);
});

test('firstNotice: each version notifies once', () => {
  const file = tmp();
  assert.equal(firstNotice(file, '0.4.0'), true);
  assert.equal(firstNotice(file, '0.4.0'), false);
  assert.equal(firstNotice(file, '0.5.0'), true);
});

test('report: says what a manual check found', () => {
  const update = report('0.3.2', '0.4.0');
  assert.equal(update.message, 'Litescape 0.4.0 is out');
  assert.match(update.detail, /You have 0\.3\.2/);
  assert.deepEqual([update.buttons[0], update.download], ['Download', true]);

  const current = report('0.3.2', '0.3.2');
  assert.equal(current.message, "You're up to date");
  assert.equal(current.download, undefined);

  const failed = report('0.3.2', undefined, new Error('net::ERR_INTERNET_DISCONNECTED'));
  assert.equal(failed.message, "Couldn't check for updates");
  assert.match(failed.detail, /ERR_INTERNET_DISCONNECTED/);
  assert.equal(failed.download, undefined);
});

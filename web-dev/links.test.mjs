import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { count } from '../website/count.js';

const site = 'https://survey.example';
const read = (path) => readFileSync(new URL(`../website/${path}`, import.meta.url), 'utf8');

function fixture(t, handle = count) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE counts (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
    INSERT INTO counts VALUES ('opened', 2), ('wanted', 500)`);
  const env = {
    LINKS: {
      prepare: (sql) => ({ bind: (...args) => ({ run: () => ({ meta: db.prepare(sql).run(...args) }) }) }),
    },
  };
  const post = (path, { ip = '192.0.2.1', origin = site, method = 'POST' } = {}) =>
    handle(
      new Request(`${site}/api/links/${path}`, { method, headers: { Origin: origin, 'CF-Connecting-IP': ip } }),
      env,
    );
  const report = () => db.prepare(read('links.sql')).all().map(Object.values);
  return { db, post, report };
}

function visit(search, post) {
  const calls = [];
  const button = {
    addEventListener: (event, listener) => {
      button[event] = listener;
    },
  };
  const status = {};
  const location = { search, pathname: '/links' };
  runInNewContext(read('public/links.js'), {
    URLSearchParams,
    location,
    history: {
      replaceState: (_, __, path) => {
        location.href = path;
      },
    },
    document: { getElementById: (id) => (id === 'want' ? button : status) },
    fetch(url, { method }) {
      assert.equal(method, 'POST');
      assert.ok(url.startsWith('/api/links/'));
      const path = url.slice('/api/links/'.length);
      calls.push(path);
      return post(path);
    },
  });
  if (search) assert.equal(location.href, '/links');
  return { button, status, calls };
}

test('the Pages worker sends both the visit and the vote to the weekly counter', async (t) => {
  // Node requires a JSON import attribute for the demo fixtures that Pages bundles.
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith('.json')) return nextLoad(url, { ...context, importAttributes: { type: 'json' } });
      return nextLoad(url, context);
    },
  });
  t.after(() => hooks.deregister());
  const { default: worker } = await import('../website/public/_worker.js');
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-20T12:00Z') });
  const { post, report } = fixture(t, (req, env) => worker.fetch(req, env));
  const opened = await post('opened/export');
  assert.equal(opened.status, 200);
  const week = await opened.text();
  assert.equal(week, '2027-01-18');
  assert.equal((await post(`wanted/export/${week}`)).status, 204);
  assert.deepEqual(report(), [[week, 'export', 1, 1, 100]]);
});

test('each entry divides first votes by its own loads and leaves the old totals alone', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T23:59:59Z') });
  const { db, post, report } = fixture(t);
  assert.deepEqual(report(), []);
  for (const [search, vote] of [
    ['?from=export', true],
    ['?from=door', false],
    ['?from=door', true],
    ['', false],
    ['?from=unknown', false],
  ]) {
    const { button, calls } = visit(search, post);
    if (vote) {
      await Promise.all([button.click(), button.click()]);
      await button.click();
      assert.equal(button.textContent, 'Thanks, noted');
      assert.equal(calls.length, 2);
    }
  }
  assert.deepEqual(report(), [
    ['2026-12-28', 'door', 2, 1, 50],
    ['2026-12-28', 'export', 1, 1, 100],
    ['2026-12-28', 'other', 2, 0, 0],
  ]);
  assert.deepEqual(db.prepare("SELECT * FROM counts WHERE name IN ('opened', 'wanted')").all().map(Object.values), [
    ['opened', 2],
    ['wanted', 500],
  ]);
});

test('direct, ambiguous and unknown labels send only other, even without browser storage', async () => {
  for (const search of [
    '',
    '?from=',
    '?from=Export',
    '?from=export&from=door',
    '?from=door%2Fextra',
    '?from=private',
  ]) {
    const { button, calls } = visit(search, async () => new Response('2027-01-04'));
    await button.click();
    assert.deepEqual(calls, ['opened/other', 'wanted/other/2027-01-04']);
  }
});

test('a vote follows its load across Monday UTC, with no carry into the next week', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-03T23:59:59.999Z') });
  const { post, report } = fixture(t);
  const sunday = visit('?from=door', post);
  t.mock.timers.tick(1);
  visit('?from=door', post);
  await sunday.button.click();
  assert.deepEqual(report(), [
    ['2026-12-28', 'door', 1, 1, 100],
    ['2027-01-04', 'door', 1, 0, 0],
  ]);
  assert.equal((await post('wanted/door/2026-12-28')).status, 409);
  assert.equal((await post('wanted/export/2027-01-04')).status, 409);
});

test('only same-origin POSTs with a known path and valid week reach the counters', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-12T00:00Z') });
  const { post, report } = fixture(t);
  for (const [path, opts] of [
    ['opened/export', { method: 'GET' }],
    ['opened/export', { origin: 'https://elsewhere.example' }],
    ['opened'],
    ['wanted'],
    ['opened/unknown'],
    ['opened/export/2027-01-11'],
    ['wanted/export'],
    ['wanted/export/2027-01-18'],
    ['wanted/export/2027-01-10'],
    ['wanted/export/2026-12-28'],
  ])
    assert.equal((await post(path, opts)).status, 404);
  assert.deepEqual(report(), []);
});

test('the address limit spans entries, resets on the hour and never admits an uncounted visit’s vote', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-14T11:59:59Z') });
  const { post, report } = fixture(t);
  for (let i = 0; i < 5; i++) {
    assert.equal((await post('opened/export')).status, 200);
    assert.equal((await post('wanted/export/2027-01-11')).status, 204);
  }
  assert.equal((await post('wanted/door/2027-01-11')).status, 429);
  const { button, status, calls } = visit('?from=door', post);
  await button.click();
  assert.deepEqual(calls, ['opened/door']);
  assert.equal(button.textContent, 'Vote unavailable');
  assert.match(status.textContent, /Reload/);
  assert.equal((await post('opened/door', { ip: '192.0.2.2' })).status, 200);
  t.mock.timers.tick(1000);
  assert.equal((await post('opened/door')).status, 200);
  assert.deepEqual(report(), [
    ['2027-01-11', 'door', 2, 0, 0],
    ['2027-01-11', 'export', 5, 5, 100],
  ]);
});

test('a failed load prevents voting and a lost vote response cannot cause a second submission', async () => {
  for (const failLoad of [true, false]) {
    const { button, calls, status } = visit('?from=door', async (path) => {
      if (!failLoad && path.startsWith('opened/')) return new Response('2027-01-04');
      throw new Error('offline');
    });
    await button.click();
    await button.click();
    assert.equal(button.textContent, failLoad ? 'Vote unavailable' : 'Vote unconfirmed');
    assert.match(status.textContent, failLoad ? /count this visit/ : /confirm your vote/);
    assert.equal(calls.length, failLoad ? 1 : 2);
  }
});

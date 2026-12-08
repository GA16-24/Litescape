// The website's /links totals (website/count.js): only its own page can add to them, and one address only a few times.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { count } from '../website/count.js';

const SITE = 'https://example.com';

test('counts presses from the page itself and stores nothing but the total', async () => {
  const writes = [];
  const env = {
    LINKS: { prepare: (sql) => ({ bind: (...args) => ({ run: async () => writes.push([sql, ...args]) }) }) },
  };
  const post = (name, { ip = '192.0.2.1', origin = SITE, method = 'POST' } = {}) =>
    count(
      new Request(`${SITE}/api/links/${name}`, { method, headers: { Origin: origin, 'CF-Connecting-IP': ip } }),
      env,
    );

  for (const [name, opts] of [
    ['wanted', { method: 'GET' }],
    ['wanted', { origin: 'https://elsewhere.example' }],
    ['other', {}],
  ])
    assert.equal((await post(name, opts)).status, 404);
  assert.deepEqual(writes, []);

  for (let i = 0; i < 8; i++) assert.equal((await post('wanted')).status, 204);
  assert.equal(writes.length, 5);
  await post('opened');
  await post('wanted', { ip: '192.0.2.2' });
  const sql = 'UPDATE counts SET n = n + 1 WHERE name = ?';
  assert.deepEqual(writes.slice(5), [
    [sql, 'opened'],
    [sql, 'wanted'],
  ]);
});

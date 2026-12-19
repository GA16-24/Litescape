import assert from 'node:assert/strict';
import { test } from 'node:test';
import { warmVersions } from './gradle-cache.mjs';

const now = Date.parse('2026-12-19T10:00:00Z');
const parent = '1'.repeat(40);
const tests = ['1.21.6', '1.21.8'].map((minecraft) => ({ line: '1.21.6', minecraft }));
const entry = {
  ref: 'refs/heads/main',
  created_at: '2026-12-19T09:35:15.364Z',
  size_in_bytes: 123,
  key: `gradle-home-v2|Linux-X64|minecraft[89c98c6576f7ae465cf968d5ba23b8a7]-${parent}`,
};

test('only the target with its own recent entry can omit a save, even on a shared release line', () => {
  const warm = (entries, sha = parent) => warmVersions(entries, tests, sha, 'workflow fixture', now);
  assert.deepEqual(warm([entry]), ['1.21.8']);
  assert.deepEqual(warm([]), []);
  assert.deepEqual(warm([entry], '2'.repeat(40)), []);
  for (const change of [
    { ref: 'refs/pull/1/merge' },
    { size_in_bytes: 0 },
    { created_at: '2026-12-18T10:00:00Z' },
    { created_at: '2026-12-20T00:00:00Z' },
    { created_at: 'invalid' },
    { key: entry.key.replace('v2', 'v3') },
    { key: entry.key.replace('Linux', 'macOS') },
  ])
    assert.deepEqual(warm([{ ...entry, ...change }]), []);
});

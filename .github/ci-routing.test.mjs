import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const ci = readFileSync(new URL('./workflows/ci.yml', import.meta.url), 'utf8');
function step(name) {
  const lines = ci.split(name)[1].split('run: |\n')[1].split('\n');
  return lines
    .slice(
      0,
      lines.findIndex((line) => !line.startsWith('          ')),
    )
    .map((line) => line.slice(10))
    .join('\n');
}

const receipt = step('- id: receipt');
const required = step('- name: Require the verified Mac result');
const head = 'a'.repeat(40);
const merge = 'b'.repeat(40);
const status = { context: 'litescape/mac/12/345/2', creator: { id: 207302983 }, description: merge, state: 'success' };
const pr = {
  state: 'open',
  merge_commit_sha: merge,
  head: { sha: head },
  base: { ref: 'main' },
  labels: [{ name: 'vouch:trusted' }],
};

function route(statuses, pull = pr) {
  const mock = `gh() {
    case "$2" in
      "repos/GA16-24/Litescape/commits/$HEAD_SHA/statuses?per_page=100") echo "$STATUSES" ;;
      "repos/GA16-24/Litescape/pulls/12") echo "$PULL" ;;
      *) exit 1 ;;
    esac
  }`;
  const dir = mkdtempSync(join(tmpdir(), 'litescape-ci-'));
  try {
    const output = join(dir, 'output');
    writeFileSync(output, '');
    const result = spawnSync('bash', ['-c', `${mock}\n${receipt}`], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HEAD_SHA: head,
        GITHUB_SHA: merge,
        PR: '12',
        GITHUB_RUN_ID: '345',
        GITHUB_RUN_ATTEMPT: '2',
        GITHUB_REPOSITORY: 'GA16-24/Litescape',
        GITHUB_OUTPUT: output,
        STATUSES: JSON.stringify(statuses),
        PULL: JSON.stringify(pull),
      },
    });
    assert.equal(result.stderr, '');
    if (result.status !== 0) return 'failed';
    return readFileSync(output, 'utf8').trim() === 'mac_attempt=2' ? 'mac' : 'hosted';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('only the owner result for this head, merge, PR, run and attempt selects the Mac', () => {
  assert.equal(route([status]), 'mac');
  assert.equal(route([]), 'hosted');
  for (const context of ['litescape/mac/13/345/2', 'litescape/mac/12/346/2', 'litescape/mac/12/345/1']) {
    assert.equal(route([{ ...status, context }]), 'hosted');
  }
  for (const change of [{ creator: { id: 1 } }, { description: head }, { state: 'failure' }, { state: 'pending' }]) {
    assert.equal(route([{ ...status, ...change }, status]), 'failed');
  }
  for (const change of [
    { state: 'closed' },
    { head: { sha: merge } },
    { merge_commit_sha: head },
    { labels: [] },
    { labels: [...pr.labels, { name: 'vouch:untrusted' }] },
  ]) {
    assert.equal(route([status], { ...pr, ...change }), 'failed');
  }
});

test('the required checks reject missing, failed or cancelled work on either route', () => {
  function passes(macAttempt, code, patch = {}) {
    const jobs = { changes: { result: 'success', outputs: { code, mac_attempt: macAttempt } } };
    for (const name of ['versions', 'minecraft', 'stonecutter', 'web', 'secrets', 'workflows']) {
      const skip = macAttempt !== '' || (code === 'false' && ['minecraft', 'stonecutter'].includes(name));
      jobs[name] = { result: skip ? 'skipped' : 'success' };
    }
    return (
      spawnSync('bash', ['-ec', required], {
        env: { PATH: process.env.PATH, GITHUB_RUN_ATTEMPT: '2', RESULTS: JSON.stringify({ ...jobs, ...patch }) },
      }).status === 0
    );
  }
  assert.ok(passes('2', ''));
  assert.ok(!passes('1', ''), 'partial rerun inherited an earlier verified attempt');
  assert.ok(!passes('2', '', { versions: undefined }), 'missing job');
  assert.ok(passes('', 'true'));
  assert.ok(passes('', 'false'));
  for (const name of ['changes', 'versions', 'minecraft', 'stonecutter', 'web', 'secrets', 'workflows']) {
    for (const result of ['failure', 'cancelled', 'skipped']) {
      assert.ok(!passes('', 'true', { [name]: { result } }), name);
    }
  }
  assert.ok(!passes('2', '', { changes: { result: 'failure', outputs: { mac_attempt: '2' } } }));
  assert.ok(!passes('2', '', { web: { result: 'failure' } }));
});

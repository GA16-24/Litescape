import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  assignScopes,
  cacheResult,
  collect,
  executions,
  github,
  markdown,
  measure,
  selector,
  slowdowns,
  summarize,
} from './ci-health.mjs';

const at = (seconds) => new Date(Date.UTC(2026, 11, 17, 0, 0, seconds)).toISOString();
const run = {
  id: 41,
  run_attempt: 2,
  head_sha: 'a'.repeat(40),
  path: '.github/workflows/ci.yml',
  event: 'pull_request',
  created_at: at(10),
  updated_at: at(100),
  conclusion: 'success',
};
const job = {
  run_id: 41,
  run_attempt: 1,
  head_sha: run.head_sha,
  id: 51,
  runner_id: 12,
  created_at: at(12),
  started_at: at(15),
  completed_at: at(35),
  conclusion: 'failure',
  steps: [{ name: 'build', conclusion: 'failure', completed_at: at(33) }],
};
const retry = {
  ...job,
  id: 52,
  run_attempt: 2,
  created_at: at(80),
  started_at: at(82),
  completed_at: at(99),
  conclusion: 'success',
  steps: [],
};
const pr = { number: 100, head: { sha: run.head_sha }, created_at: at(1), merged_at: at(120) };

test('the CLI runs on Node 24 and fails without printing private API errors', () => {
  const offline = 'data:text/javascript,globalThis.fetch=async()=>{throw Error("private")}';
  const result = spawnSync(process.execPath, ['--import', offline, '.github/ci-health.mjs'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CI health collection failed/);
  assert.doesNotMatch(result.stdout + result.stderr, /private/);
});

test('parallel jobs overlap on the clock but add runner time across attempts', () => {
  const jobs = executions(run, [
    retry,
    job,
    { ...job, id: 53, started_at: at(20), completed_at: at(50) },
    { ...job, conclusion: 'skipped' },
    { ...job, runner_id: 0 },
    { ...job, head_sha: 'different' },
    { ...job, run_attempt: 2, created_at: at(80) },
    { ...job, run_id: 99 },
    { ...job, completed_at: null },
  ]);
  assert.equal(jobs.length, 3);
  const row = measure(run, jobs, [pr]);
  assert.equal(row.queue, 5);
  assert.deepEqual(row.jobQueue, { p50: 3, p90: 8, n: 3 });
  assert.equal(row.execution, 35);
  assert.equal(row.firstFailure, 23);
  assert.equal(row.green, 90);
  assert.equal(row.runnerSeconds, 67);
  assert.equal(row.merge, 119);
  assert.equal(row.pr, 100);
});

test('missing observations stay out of distributions and ambiguous merges are not attributed', () => {
  const empty = measure({ ...run, conclusion: 'cancelled' }, [], []);
  for (const key of ['queue', 'execution', 'firstFailure', 'green', 'runnerSeconds', 'merge'])
    assert.equal(empty[key], null);
  for (const prs of [
    [pr, pr],
    [{ ...pr, head: { sha: 'other' } }],
    [{ ...pr, merged_at: at(5) }],
    [{ ...pr, merged_at: null }],
  ]) {
    assert.equal(measure(run, [job], prs).merge, null);
  }
  const [summary] = summarize([empty, measure(run, [job, retry], [pr])]);
  assert.deepEqual(summary.runnerSeconds, { n: 1, p50: 37, p90: 37 });
  const [cancelled] = summarize([measure({ ...run, conclusion: 'cancelled' }, [job], [])]);
  assert.equal(cancelled.firstFailure.n, 0);
  assert.equal(cancelled.runnerMinutes, 0.3);
  assert.equal(summary.runs, 2);
  assert.equal(summary.cancelled, 1);
});

test('only known selector outputs propagate to workflows on the same event and SHA', () => {
  assert.equal(selector('timeZ scope=docs\n'), 'docs');
  assert.equal(selector('timeZ scope=full\n'), 'full');
  assert.equal(selector('timeZ code=true\n'), 'full');
  assert.equal(selector('timeZ code=false\n'), 'docs');
  assert.equal(selector('timeZ scope=app | injected'), 'unknown');
  const ci = { workflow: 'ci', event: 'pull_request', sha: 'a', scope: 'app' };
  const code = { workflow: 'codeql', event: ci.event, sha: 'a' };
  const rows = [ci, code, { ...code, event: 'push' }, { ...code, sha: 'b' }, { ...code, event: 'pull_request_target' }];
  assignScopes(rows, new Map());
  assert.deepEqual(
    rows.map((r) => r.scope),
    ['app', 'app', 'unknown', 'unknown', 'app'],
  );
  const ambiguous = { ...code, scope: undefined };
  assignScopes([ci, { ...ci, scope: 'full' }, ambiguous], new Map());
  assert.equal(ambiguous.scope, 'unknown');
});

const start = 'timeZ ##[group]Run gradle/actions/setup-gradle@v6.4.1\n';
const hit = 'timeZ Restored cache entry with key gradle-home-v2|private\n';
const miss = 'timeZ Cache not found for input keys: gradle-home-v2|private\n';
test('a lookup, another step, missing logs and conflicting cache evidence do not imply a restore', () => {
  assert.equal(cacheResult(start + hit), 'hit');
  assert.equal(cacheResult(start + miss), 'miss');
  for (const log of [
    '',
    hit,
    start + miss + hit,
    `${start}timeZ Cache hit for restore-key: gradle-home-v2`,
    `${start}timeZ ##[group]Run tests\n${hit}`,
  ])
    assert.equal(cacheResult(log), 'unknown');
});

test('signed log downloads are bounded, isolated from API credentials and cannot redirect elsewhere', async () => {
  const location = 'https://results.blob.core.windows.net/job?sig=private';
  const redirect = (target) => new Response(null, { status: 302, headers: { location: target } });
  const path = 'actions/jobs/51/logs';
  const result = await github(path, async (url, options) => {
    if (typeof url === 'string') return redirect(location);
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, 'error');
    return new Response('ok');
  });
  assert.equal(result, 'ok');
  await assert.rejects(
    github(path, async () => redirect('https://example.com')),
    /Unexpected log redirect/,
  );
  await assert.rejects(
    github(path, async (url) =>
      typeof url === 'string' ? redirect(location) : new Response('a'.repeat(4 * 1024 * 1024 + 1)),
    ),
    /size limit/,
  );
});

test('bounded collection de-duplicates pages and publishes only normalized observations', async () => {
  const calls = [];
  const report = await collect(
    async (path) => {
      calls.push(path);
      if (path.startsWith('actions/runs?'))
        return { total_count: 650, workflow_runs: [run, { ...run, id: 42 }, { ...run, id: 43, path: 'other' }] };
      if (path.startsWith('pulls?')) return [pr];
      if (path.startsWith('actions/runs/42/')) return { total_count: 123, jobs: [] };
      if (path.startsWith('actions/runs/41/'))
        return {
          total_count: 2,
          jobs: [
            { ...job, name: 'Select checks', steps: [], conclusion: 'success' },
            {
              ...retry,
              name: 'private',
              steps: [{ name: 'Run gradle/actions/setup-gradle@v6', conclusion: 'success' }],
            },
          ],
        };
      if (path === 'actions/jobs/51/logs') return 'timeZ scope=full\nprivate';
      if (path === 'actions/jobs/52/logs') throw new Error('private');
      assert.fail(path);
    },
    new Date(at(500)),
  );
  assert.equal(report.rows.length, 1);
  assert.equal(calls.length, 8);
  assert.equal(report.coverage.incomplete, 1);
  assert.equal(report.coverage.unavailableLogs, 1);
  assert.equal(report.rows[0].scope, 'full');
  assert.equal(report.summary[0].unknown, 1);
  assert.match(markdown(report), /Newest 300 only/);
  assert.doesNotMatch(JSON.stringify(report) + markdown(report), /private/);
});

test('explicit PR links disambiguate shared head commits and prevent unrelated attribution', () => {
  const linked = { ...run, pull_requests: [{ number: pr.number }] };
  const other = { ...pr, number: 456 };
  assert.equal(measure(linked, [job], [other]).merge, null);
  assert.equal(measure(linked, [job], [other, pr]).pr, pr.number);
  const ambiguous = { ...linked, pull_requests: [{ number: pr.number }, { number: other.number }] };
  assert.equal(measure(ambiguous, [job], [pr]).merge, null);
});

test('a shared SHA cannot transfer scope across conflicting PR associations', () => {
  const ci = { ...run, pull_requests: [{ number: 50 }] };
  const code = { ...ci, path: '.github/workflows/codeql.yml', id: 42 };
  const other = { ...code, id: 43, pull_requests: [{ number: 51 }] };
  const runs = [ci, code, other];
  const rows = runs.map((run) => measure(run, [], []));
  rows[0].scope = 'docs';
  assignScopes(rows, new Map(runs.map((run) => [run.id, run])));
  assert.deepEqual(
    rows.map((row) => row.scope),
    ['docs', 'docs', 'unknown'],
  );
});

test('a confirmed GitHub rate limit stops new reads and marks partial coverage', async () => {
  let calls = 0;
  const runs = Array.from({ length: 30 }, (_, id) => ({ ...run, id }));
  const report = await collect(async (path) => {
    if (path.startsWith('actions/runs?')) return { total_count: runs.length, workflow_runs: runs };
    if (path.startsWith('pulls?')) return [];
    if (++calls === 1) return { total_count: 0, jobs: [] };
    return github(path, async () => new Response(null, { status: 429 }));
  });
  assert.ok(calls < runs.length);
  assert.equal(report.coverage.incomplete, 29);
  assert.match(markdown(report), /rate limit reached/);
});

test('secondary limits in a 403 body stop collection even with remaining quota', async () => {
  const runs = Array.from({ length: 300 }, (_, id) => ({ ...run, id }));
  let requests = 0;
  const report = await collect(async (path) => {
    if (path.startsWith('actions/runs?')) {
      const page = Number(new URLSearchParams(path.split('?')[1]).get('page'));
      return { total_count: 300, workflow_runs: runs.slice((page - 1) * 100, page * 100) };
    }
    if (path.startsWith('pulls?')) return [];
    if (++requests === 1) return { total_count: 0, jobs: [] };
    return github(path, async () =>
      Response.json(
        { message: 'You have exceeded a secondary rate limit. private detail' },
        { status: 403, headers: { 'x-ratelimit-remaining': '987' } },
      ),
    );
  });
  assert.ok(requests <= 5, `started ${requests} job requests`);
  assert.equal(report.coverage.rateLimited, true);
  assert.equal(report.coverage.incomplete, 299);
  assert.doesNotMatch(JSON.stringify(report) + markdown(report), /private detail/);
  const denied = async () => Response.json({ message: 'Forbidden' }, { status: 403 });
  await assert.rejects(github('actions/jobs/1/logs', denied), /GitHub returned 403/);
});

test('runner growth needs four sustained increases above both thresholds in one comparable scope', () => {
  const sample = Array.from({ length: 15 }, (_, id) => ({
    ...measure({ ...run, id, run_attempt: 1, created_at: at(id) }, [{ ...job, conclusion: 'success' }], []),
    scope: 'full',
    runnerSeconds: id >= 11 ? 500 : 400,
    jobQueue: { p90: id >= 10 ? 101 : 1 },
  }));
  const report = (rows) => slowdowns(rows).join('\n');
  assert.match(report(sample), /Runner 400 → 500 · \[4\/5 up\].*Queue 1 → 101/);
  assert.match(report(sample), /docs · 0\/15/);
  for (const change of [
    { scope: 'app' },
    { attempts: 2 },
    { event: 'push' },
    { workflow: 'desktop' },
    { result: 'cancelled' },
    { runnerSeconds: null },
  ]) {
    assert.match(report([...sample.slice(0, 14), { ...sample[14], ...change }]), /full · 14\/15/);
  }
  const slower = sample.map((r) => ({ ...r, runnerSeconds: 400, longestJob: r.id >= 11 ? 35 : 20 }));
  assert.match(report(slower), /Longest job 20 → 35 · \[4\/5 up/);
  assert.doesNotMatch(report(sample.map((r) => ({ ...r, runnerSeconds: r.runnerSeconds / 2 }))), /5 up/);
  sample[14].runnerSeconds--;
  assert.doesNotMatch(report(sample), /5 up/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { classify, flakeMarkdown, flakeSummary } from './ci-flakes.mjs';
import { collect } from './ci-health.mjs';

const textures = "A visitor's own textures show and stay on their device";
const production = 'Release jar in a production client and dedicated server';
const name = 'Hosted web checks';
const head = 'a'.repeat(40);
function job(run_attempt, conclusion = 'failure', step = textures) {
  return {
    name,
    run_id: 12,
    head_sha: head,
    id: run_attempt * 100,
    run_attempt,
    conclusion,
    steps: [{ name: step, conclusion }],
  };
}
const command = 'timeZ ##[group]Run xvfb-run -a node web-dev/own-textures.mjs chromium firefox webkit\n';
const bad = `${command}timeZ ✖ webkit:\n  private detail`;
const good = `${command}timeZ ✔ webkit: your own textures show, stay on the device, and can be forgotten\n`;
const results = (...jobs) => classify(jobs, (j) => (j.conclusion === 'success' ? good : bad));
const row = (flakes) => ({ url: 'https://github.com/GA16-24/Litescape/actions/runs/12', flakes });

test('test recurrence and retry rates count each failing run once', async () => {
  const pass = await results(job(3, 'success'), job(1), job(2));
  const failed = await results(job(1), job(2));
  const once = await results(job(1));
  const summary = flakeSummary([row(once), row(pass), row(failed)]);
  const [item] = summary.tests;
  assert.equal(item.failed, 3);
  assert.equal(item.retried, 2);
  assert.equal(item.passed, 1);
  assert.equal(item.rate, 0.5);
  assert.deepEqual(item.evidence.retries, [
    { job: 200, attempt: 2, failed: true },
    { job: 300, attempt: 3, failed: false },
  ]);
  const report = flakeMarkdown(summary).join('\n');
  assert.match(report, /own-textures.mjs · webkit/);
  assert.match(report, /1\/2 .*50%/);
  assert.match(report, /job\/100.*job\/300/);
  assert.doesNotMatch(report + JSON.stringify(summary), /private/);
});

test('a later successful test step counts even when a different step fails the job', async () => {
  const second = job(2, 'failure', 'Comments');
  second.steps.push({ name: textures, conclusion: 'success' });
  const flakes = await classify([job(1), second], (j) => (j.id === 100 ? bad : good));
  assert.equal(flakes.failures[0].pass, 200);
  assert.equal(flakes.incidents[0].type, 'unknown');
});

test('the hosted browser pair keeps per-engine attribution and rejects ambiguous or unrelated logs', async () => {
  const start = 'timeZ ##[group]Run exec .github/browser-tests.sh web-dev/own-textures.mjs\n';
  const failed = `${start}timeZ ✖ firefox:\ntimeZ [firefox]   faulty title\ntimeZ ✔ webkit: your own textures show\n`;
  const passed = `${start}timeZ ✔ firefox: your own textures show\n`;
  const retry = (log) => classify([job(1), job(2, 'success')], (j) => (j.id === 100 ? failed : log));
  const [first] = (await retry(passed)).failures;
  assert.equal(first.id, 'web-dev/own-textures.mjs · firefox');
  assert.equal(first.pass, 200);
  for (const log of [
    passed + good,
    passed.replace('own-textures', 'export-opens'),
    passed.replace('.mjs', '.mjs.old'),
  ]) {
    assert.equal((await retry(log)).failures[0].pass, null);
  }
});

test('another SHA, run, job, gate, skipped step, cancellation or missing log cannot confirm a pass', async () => {
  const retry = job(2, 'success');
  for (const other of [
    { ...retry, head_sha: 'b' },
    { ...retry, run_id: 13 },
    { ...retry, name: 'other' },
    job(1, 'success'),
    job(2, 'cancelled'),
    job(2, 'success', 'Require the verified Mac result or all applicable hosted checks'),
    { ...retry, steps: [{ name: textures, conclusion: 'skipped' }] },
  ]) {
    const { failures } = await results(job(1), other);
    assert.equal(failures[0].retried, false);
  }
  for (const log of [
    '',
    good.replace('webkit', 'firefox').replace('✔ webkit', '✔ firefox'),
    good.replace('own-textures', 'export-opens'),
    good.replace('✔', '-'),
    `${good}timeZ ✖ webkit:\n`,
  ]) {
    const { failures } = await classify([job(1), retry], (j) => (j.id === 100 ? bad : log));
    assert.equal(failures[0].retried, false);
  }
});

test('setup failures, download errors and unresolved failures stay separate from tests', async () => {
  const flakes = await classify(
    [job(1, 'failure', 'Install headless browsers'), job(2), job(3), job(4, 'success')],
    (j) => (j.run_attempt === 2 ? `${command}timeZ Could not GET 'https://example.com'` : ''),
  );
  const summary = flakeSummary([row(flakes)]);
  assert.equal(summary.tests.length, 0);
  assert.equal(summary.setup, 1);
  assert.equal(summary.infra, 1);
  assert.equal(summary.unknown, 1);
});

test('a browser that never launched cannot produce a recovery', async () => {
  for (const message of [
    'browserType.launch: Timeout 30000ms exceeded.',
    'browserType.launch: Target page, context or browser has been closed',
    "browserType.launch: Executable doesn't exist",
    'Failed to launch the browser process',
    'No browser launched',
  ]) {
    const flakes = await classify([job(1), job(2, 'success')], (j) =>
      j.id === 100 ? `${bad}\ntimeZ   ${message}` : good,
    );
    assert.deepEqual(flakes.failures, []);
    assert.deepEqual(flakes.incidents, [{ job: 100, type: 'infrastructure' }]);
  }
});

test('a recovered download cannot explain a later failure', async () => {
  const build = 'timeZ ##[group]Run .github/retry-downloads.sh ./gradlew ":$LINE:build"';
  const client = 'timeZ ##[group]Run .github/retry-downloads.sh ./gradlew ":$LINE:productionTest"';
  const error = "timeZ Could not GET 'https://example.com'";
  const retry = 'timeZ ##[warning]A download failed (attempt 1 of 3)';
  const broken = { ...job(1, 'failure', production), name: 'Minecraft 26.1.2' };
  for (const lines of [
    [build, error, client, 'timeZ unrelated error'],
    [client, error, retry, 'timeZ unrelated error'],
  ]) {
    const result = await classify([broken], () => lines.join('\n'));
    assert.equal(result.incidents[0].type, 'unknown');
  }
  const result = await classify([broken], () => [client, error].join('\n'));
  assert.equal(result.incidents[0].type, 'infrastructure');
});

test('the summary discloses its display limit and keeps all tests in JSON', () => {
  const failures = Array.from({ length: 16 }, (_, job) => ({ id: `test ${job}`, job }));
  const summary = flakeSummary([row({ failures, incidents: [] })]);
  const lines = flakeMarkdown(summary);
  assert.equal(summary.tests.length, 16);
  assert.match(lines.join('\n'), /Showing 15 of 16 tests/);
  assert.equal(lines.filter((line) => line.includes('[fail]')).length, 15);
});

test('game test watchdog needs a new production client execution on the identical version', async () => {
  const start = 'timeZ ##[group]Run .github/retry-downloads.sh ./gradlew ":$LINE:productionTest"\n';
  const stopped = `${start}timeZ [litweb test watchdog/ERROR]: The end-to-end test is still running after 10 minutes.`;
  const done = `${start}timeZ > Task :26.1:productionClientTest\ntimeZ BUILD SUCCESSFUL in 2m`;
  const a = { ...job(1, 'failure', production), name: 'Minecraft 26.1.2' };
  const b = { ...job(2, 'success', production), name: a.name };
  const run = (other, log) => classify([a, other], (j) => (j.id === 100 ? stopped : log));
  assert.equal((await run(b, done)).failures[0].pass, 200);
  assert.equal((await run({ ...b, name: 'Minecraft 26.1.1' }, done)).failures[0].pass, null);
  assert.equal((await run(b, done.replace('ClientTest', 'ClientTest UP-TO-DATE'))).failures[0].pass, null);
});

test('only a unique Node test title in the trusted checkout is reportable', async () => {
  const title = 'test recurrence and retry rates count each failing run once';
  const flakes = await classify([job(1, 'failure', 'Node tests'), job(2, 'success', 'Node tests')], (j) =>
    [
      'timeZ ##[group]Run node --test tests',
      `timeZ ${j.id === 100 ? '✖' : '✔'} ${title} (1.23ms)`,
      'timeZ ✖ private (0.1ms)',
      'timeZ ℹ tests 2',
      'timeZ ✖ failing tests:',
      `timeZ ✖ ${title} (1.23ms)`,
    ].join('\n'),
  );
  assert.equal(flakes.failures.length, 1);
  assert.equal(flakes.failures[0].pass, 200);
  assert.doesNotMatch(JSON.stringify(flakes), /private/);
});

test('the collector caps extra logs and ignores cancelled runs and carried jobs', async () => {
  const created_at = '2026-12-17T00:00:00Z';
  const run = {
    id: 12,
    head_sha: head,
    event: 'push',
    path: '.github/workflows/ci.yml',
    created_at,
    conclusion: 'failure',
    run_attempt: 2,
  };
  const base = { ...job(1), runner_id: 1, created_at, started_at: created_at, completed_at: created_at };
  const jobs = Array.from({ length: 80 }, (_, i) => ({ ...base, id: i + 1, name: `job ${i}` }));
  jobs.push({ ...base, run_attempt: 2, created_at: '2026-12-18T00:00:00Z' });
  let logs = 0;
  const report = await collect(async (path) => {
    if (path.startsWith('actions/runs?'))
      return { total_count: 2, workflow_runs: [run, { ...run, id: 13, conclusion: 'cancelled' }] };
    if (path.startsWith('pulls?')) return [];
    if (path.includes('/jobs?'))
      return { total_count: jobs.length, jobs: jobs.map((j) => ({ ...j, run_id: path.includes('/13/') ? 13 : 12 })) };
    logs++;
    return bad;
  });
  assert.equal(logs, 75);
  assert.equal(report.coverage.skippedLogs, 5);
  assert.equal(report.flakes.cancelled, 1);
  assert.equal(report.flakes.unknown, 80);
});

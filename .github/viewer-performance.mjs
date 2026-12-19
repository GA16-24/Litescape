import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compare, summarize } from '../web-dev/benchmark-report.mjs';

const repo = 'https://github.com/GA16-24/Litescape';
const commit = (sha) => `[${sha.slice(0, 8)}](${repo}/commit/${sha})`;
const format = (n) => n.toFixed(1);
const labels = {
  coldMs: 'Cold ms',
  warmMs: 'Warm ms',
  frameP50Ms: 'Frame p50 ms',
  frameP95Ms: 'Frame p95 ms',
  rssMiB: 'RSS MiB',
};

export function trend(reports, { sha, run, attempt, profile }) {
  assert.equal(reports.length, 3);
  assert.equal(new Set(reports.map((r) => r.revision)).size, 3, 'Need three distinct viewer revisions');
  for (const report of reports) {
    assert.equal(report.dirty, false, 'Use a clean checkout');
    assert.equal(report.inject, false, 'Injected measurements cannot enter history');
    assert.equal(report.harness, sha);
    assert.equal(report.fixture.profile, profile);
    assert.equal(report.samples.length, 3);
    assert.equal(report.environment.frames, 20, 'Expected the short orbit');
    report.summary = summarize(report.samples, report.environment.frames);
  }
  const latest = reports.at(-1);
  const comparisons = reports.slice(0, -1).map((base) => compare(base, latest));
  const { fixture, environment } = latest;
  const link = run ? `[Run ${run}, attempt ${attempt}](${repo}/actions/runs/${run}/attempts/${attempt})` : 'Local run';
  const lines = [
    `## Viewer performance · ${profile} · seed ${fixture.seed}`,
    '',
    `${link} · Benchmark and open textures ${commit(sha)} · ${environment.cpu} · Chromium ${environment.browser} · ${environment.gpu}`,
    '',
    'Medians of three trials per viewer commit, oldest first. Lower is better. Each orbit samples 20 intervals, so p95 is the second slowest.',
    '',
    `| Viewer | ${Object.values(labels).join(' | ')} | Run s |`,
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const { revision, summary, seconds } of reports) {
    const cells = Object.keys(labels).map((key) => format(summary[key].median));
    lines.push(`| ${commit(revision)} | ${cells.join(' | ')} | ${format(seconds)} |`);
  }
  lines.push(
    '',
    '### Latest viewer against each earlier revision',
    '',
    '| Baseline | Metric | Change | Baseline MAD / SD | Warning above | Advisory |',
    '| --- | --- | ---: | ---: | ---: | --- |',
  );
  const warnings = [];
  for (const [i, { revision, metrics }] of comparisons.entries()) {
    for (const [key, { changePct, limit, advisory }] of Object.entries(metrics)) {
      const { mad, sd } = reports[i].summary[key];
      lines.push(
        `| ${commit(revision)} | ${labels[key]} | ${format(changePct)}% | ${format(mad)} / ${format(sd)} | ${format(limit)} | ${advisory ? '**Investigate**' : '—'} |`,
      );
      if (advisory)
        warnings.push(
          `${profile} ${labels[key]} up ${format(changePct)}% at ${latest.revision.slice(0, 8)} vs ${revision.slice(0, 8)}`,
        );
    }
  }
  lines.push(
    '',
    `Advisory only. Repeat on the same setup and inspect the raw trials in the artifact. [Measurement guide](${repo}/blob/${sha}/docs/viewer-performance.md)`,
    '',
  );
  return { comparisons, warnings, markdown: lines.join('\n') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const { GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, GITHUB_STEP_SUMMARY: summary } = process.env;
  const sha = git('rev-parse', 'HEAD');
  const profile = process.argv[2] ?? 'city';
  const revisions = git('log', '--first-parent', '-3', '--format=%H', '--', 'src/client/resources/web')
    .split('\n')
    .reverse();
  assert.equal(revisions.length, 3, 'Fetch full history before measuring');
  assert(!git('status', '--porcelain'), 'Use a clean checkout');
  const reports = revisions.map((revision) => {
    const args = ['web-dev/benchmark.mjs', '--viewer', revision, '--profile', profile, '--runs', '3', '--short-orbit'];
    const report = JSON.parse(execFileSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] }));
    assert.equal(report.revision, revision);
    return report;
  });
  const provenance = { sha, profile, run, attempt, measuredAt: new Date().toISOString() };
  const { comparisons, warnings, markdown } = trend(reports, provenance);
  const dir = 'build/viewer-performance';
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/report.json`, JSON.stringify({ ...provenance, reports, comparisons, warnings }, null, 2));
  writeFileSync(`${dir}/summary.md`, markdown);
  if (summary) appendFileSync(summary, markdown);
  for (const warning of warnings) process.stdout.write(`::warning::${warning}%0ARepeat to confirm.\n`);
}

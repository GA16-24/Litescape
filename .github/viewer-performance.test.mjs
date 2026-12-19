import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { trend } from './viewer-performance.mjs';

const provenance = { sha: 'f'.repeat(40), profile: 'city', run: '1024', attempt: '2' };
function series() {
  return ['a', 'b', 'c'].map((letter) => ({
    version: 2,
    revision: letter.repeat(40),
    harness: provenance.sha,
    inject: false,
    dirty: false,
    fixture: { profile: 'city', seed: 12345, sha256: 'same' },
    environment: { frames: 20, gpu: 'test', browser: '151', cpu: 'test' },
    seconds: 30,
    samples: [980, 1000, 1020].map((coldMs) => ({ coldMs, warmMs: 700, intervals: Array(20).fill(16), rssMiB: 1200 })),
  }));
}

test('identical measurements have no warnings and the report links each commit and run attempt', () => {
  const reports = series();
  const { markdown, warnings } = trend(reports, provenance);
  assert.deepEqual(warnings, []);
  for (const { revision } of reports) assert(markdown.includes(`/commit/${revision}`));
  assert(markdown.includes(`/commit/${provenance.sha}`));
  assert.match(markdown, /runs\/1024\/attempts\/2/);
  assert.match(markdown, /20 intervals/);
  assert.match(markdown, /20\.0 \/ 20\.0/);
});

test('the newest viewer is compared to both earlier builds using the raw samples', () => {
  const reports = series();
  for (const sample of reports[1].samples) sample.coldMs += 100;
  for (const sample of reports[2].samples) {
    sample.coldMs += 200;
    sample.intervals.splice(0, 2, 250, 250);
  }
  reports[2].summary = {};
  const { warnings, comparisons, markdown } = trend(reports, provenance);
  assert.equal(warnings.length, 3);
  assert.equal(comparisons[0].metrics.coldMs.advisory, true);
  assert.equal(comparisons[1].metrics.coldMs.advisory, false);
  assert.match(warnings.join('\n'), /Frame p95 ms .*cccccccc vs bbbbbbbb/);
  assert.match(markdown, /Investigate/);
});

test('incompatible, dirty, injected or incomplete reports cannot produce a trend', () => {
  for (const change of [
    { dirty: true },
    { inject: true },
    { version: 1 },
    { harness: 'other' },
    { samples: [] },
    { fixture: { profile: 'city', sha256: 'different' } },
    { environment: { frames: 20, gpu: 'different' } },
  ]) {
    for (const index of [0, 2]) {
      const reports = series();
      Object.assign(reports[index], change);
      assert.throws(() => trend(reports, provenance));
    }
  }
  const reports = series();
  assert.throws(() => trend([reports[0], reports[0], reports[2]], provenance), /distinct/);
  for (const report of reports) report.environment.frames = 120;
  assert.throws(() => trend(reports, provenance), /short orbit/);
});

test('the schedule skips unchanged inputs only after a successful scheduled run on main', () => {
  const workflow = readFileSync(new URL('./workflows/viewer-performance.yml', import.meta.url), 'utf8');
  const step = workflow.split('run: |\n')[1].split('\n      - uses:')[0];
  const decide = (previous, result) =>
    execFileSync(
      'bash',
      [
        '-ec',
        `
    gh() {
      [[ "$2" == *'branch=main&event=schedule&status=success'* ]] || exit 1
      echo "${previous}"
    }
    git() {
      [[ "$*" == 'diff --quiet abc HEAD -- src/client/resources/web open-look '* ]] || exit 1
      return ${result}
    }
    GITHUB_OUTPUT=$(mktemp)
    trap 'rm -f "$GITHUB_OUTPUT"' EXIT
    GITHUB_STEP_SUMMARY=/dev/null
    ${step}
    cat "$GITHUB_OUTPUT"
  `,
      ],
      { encoding: 'utf8' },
    );
  assert.equal(decide('', 0), '');
  assert.match(decide('abc', 0), /skip=true/);
  assert.equal(decide('abc', 1), '');
  assert.equal(decide('abc', 128), '');
});

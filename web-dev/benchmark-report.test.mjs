import assert from 'node:assert/strict';
import test from 'node:test';
import { baselineSummary, compare, summarize } from './benchmark-report.mjs';

function report(loads, frame = 16, rssMiB = 1000) {
  const samples = loads.map((coldMs) => ({ coldMs, warmMs: coldMs / 2, rssMiB, intervals: Array(20).fill(frame) }));
  return {
    version: 1,
    fixture: { sha256: 'city' },
    environment: { gpu: 'test', frames: 20 },
    inject: false,
    samples,
    summary: summarize(samples, 20),
  };
}

test('summarizes trials separately so a single stall cannot dominate a run', () => {
  const { samples } = report([1100, 900, 1000, 5000]);
  for (const sample of samples) sample.intervals.splice(0, 2, 100, 25);
  const summary = summarize(samples, 20);
  assert.equal(summary.coldMs.median, 1050);
  assert.equal(summary.coldMs.mad, 100);
  assert.equal(summary.coldMs.max, 5000);
  assert.equal(summary.frameP50Ms.median, 16);
  assert.equal(summary.frameP95Ms.median, 25);
});

test('compares raw baseline trials using relative, absolute and noise floors', () => {
  const reference = report([990, 1000, 1010]);
  delete reference.summary;
  const { metrics } = compare(reference, report([1150, 1150, 1150], 18, 1050));
  assert.equal(metrics.coldMs.limit, 1150);
  assert.equal(metrics.warmMs.limit, 600);
  assert(Object.values(metrics).every((m) => !m.advisory));
  const slower = report([1250, 1300, 1350], 40, 1200);
  assert(Object.values(compare(reference, slower).metrics).every((m) => m.advisory));
  assert.equal(compare(report([800, 1000, 1200]), slower).metrics.coldMs.advisory, false);
});

test('baseline validation rejects JSON primitives before running trials', () => {
  const good = report([1000, 1100, 1000]);
  const options = { version: 1, fixture: good.fixture, frames: 20 };
  for (const value of [null, false, 0, '', true, []])
    assert.throws(() => baselineSummary(value, options), /Invalid baseline report/);
  assert.deepEqual(baselineSummary(good, options), good.summary);
});

test('refuses mismatched, injected and incomplete baselines', () => {
  const good = report([1000, 1100, 1000]);
  for (const change of [{ fixture: {} }, { environment: {} }, { version: 0 }, { inject: true }, { samples: [] }])
    assert.throws(() => compare({ ...good, ...change }, good));
  const bad = structuredClone(good);
  bad.samples[0].intervals[0] = null;
  assert.throws(() => compare(bad, good), /Invalid measurement/);
  bad.samples[0].intervals.shift();
  assert.throws(() => compare(bad, good), /Incomplete orbit/);
});

test('frame noise includes refresh steps even when three of five trials match', () => {
  const loads = Array(5).fill(1000);
  const reference = report(loads, 100);
  reference.samples[0].intervals.fill(70);
  reference.samples[4].intervals.fill(130);
  const { frameP95Ms } = summarize(reference.samples, 20);
  assert.equal(frameP95Ms.mad, 0);
  assert.equal(frameP95Ms.sd, Math.sqrt(450));
  assert.equal(compare(reference, report(loads, 141)).metrics.frameP95Ms.advisory, false);
  assert.equal(compare(reference, report(loads, 250)).metrics.frameP95Ms.advisory, true);
});

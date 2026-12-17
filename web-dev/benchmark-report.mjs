import assert from 'node:assert/strict';

// Minimum relative and absolute increases worth investigating, in each metric's units.
const budgets = {
  coldMs: [0.15, 100],
  warmMs: [0.15, 100],
  frameP50Ms: [0.15, 3],
  frameP95Ms: [0.2, 5],
  rssMiB: [0.1, 64],
};

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function summarize(samples, frames) {
  assert(Array.isArray(samples) && samples.length >= 3, 'Need at least three trials');
  const rows = samples.map(({ coldMs, warmMs, intervals, rssMiB }) => {
    assert(Array.isArray(intervals) && intervals.length === frames, 'Incomplete orbit');
    assert(
      [coldMs, warmMs, rssMiB, ...intervals].every((n) => Number.isFinite(n) && n > 0),
      'Invalid measurement',
    );
    const frameP95Ms = intervals.toSorted((a, b) => a - b)[Math.ceil(frames * 0.95) - 1];
    return { coldMs, warmMs, frameP50Ms: median(intervals), frameP95Ms, rssMiB };
  });
  const summary = {};
  for (const key of Object.keys(budgets)) {
    const values = rows.map((row) => row[key]);
    const center = median(values);
    const mad = median(values.map((n) => Math.abs(n - center)));
    const mean = values.reduce((a, b) => a + b) / values.length;
    const sd = Math.sqrt(values.reduce((sum, n) => sum + (n - mean) ** 2, 0) / (values.length - 1));
    summary[key] = { median: center, mad, sd, min: Math.min(...values), max: Math.max(...values) };
  }
  return summary;
}

export function baselineSummary(reference, { version, fixture, frames }) {
  assert(reference && typeof reference === 'object' && !Array.isArray(reference), 'Invalid baseline report');
  assert.equal(reference.inject, false, 'Cannot use an injected run as a baseline');
  assert.equal(reference.version, version, 'Different version, measure a new baseline');
  assert.deepEqual(reference.fixture, fixture, 'Different fixture, measure a new baseline');
  assert.equal(reference.environment?.frames, frames, 'Different orbit, measure a new baseline');
  return summarize(reference.samples, frames);
}

export function compare(reference, report) {
  const before = baselineSummary(reference, { ...report, frames: report.environment.frames });
  assert.deepEqual(reference.environment, report.environment, 'Different environment, measure a new baseline');
  const metrics = {};
  for (const [key, [relative, absolute]] of Object.entries(budgets)) {
    const { median, mad, sd } = before[key];
    // Frame times can cluster on several refresh intervals, giving a zero MAD even with large swings.
    const noise = key.startsWith('frame') ? Math.max(sd, mad) : mad;
    const limit = median + Math.max(median * relative, absolute, 3 * noise);
    const value = report.summary[key].median;
    metrics[key] = { baseline: median, changePct: 100 * (value / median - 1), limit, advisory: value > limit };
  }
  return { revision: reference.revision, dirty: reference.dirty, metrics };
}

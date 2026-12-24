import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fixture } from '../journeys/farm/fixtures.mjs';
import { measure, report, schedule, variation } from '../journeys/farm/report.mjs';

const read = (file) =>
  readFileSync(new URL(`../journeys/farm/${file}.jsonl`, import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
const baseline = read('baseline');

function example(scenario = 'redstone', seed = 665) {
  return structuredClone(baseline.find((row) => row.scenario === scenario && row.seed === seed));
}

test('the hosted baseline separates repeated output and cap saturation from a noisy yield alert', () => {
  const { markdown, failed } = report(baseline, true);
  assert(failed);
  assert.match(markdown, /gained 5 ingots \(360\.0\/h\)/);
  assert.match(markdown, /Global cap reached/);
  assert.match(markdown, /Investigate divergence/);
  const cap = example('cap');
  cap.normal.observations.atCap = 0;
  assert.equal(measure(cap).status, 'Inconclusive control');
  const furnace = example('long');
  furnace.farm.smelting.smelted--;
  assert.equal(measure(furnace).status, 'Mismatch');
});

test('the desktop job has the matched AFK position, two identical furnace builds and only one dimension', () => {
  assert.deepEqual(fixture('hostile').job.afk, [4, 99, 12]);
  assert.deepEqual(fixture('near').job.afk, [44, 99, 12]);
  const { id, ticks, ...short } = fixture('short').job;
  assert.deepEqual({ ...short, id: 'long', ticks: 2100 }, fixture('long').job);
  assert.equal(fixture('portal').job.dimension, 'minecraft:overworld');
  assert(!Object.hasOwn(fixture('iron').job, 'entities'));
});

test('one-shot rate uses game ticks and preserves signed idle deltas', () => {
  const sample = example();
  const { rates, status, costs } = measure(sample);
  assert.equal(status, 'Startup only');
  assert.deepEqual(rates, [360, 360]);
  assert(costs.every((x) => x < 0));
  assert(!report([sample], false).failed);
  sample.farm.items = [];
  assert(report([sample], false).failed);
  sample.normal.items = {};
  assert.throws(() => measure(sample), /Reference harvest/);
});

test('missing seeds, controls and invalid windows cannot silently succeed', () => {
  const full = schedule(true).map(([id, seed]) => example(id, seed));
  for (const pair of full)
    if (pair.scenario === 'hostile') pair.farm.items = Object.entries(pair.normal.items).map(([id, n]) => [id, id, n]);
  assert(!report(full, true).failed);
  assert.throws(() => report(full.slice(1), true));
  const bad = structuredClone(full);
  bad.at(-1).seed = 665;
  assert.throws(() => report(bad, true), /Missing/);
  for (const overrides of [{ ticks: 1 }, { msBase: null }, { state: 'error' }, { id: 'unrelated' }]) {
    const sample = example();
    Object.assign(sample.farm, overrides);
    assert.throws(() => measure(sample));
  }
  const near = example('near');
  near.farm.observations.monsters = 1;
  assert.equal(measure(near).status, 'Mismatch');
});

test('missing inputs never count as matched zero yields', () => {
  for (const id of ['iron', 'portal']) {
    const sample = example(id);
    assert.match(measure(sample).status, /Unsupported/);
    assert.equal(measure(sample).rates, null);
    assert.equal(measure(sample).matched, false);
    sample.normal.observations = {};
    assert.equal(measure(sample).status, 'Inconclusive control');
  }
});

test('extra stand-in time in the repeat cannot be pooled with matched windows', () => {
  const repeat = read('repeat');
  const results = [...baseline.filter((r) => r.scenario !== 'hostile'), ...repeat];
  const { markdown, failed } = report(results, true);
  assert(failed);
  assert.match(markdown, /Unmatched AFK window/);
  assert.match(markdown, /2 of 3 drop trials matched/);
  const last = repeat.find((pair) => pair.seed === 667);
  assert.equal(measure(last).rates, null);
  assert.equal(measure(last).matched, false);
  assert.equal(last.farm.observations.playerTicks, 2406);
  assert.equal(last.normal.observations.playerTicks, 2400);
  assert.equal(last.farm.items.length, 5);
  assert.doesNotMatch(markdown, /1320\.0|2040\.0/);
  assert.doesNotMatch(markdown, /95% margin/);
});

test('the same mean gap can fall inside or outside the observed spread', () => {
  const narrow = variation([2, 2, 2]);
  const wide = variation([0, 2, 4]);
  assert.equal(narrow.delta, wide.delta);
  assert.equal(wide.sd, 2);
  assert(narrow.delta > narrow.margin);
  assert(wide.delta < wide.margin);
  const full = schedule(true).map(([id, seed]) => example(id, seed));
  for (const pair of full) if (pair.scenario === 'hostile') pair.farm.items = [];
  assert(report(full, true).failed);
});

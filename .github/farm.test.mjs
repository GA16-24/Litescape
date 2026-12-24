import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture } from '../journeys/farm/fixtures.mjs';
import { measure, report, schedule, variation } from '../journeys/farm/report.mjs';

// Synthetic data exercises the classifier only.
function example(scenario = 'redstone', seed = 665) {
  const {
    job: { ticks, afk },
  } = fixture(scenario, seed);
  const timing = { ticks, msTick: 1, msBase: 2 };
  const sample = {
    scenario,
    seed,
    farm: { ...timing, id: scenario, state: 'done', afk: Boolean(afk), target: ticks, items: [], observations: {} },
    normal: { ...timing, items: {}, observations: {} },
  };
  const { farm, normal } = sample;
  if (scenario === 'redstone') {
    farm.items = [['minecraft:pumpkin', 'Pumpkin', 1]];
    normal.items = { 'minecraft:pumpkin': 1 };
  } else if (scenario === 'short' || scenario === 'long') {
    const count = scenario === 'short' ? 2 : 6;
    farm.items = [['minecraft:iron_ingot', 'Ingot', count]];
    farm.smelting = { smelted: count };
    normal.items = { 'minecraft:iron_ingot': count };
  } else if (afk) {
    const monsters = scenario === 'near' ? 0 : 3;
    farm.observations = { cap: 4, monsters, atCap: scenario === 'cap' ? 1 : 0, playerTicks: 0 };
    normal.observations = { ...farm.observations, playerTicks: ticks };
    if (monsters) {
      farm.items = [['minecraft:bone', 'Bone', 1]];
      normal.items = { 'minecraft:bone': 1 };
    }
  } else if (scenario === 'iron') {
    farm.observations = { villagers: 0, golems: 0 };
    normal.observations = { villagers: 3, sleeping: 3, golems: 1 };
  } else normal.observations = { cold: true, receiverTicking: 1, itemAge: 2 };
  return sample;
}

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
  assert.deepEqual(costs, [-1, -1]);
  sample.farm.items = [];
  assert(report([sample], false).failed);
  sample.normal.items = {};
  assert.throws(() => measure(sample), /Reference harvest/);
});
test('missing seeds, controls and invalid windows cannot silently succeed', () => {
  const full = schedule(true).map(([id, seed]) => example(id, seed));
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
    sample.normal.observations = {};
    assert.equal(measure(sample).status, 'Inconclusive control');
  }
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

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { fixture } from './fixtures.mjs';

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const fmt = (x) => x.toFixed(1);
const perHour = (n, ticks) => (n * 72000) / ticks;
const total = (items) => Object.values(items).reduce((sum, n) => sum + n, 0);

export function schedule(full) {
  const pairs = [['redstone', 665]];
  if (full) {
    pairs.push(['short', 665], ['long', 665], ['near', 665], ['cap', 665], ['portal', 665]);
    for (const seed of [665, 666, 667]) pairs.push(['iron', seed], ['hostile', seed]);
    pairs.push(['hostile', 668]);
  }
  return pairs;
}

export function measure({ scenario, seed, farm, normal }) {
  const { job } = fixture(scenario, seed);
  assert.equal(farm.id, scenario);
  assert.equal(farm.state, 'done');
  assert.equal(farm.target, job.ticks);
  assert.equal(farm.afk, Boolean(job.afk));
  for (const side of [farm, normal]) {
    assert.equal(side.ticks, job.ticks);
    assert(Number.isFinite(side.msBase) && side.msBase >= 0 && Number.isFinite(side.msTick) && side.msTick >= 0);
  }
  const items = Object.fromEntries(farm.items.map(([key, , count]) => [key, count]));
  assert.equal(Object.keys(items).length, farm.items.length);
  for (const output of [items, normal.items]) {
    assert(output && typeof output === 'object' && !Array.isArray(output));
    for (const n of Object.values(output)) assert(Number.isSafeInteger(n) && n > 0);
  }
  const counts = [total(items), total(normal.items)];
  const costs = [farm, normal].map((side) => side.msTick - side.msBase);
  const a = farm.observations;
  const b = normal.observations;
  let status;
  switch (scenario) {
    case 'redstone':
      assert.deepEqual(normal.items, { 'minecraft:pumpkin': 1 }, 'Reference harvest failed');
      status = isDeepStrictEqual(items, normal.items) ? 'Startup only' : 'Mismatch';
      break;
    case 'short':
    case 'long':
      assert.deepEqual(Object.keys(normal.items), ['minecraft:iron_ingot']);
      assert.equal(
        normal.items['minecraft:iron_ingot'],
        scenario === 'short' ? 5 : 10,
        'Reference changed since the 26.3 baseline',
      );
      status =
        isDeepStrictEqual(items, normal.items) && farm.smelting?.smelted === total(items)
          ? 'Repeated deliveries'
          : 'Mismatch';
      break;
    case 'cap':
    case 'near':
    case 'hostile':
      for (const side of [a, b]) {
        assert(side.cap > 0 && Number.isInteger(side.monsters) && Number.isInteger(side.atCap), 'No spawn sample');
      }
      // One setup tick before collection. End-tick ages in older captures miss removal and cannot establish a match.
      if (a.presenceTicks !== job.ticks + 1 || b.presenceTicks !== job.ticks + 1) {
        status = 'Unmatched AFK window';
      } else if (
        [a, b].some((side) => 'warmupTicks' in side || 'readyAtJoin' in side) &&
        ![a, b].every(
          (side) => side.readyAtJoin === true && Number.isInteger(side.warmupTicks) && side.warmupTicks >= 0,
        )
      ) {
        status = 'Unmatched AFK readiness';
      } else if (scenario === 'cap') {
        status =
          b.atCap === 0
            ? 'Inconclusive control'
            : a.atCap > 0 && a.cap === b.cap
              ? 'Global cap reached'
              : 'Investigate cap';
      } else if (scenario === 'near') {
        assert(b.monsters === 0 && counts[1] === 0, 'Near control contaminated');
        status = a.monsters === 0 && counts[0] === 0 ? 'Spawning suppressed' : 'Mismatch';
      } else {
        assert(b.monsters > 0, 'No natural reference spawns');
        status = a.monsters > 0 && a.cap === b.cap ? 'Spawning observed' : 'Mismatch';
      }
      break;
    case 'iron':
      assert.equal(a.villagers, 0, 'Reassess entity support');
      assert.equal(a.golems, 0);
      status =
        b.villagers === 3 && b.sleeping === 3 && b.golems > 0 ? 'Unsupported (villagers)' : 'Inconclusive control';
      break;
    case 'portal':
      assert(Number.isInteger(a.receiverTicking), 'Missing portal observation');
      status = b.cold && b.receiverTicking && b.receiverAge > 1 ? 'Unsupported (receiver)' : 'Inconclusive control';
      break;
    default:
      throw new Error('Unknown fixture');
  }
  const matched = !['iron', 'portal'].includes(scenario) && !status.startsWith('Unmatched');
  return {
    scenario,
    seed,
    status,
    costs,
    presence: job.afk
      ? [a.presenceTicks, b.presenceTicks].map((n) => (Number.isInteger(n) ? n - job.ticks : 'unknown'))
      : null,
    matched,
    rates: matched && scenario !== 'cap' ? counts.map((n) => perHour(n, job.ticks)) : null,
  };
}

export function variation(deltas) {
  const n = deltas.length;
  assert(n === 3 || n === 4);
  const delta = mean(deltas);
  const sd = Math.sqrt(deltas.reduce((sum, d) => sum + (d - delta) ** 2, 0) / (n - 1));
  // Two-sided 95% paired t interval, two or three degrees of freedom. A screen, not equivalence.
  return { delta, sd, margin: ((n === 3 ? 4.303 : 3.182) * sd) / Math.sqrt(n) };
}

export function report(results, full) {
  const pairs = schedule(full);
  assert.equal(results.length, pairs.length);
  const rows = pairs.map(([scenario, seed]) => {
    const pair = results.find((r) => r.scenario === scenario && r.seed === seed);
    assert(pair, `Missing ${scenario} ${seed}`);
    try {
      return measure(pair);
    } catch (error) {
      throw new Error(`${scenario} (seed ${seed}): ${error.message}`, { cause: error });
    }
  });
  const lines = [
    '## Farm comparison • Minecraft 26.3',
    '',
    'Items per game hour are window averages. Signed MSPT changes use separate idle samples. Sprint and normal costs are incomparable.',
    '',
    '| Fixture | Seed | Outcome | Setup ticks (Farm / normal) | Farm/h | Normal/h | Sprint Δ MSPT | Normal Δ MSPT |',
    '| --- | ---: | --- | --- | ---: | ---: | ---: | ---: |',
  ];
  let failed = false;
  for (const { scenario, seed, status, rates, costs, matched, presence } of rows) {
    if (
      (!matched && !status.startsWith('Unsupported')) ||
      status === 'Mismatch' ||
      status.startsWith('Inconclusive') ||
      status === 'Investigate cap'
    )
      failed = true;
    lines.push(
      `| ${scenario} | ${seed} | ${status} | ${presence ? presence.join(' / ') : '—'} | ${rates ? rates.map(fmt).join(' | ') : '— | —'} | ${costs.map((n) => n.toFixed(3)).join(' | ')} |`,
    );
  }
  if (full) {
    const [short, long] = ['short', 'long'].map((id) => results.find((r) => r.scenario === id));
    const period = long.normal.ticks - short.normal.ticks;
    const gain = long.normal.items['minecraft:iron_ingot'] - short.normal.items['minecraft:iron_ingot'];
    const delivered = (sample) => sample.farm.items.find(([id]) => id === 'minecraft:iron_ingot')?.[2] ?? 0;
    const farmGain = delivered(long) - delivered(short);
    assert(gain > 1, 'Reference stopped after startup');
    lines.push(
      '',
      `Between windows (\`${period}\` ticks), Farm Test gained ${farmGain} ingots (${fmt(perHour(farmGain, period))}/h) and normal gained ${gain} (${fmt(perHour(gain, period))}/h).`,
    );
    const hostile = rows.filter((r) => r.scenario === 'hostile');
    const matched = hostile.filter((row) => row.matched && row.status === 'Spawning observed');
    lines.push('', `Hostile yield is inconclusive. ${matched.length} of ${hostile.length} drop trials matched.`);
    if (matched.length < 3 || hostile.some((row) => row.status === 'Mismatch')) {
      lines.push('', 'Three matched AFK windows are required. Check player ticks and spawning before comparing rates.');
      return { rows, failed: true, markdown: lines.join('\n') };
    }
    const { delta, sd, margin } = variation(matched.map(({ rates: [a, b] }) => a - b));
    const empty = [0, 1].some((i) => matched.every((r) => r.rates[i] === 0));
    const verdict = empty
      ? 'Inconclusive delivery'
      : Math.abs(delta) > margin
        ? 'Investigate divergence'
        : 'Inconclusive precision';
    lines.push(
      '',
      `Hostile drops across ${matched.length} matched seeds. Farm minus normal ${fmt(delta)} items/h, sample SD ${fmt(sd)}, 95% margin ±${fmt(margin)}. **${verdict}**. Repeat before attributing a bug.`,
    );
    failed ||= empty || Math.abs(delta) > margin;
  }
  return { rows, failed, markdown: `${lines.join('\n')}\n` };
}

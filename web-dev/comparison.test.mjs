import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparisonPage } from '../src/client/resources/web/comparison.js';
import { compareSchematics } from '../src/client/resources/web/schematic-diff.js';
import { fromDense } from '../src/client/resources/web/sections.js';

function schematic(ids, origin = [-3, 2, 5]) {
  const size = [ids.length, 1, 1];
  const repeater = (delay) => ({ id: 'minecraft:repeater', properties: { delay } });
  const palette = [
    { id: 'minecraft:air' },
    { id: 'minecraft:stone' },
    { id: 'minecraft:dirt' },
    repeater('1'),
    repeater('4'),
  ];
  return { origin, palette, blocks: fromDense(size, Uint16Array.from(ids)) };
}

function page(before, after, limit) {
  const result = compareSchematics(before, after, { limit });
  return comparisonPage({ origin: after.origin, result: JSON.parse(JSON.stringify(result)) });
}

test('an equal-inventory swap shows both saved XYZ and both camera targets', () => {
  const { changes, total } = page(schematic([1, 2]), schematic([2, 1]));
  assert.equal(total, 2);
  assert.deepEqual(
    changes.map((c) => [c.kind, c.xyz, c.local, c.before.id, c.after.id]),
    [
      ['changed', [-3, 2, 5], [0, 0, 0], 'minecraft:stone', 'minecraft:dirt'],
      ['changed', [-2, 2, 5], [1, 0, 0], 'minecraft:dirt', 'minecraft:stone'],
    ],
  );
});

test('the saved repeater delay survives the trip to the viewer', () => {
  const { changes } = page(schematic([3]), schematic([4]));
  assert.equal(changes.length, 1);
  assert.equal(changes[0].kind, 'state');
  assert.equal(changes[0].before.properties.delay, '1');
  assert.equal(changes[0].after.properties.delay, '4');
});

test('removals beyond the candidate keep their camera targets and air sides', () => {
  const { changes } = page(schematic([1]), schematic([1], [97, 2, 5]));
  assert.deepEqual(
    changes.map((c) => [c.kind, c.local, c.before === null, c.after === null]),
    [
      ['removed', [-100, 0, 0], false, true],
      ['added', [0, 0, 0], true, false],
    ],
  );
});

test('only a complete zero total reports equality, even when no markers are returned', () => {
  const a = schematic([1]);
  assert.ok(page(a, a).equal);
  assert.equal(page({ ...a, incomplete: true }, a).equal, false);
  const limited = page(a, schematic([2]), 0);
  assert.ok(limited.limited);
  assert.equal(limited.total, 1);
  assert.equal(limited.equal, false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareSchematics } from '../src/client/resources/web/schematic-diff.js';
import { fromDense, sections, set } from '../src/client/resources/web/sections.js';

const air = { id: 'minecraft:air' };
const stone = { id: 'minecraft:stone', properties: {} };
const dirt = { id: 'minecraft:dirt', properties: {} };
const line = (indices, palette = [air, stone, dirt], origin = [0, 0, 0]) => ({
  blocks: fromDense([indices.length, 1, 1], indices),
  palette,
  origin,
});

test('swapping stone and dirt preserves quantities but changes two positions', () => {
  const before = line([1, 2]);
  const after = line([2, 1]);
  const originals = structuredClone([before, after]);
  assert.deepEqual(compareSchematics(before, after), {
    version: 1,
    complete: true,
    reasons: [],
    totals: { added: 0, removed: 0, changed: 2, state: 0 },
    changes: [
      { x: 0, y: 0, z: 0, kind: 'changed', before: stone, after: dirt },
      { x: 1, y: 0, z: 0, kind: 'changed', before: dirt, after: stone },
    ],
    truncated: false,
  });
  assert.deepEqual([before, after], originals);
});

test('a repeater delay edit has one state change and retains both sets of properties', () => {
  const before = { Name: 'minecraft:repeater', Properties: { facing: 'north', delay: '1' } };
  const after = { id: 'minecraft:repeater', properties: { delay: '4', facing: 'north' } };
  const diff = compareSchematics(line([1], [air, before]), line([1], [air, after]));
  assert.deepEqual(diff.totals, { added: 0, removed: 0, changed: 0, state: 1 });
  assert.deepEqual(diff.changes, [
    { x: 0, y: 0, z: 0, kind: 'state', before: { id: after.id, properties: before.Properties }, after },
  ]);
});

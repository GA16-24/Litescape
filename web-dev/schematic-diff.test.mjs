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

test('palette order, property order, tag casing, default namespace and empty cells normalize', () => {
  const a = line([1, 2, 0, 0, 0], [air, { Name: 'lever', Properties: { powered: 'true', face: 'floor' } }, stone]);
  const b = line(
    [2, 1, 3, 4, 5],
    [
      air,
      { Name: 'stone' },
      { id: 'minecraft:lever', properties: { face: 'floor', powered: 'true' } },
      { Name: 'minecraft:cave_air' },
      { id: 'void_air' },
      { id: 'structure_void' },
    ],
  );
  const result = compareSchematics(a, b);
  assert.equal(result.complete, true);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.totals, { added: 0, removed: 0, changed: 0, state: 0 });
});

test('align saved coordinates, including cells outside the opposite box', () => {
  const a = line([1, 2, 1], undefined, [-2, -16, 17]);
  const b = line([2, 2, 1], undefined, [-1, -16, 17]);
  const result = compareSchematics(a, b);
  assert.deepEqual(result.changes, [
    { x: -2, y: -16, z: 17, kind: 'removed', before: stone, after: null },
    { x: 0, y: -16, z: 17, kind: 'changed', before: stone, after: dirt },
    { x: 1, y: -16, z: 17, kind: 'added', before: null, after: stone },
  ]);
  assert.deepEqual(result.totals, { added: 1, removed: 1, changed: 1, state: 0 });
});

test('a billion-cell box and a distant copy only need their occupied sections', () => {
  const blocks = sections([1024, 1024, 1024], 2);
  set(blocks, 1023, 1023, 1023, 2);
  set(blocks, 0, 0, 0, 1);
  const a = { blocks, palette: [air, stone, dirt], origin: [-2_000_000_000, 0, 0] };
  const b = { ...a, origin: [2_000_000_000, 0, 0] };
  const result = compareSchematics(a, b);
  assert.deepEqual(result.totals, { added: 2, removed: 2, changed: 0, state: 0 });
  assert.deepEqual(
    result.changes.map((c) => c.x),
    [-2_000_000_000, -1_999_998_977, 2_000_000_000, 2_000_001_023],
  );
});

test('pages are bounded, repeatable and keep full totals including later additions', () => {
  const a = line(new Uint16Array(10_001).fill(1));
  const b = line([2, 0, 0, 2], undefined, [9999, 0, 0]);
  const first = compareSchematics(a, b, { limit: 10 ** 9 });
  assert.equal(first.complete, true);
  assert.equal(first.truncated, true);
  assert.equal(first.changes.length, 10_000);
  assert.deepEqual(first.totals, { added: 1, removed: 10_000, changed: 1, state: 0 });
  const last = compareSchematics(a, b, { offset: first.changes.length, limit: 2 });
  assert.deepEqual(last.totals, first.totals);
  assert.deepEqual(
    last.changes.map((c) => c.x),
    [10_000, 10_002],
  );
  assert.equal(last.truncated, false);
  assert.deepEqual(compareSchematics(a, b, { offset: 9999, limit: 2 }).changes, [
    first.changes.at(-1),
    last.changes[0],
  ]);
  const counts = compareSchematics(a, b, { limit: 0 });
  assert.deepEqual(counts.totals, first.totals);
  assert.equal(counts.truncated, true);
  assert.deepEqual(counts.changes, []);
});

test('unsupported or missing data can never prove equality', () => {
  const a = line([1]);
  for (const [input, reason] of [
    [{ ...a, origin: null }, 'origin'],
    [{ ...a, origin: [0, 0, 0.5] }, 'origin'],
    [{ ...a, palettes: 2 }, 'multiple-palettes'],
    [{ ...a, incomplete: true }, 'incomplete'],
    [{ ...a, blocks: { ...a.blocks, data: new Uint16Array(0) } }, 'incomplete'],
    [{ ...a, blocks: { ...a.blocks, at: Int32Array.of(-1) } }, 'incomplete'],
    [{ ...a, blocks: null }, 'incomplete'],
    [line([3]), 'unknown-state'],
    [line([1], [stone, dirt]), 'unknown-state'],
    [line([1], [air, { n: 'minecraft:stone' }]), 'unknown-state'],
    [line([1], [air, { id: 'minecraft:lever', properties: { powered: true } }]), 'unknown-state'],
  ]) {
    const result = compareSchematics(input, input);
    assert.equal(result.complete, false);
    assert.deepEqual(result.reasons, [reason]);
    assert.deepEqual(result.changes, []);
  }
  const partial = compareSchematics(line([1, 3]), line([2, 1]));
  assert.equal(partial.complete, false);
  assert.deepEqual(partial.totals, { added: 0, removed: 0, changed: 1, state: 0 });
});

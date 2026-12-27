import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { dbl, nbt, overlap, pack, short } from '../desktop/nbt-fixture.mjs';
import { DAMAGED, parse, readLitematic } from '../src/client/resources/web/schematic.js';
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
    [line([1], [air, { ...stone, properties: new Uint8Array() }]), 'unknown-state'],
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

const structure = (palette, state, pos = [0, 0, 0]) =>
  parse(gunzipSync(nbt({ size: [1, 1, 1], palette, blocks: [{ pos, state }] })));
const litematic = (palette, state) =>
  parse(
    gunzipSync(
      nbt({
        Regions: {
          one: {
            Position: { x: 0, y: 0, z: 0 },
            Size: { x: 1, y: 1, z: 1 },
            BlockStatePalette: palette,
            BlockStates: pack([state], 2),
          },
        },
      }),
    ),
  );

test('a malformed entry cannot borrow a valid palette key in either order or format', () => {
  const valid = { Name: 'minecraft:repeater', Properties: { delay: '1' } };
  const literal = { Name: 'minecraft:repeater[delay=1]' };
  for (const read of [structure, litematic]) {
    const reference = read([valid], 0);
    for (const input of [
      read([valid, literal], 1),
      read([literal, valid], 0),
      read(
        [
          { Name: 'mod:a', Properties: { a: '1,b=2' } },
          { Name: 'mod:a', Properties: { a: '1', b: '2' } },
        ],
        1,
      ),
    ]) {
      assert.equal(compareSchematics(input, reference).complete, false);
      assert.equal(compareSchematics(input, input).complete, false);
    }
  }
});

test('conflicting aliases cannot hide an unknown state before or after parsing', () => {
  for (const state of [
    { ...stone, Name: 'minecraft:dirt' },
    { ...stone, Properties: { facing: 'north' } },
  ]) {
    for (const input of [line([1], [air, state]), structure([state], 0), litematic([state], 0)]) {
      assert.equal(compareSchematics(input, line([1])).complete, false);
    }
  }
});

test('overlapping empty states preserve the earlier log and the original stored palette', () => {
  const base = parse(gunzipSync(overlap({ cap: 'minecraft:air' })));
  for (const cap of ['air', 'minecraft:cave_air', 'void_air', 'minecraft:structure_void']) {
    const raw = readLitematic(gunzipSync(overlap({ cap })), undefined, true);
    assert.equal(raw.regions.cap.BlockStatePalette[0].Name, cap);
    assert.equal(raw.palette[3].Name, cap);
    assert.deepEqual(raw.storedCounts, [0, 1, 1, 1]);
    const result = compareSchematics(base, raw);
    assert.equal(result.complete, true);
    assert.deepEqual(result.changes, []);
  }
});

test('structure positions and state indices cannot wrap into valid Int32 slots', () => {
  for (const n of [2 ** 32, -(2 ** 32)]) {
    assert.throws(() => structure([stone], 0, dbl(n, 0, 0)), { message: DAMAGED });
    assert.throws(() => structure([stone], dbl(n)[0]), { message: DAMAGED });
  }
});

test('Sponge dimensions accept signed shorts without wrapping wider numbers', () => {
  for (const Version of [2, 3]) {
    const sponge = (Width, n = 1) => {
      const Palette = { 'minecraft:stone': 0 };
      const Data = Buffer.alloc(n);
      return parse(
        gunzipSync(
          nbt({
            Version,
            Width,
            Height: 1,
            Length: 1,
            ...(Version === 2 ? { Palette, BlockData: Data } : { Blocks: { Palette, Data } }),
          }),
        ),
      );
    };
    for (const n of [65537, -65535]) assert.throws(() => sponge(n), { message: DAMAGED });
    const wide = sponge(short(-1), 65535);
    assert.deepEqual(wide.size, [65535, 1, 1]);
    assert.equal(compareSchematics(wide, sponge(65535, 65535)).complete, true);
  }
});

test('structure palette precedence is for display only when declarations conflict or are malformed', () => {
  const read = (tags, blocks = [{ pos: [0, 0, 0], state: 0 }]) =>
    parse(gunzipSync(nbt({ size: [1, 1, 1], ...tags, blocks })));
  const palette = [stone];
  const palettes = [[dirt]];
  const reference = read({ palette: [dirt] });
  const single = compareSchematics(reference, read({ palettes }));
  assert.equal(single.complete, true);
  assert.deepEqual(single.changes, []);
  for (const tags of [
    { palette, palettes },
    { palettes, palette },
    { palette: 'bad', palettes },
    { palette: [dirt], palettes },
    { palette: [dirt], palettes: 'bad' },
  ]) {
    const input = read(tags);
    assert.equal(input.palette[1].id, dirt.id);
    for (const [a, b] of [
      [input, reference],
      [reference, input],
      [input, input],
    ]) {
      const diff = compareSchematics(a, b);
      assert.deepEqual(diff.reasons, ['incomplete']);
      assert.equal(diff.complete, false);
    }
  }
  const variants = read({ palettes: [[dirt], palette] });
  assert.equal(variants.palette[1].id, dirt.id);
  assert.deepEqual(compareSchematics(reference, variants).reasons, ['multiple-palettes']);
  for (const invalid of [[], [[]], ['bad'], 'bad'])
    assert.throws(() => read({ palettes: invalid }), { message: DAMAGED });
  const empty = read({ palettes: [[]] }, []);
  assert.equal(compareSchematics(empty, empty).complete, false);
});

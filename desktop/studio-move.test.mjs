import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLitematic } from '../src/client/resources/web/schematic.js';
import { blockAt, toDense } from '../src/client/resources/web/sections.js';
import { selectionBox } from '../src/client/resources/web/studio-selection.js';
import { studioSession } from '../src/client/resources/web/studio-session.js';
import { blockOf, viewOf } from './farm.js';
import { gunzip, readNbt, stateKey } from './litematic.js';
import { nbt, pack } from './nbt-fixture.mjs';
import { openTable } from './openlook.js';
import { replaceCells } from './replace.js';

const palette = ['air', 'stone', 'dirt', 'gold_block', 'iron_block', 'oak_planks', 'oak_log', 'oak_door'].map((n) => ({
  Name: `minecraft:${n}`,
}));
palette[6].Properties = { axis: 'x' };
const table = openTable(palette);
const region = (x, blocks, extra = {}) => ({
  Position: { x: x + blocks.length - 1, y: 4, z: -7 },
  Size: { x: -blocks.length, y: -1, z: 1 },
  BlockStatePalette: palette,
  BlockStates: pack(blocks, 3),
  ...extra,
});
function fixture(Regions) {
  const bytes = nbt({ Regions });
  const raw = gunzip(bytes);
  const source = { ...readLitematic(raw, undefined, true), raw };
  const session = studioSession({ ...viewOf(source, table, 'test', 1), sec: source.blocks });
  const box = (a, b = a) => selectionBox([a, 0, 0], [b, 0, 0], source.size);
  const check = ({ cells, stored, shifts }, preview = true) =>
    replaceCells(source, table, cells, stored, shifts, preview);
  return { session, box, check, source, bytes };
}

for (const dx of [1, -1])
  test(`Move an overlapping signed beam by ${dx} as one edit`, () => {
    const initial = dx > 0 ? [1, 2, 3, 0] : [0, 1, 2, 3];
    const final = dx > 0 ? [0, 1, 2, 3] : [1, 2, 3, 0];
    const { session: s, box, check, source, bytes } = fixture({ Beam: region(1, initial) });
    const start = dx > 0 ? 0 : 1;
    const move = () => s.move(box(start + 2, start), [dx, 0, 0]);
    const plan = move();
    assert.deepEqual([...toDense(plan.view().sec)], final);
    const visible = new Uint8Array(plan.view().sec.data.length);
    visible[start + dx] = 1;
    assert.equal(plan.hidden(visible), 2);
    assert.equal(
      plan.changes.reduce((total, row) => total + row.count, 0),
      4,
    );
    assert.deepEqual([plan.count, plan.total, s.canUndo, s.canSave], [3, 4, false, false]);
    assert.deepEqual(check(plan.check()), { ok: true });
    s.cancelPlan();
    assert.equal(s.apply(plan), false);
    assert.ok(s.apply(move()));
    assert.equal(s.carried, 3);
    assert.equal(s.stored, 4);
    assert.deepEqual([...toDense(source.blocks)], initial);
    assert.ok(s.compare());
    assert.equal(s.canSave, false);
    assert.deepEqual([...toDense(s.view().sec)], initial);
    assert.ok(s.compare());
    assert.ok(s.undo());
    assert.equal(s.carried, 0);
    assert.equal(s.canUndo, false);
    assert.deepEqual([...toDense(s.view().sec)], initial);
    assert.ok(s.redo());
    assert.deepEqual([...toDense(s.view().sec)], final);
    const copy = check(s, false);
    assert.deepEqual(readNbt(copy.out).Regions.Beam.BlockStates, pack(final, 3));
    assert.deepEqual(readNbt(copy.out).Regions, readNbt(nbt({ Regions: { Beam: region(1, final) } })).Regions);
    assert.deepEqual(readNbt(bytes).Regions.Beam.BlockStates, pack(initial, 3));
    const reverse = s.move(box(start + dx, start + dx + 2), [-dx, 0, 0]);
    assert.deepEqual(check(reverse.check()), { ok: true });
    assert.ok(s.apply(reverse));
    assert.equal(s.canSave, false);
    assert.ok(s.undo());
    assert.deepEqual([...toDense(s.view().sec)], final);
  });

test('Move refuses collisions and malformed or superseded requests without an edit', () => {
  const { session: s, box } = fixture({ Beam: region(0, [1, 2, 3, 4, 0]) });
  const old = s.move(box(3), [1, 0, 0]);
  assert.throws(() => s.move(box(0, 2), [1, 0, 0]), /in the way/);
  assert.equal(s.apply(old), false);
  for (const offset of [
    [0, 0, 0],
    [0.5, 0, 0],
    [1, 0],
    [-1, 0, 0],
    [NaN, 0, 0],
    [0, 1, 0],
  ])
    assert.throws(() => s.move(box(0), offset));
  assert.throws(() => s.move({ kind: 'all' }, [1, 0, 0]));
  assert.equal(s.canUndo, false);
  assert.equal(s.canSave, false);
});

test('Identical scene, but only one file owns the destination exactly once', () => {
  const beam = region(0, [5]),
    wall = region(2, [1]);
  for (const [extra, expect] of [
    [{}, { outside: true }],
    [{ Air: region(1, [0]), Other: region(1, [0]) }, { overlap: true }],
    [{ Air: region(1, [0]) }, { ok: true }],
  ]) {
    const { session: s, box, check } = fixture({ Beam: beam, Wall: wall, ...extra });
    const plan = s.move(box(0), [1, 0, 0]);
    assert.deepEqual(check(plan.check()), expect);
    if (!expect.ok) {
      assert.deepEqual(check(plan.check(), false), expect);
      continue;
    }
    assert.ok(s.apply(plan));
    const result = readNbt(check(s, false).out).Regions;
    assert.deepEqual(result.Beam.BlockStates, pack([0], 3));
    assert.deepEqual(result.Air.BlockStates, pack([5], 3));
  }
});

test('Coverage includes unchanged interiors, source cells and intermediate destinations', () => {
  for (const x of [0, 1, 2]) {
    const { session: s, box, check } = fixture({ Beam: region(0, [1, 1, 0, 0]), Shadow: region(x, [0]) });
    const plan = s.move(box(0, 1), [1, 0, 0]);
    assert.equal(plan.total, 2);
    assert.deepEqual(check(plan.check()), { overlap: true });
  }
  const { session: s, box, check } = fixture({ A: region(0, [1]), B: region(2, [0]) });
  s.apply(s.move(box(0), [1, 0, 0]));
  s.apply(s.move(box(1), [1, 0, 0]));
  assert.deepEqual(check(s, false), { outside: true });
});

test('A simple axial log keeps its properties across a section boundary. A separate replacement remains undoable', () => {
  const { session: s, box, check, source } = fixture({ Beam: region(0, [6, ...Array(16).fill(0)]) });
  const plan = s.move(box(0), [16, 0, 0]);
  assert.deepEqual(check(plan.check()), { ok: true });
  assert.ok(s.apply(plan));
  assert.equal(source.blocks.used, 1);
  const copy = readLitematic(gunzip(check(s, false).out));
  assert.equal(stateKey(copy.palette[blockAt(copy.blocks, 16)]), 'minecraft:oak_log[axis=x]');
  const n = 'minecraft:stone';
  const replace = s.plan('minecraft:oak_log', n, new Map([[n, blockOf(table, n)]]), box(16));
  assert.deepEqual(check(replace.check()), { ok: true });
  assert.ok(s.apply(replace));
  assert.deepEqual(readNbt(check(s, false).out).Regions.Beam.BlockStates, pack([...Array(16).fill(0), 1], 3));
  assert.ok(s.undo());
  assert.ok(s.undo());
  assert.ok(s.redo());
  assert.ok(s.redo());
  assert.equal(s.total, 2);
});

test('Move rejects attached data, ticks and coupled blocks before preview', () => {
  const at = { x: 1, y: 0, z: 0 };
  for (const extra of [
    { TileEntities: [at] },
    { PendingBlockTicks: [at] },
    { PendingFluidTicks: [at] },
    { Entities: [{ id: 'minecraft:pig' }] },
    {},
  ]) {
    const { session: s, box, check } = fixture({ Beam: region(0, [Object.keys(extra).length ? 1 : 7, 0], extra) });
    const plan = s.move(box(0), [1, 0, 0]);
    assert.equal(check(plan.check()).ok, undefined);
    assert.equal(check(plan.check(), false).out, undefined);
  }
});

for (const length of [33, 49])
  test(`Undo after a clean reversal preserves the branched replacement in a ${length}-block region`, () => {
    const air = Array(length - 3).fill(0);
    const { session: s, box, check, source } = fixture({ Beam: region(0, [1, 1, 1, ...air]) });
    const stone = 'minecraft:stone';
    const dirt = 'minecraft:dirt';
    const blocks = new Map([stone, dirt].map((n) => [n, blockOf(table, n)]));
    function apply(plan) {
      if (plan.check) assert.deepEqual(check(plan.check()), { ok: true });
      assert.ok(s.apply(plan));
    }
    const move = (x, to) => apply(s.move(box(x), [to - x, 0, 0]));
    apply(s.plan(stone, dirt, blocks, box(2)));
    move(0, 16);
    assert.ok(s.undo());
    move(0, 32);
    if (length === 49) move(1, 48);
    apply(s.plan(stone, dirt, blocks, box(32)));
    move(32, 0);
    if (length === 49) move(48, 1);
    function verify() {
      const view = s.view();
      assert.deepEqual(
        [0, 1, 2].map((x) => view.palette[blockAt(view.sec, x)].n),
        [dirt, stone, dirt],
      );
      assert.equal(s.stored, 2);
      assert.deepEqual(s.cells, [[1, dirt, '', [0, 2]]]);
      const copy = readLitematic(gunzip(check(s, false).out));
      assert.deepEqual([...toDense(copy.blocks)], [2, 1, 2, ...air]);
      assert.deepEqual([...toDense(source.blocks)], [1, 1, 1, ...air]);
    }
    verify();
    apply(s.plan(dirt, stone, blocks, { kind: 'all' }));
    assert.equal(s.canSave, false);
    assert.ok(s.undo());
    verify();
    assert.ok(s.redo());
    assert.equal(s.canSave, false);
  });

for (const x of [0, 1])
  test(`Undo restores the split at X${x} after a move reuses or skips the abandoned section`, () => {
    const air = Array(30).fill(0);
    const { session: s, box, check } = fixture({ Beam: region(0, [1, 1, 1, ...air]) });
    const stone = 'minecraft:stone';
    const dirt = 'minecraft:dirt';
    const blocks = new Map([stone, dirt].map((n) => [n, blockOf(table, n)]));
    function apply(plan) {
      assert.deepEqual(check(plan.check()), { ok: true });
      assert.ok(s.apply(plan));
    }
    const move = (from, to) => apply(s.move(box(from), [to - from, 0, 0]));
    move(0, 3);
    const start = x === 0 ? 3 : 1;
    move(start, 16);
    assert.ok(s.undo());
    move(start, 32);
    if (x === 0) move(1, 16);
    apply(s.plan(stone, dirt, blocks, box(32)));
    move(32, x);
    if (x === 0) move(16, 1);
    else move(3, 0);
    apply(s.plan(dirt, stone, blocks, box(x)));
    assert.equal(s.canSave, false);
    assert.ok(s.undo());
    assert.deepEqual(s.cells, [[1, dirt, '', [x]]]);
    const view = s.view();
    assert.equal(view.palette[blockAt(view.sec, x)].n, dirt);
    const expected = [1, 1, 1, ...air];
    expected[x] = 2;
    assert.deepEqual([...toDense(readLitematic(gunzip(check(s, false).out)).blocks)], expected);
  });

test('Move refuses extra data on carried or reused states, but preserves unrelated palette entries', () => {
  const extra = (i, data) => ({
    BlockStatePalette: palette.map((state, j) => (j === i ? { ...state, ...data } : state)),
  });
  for (const [from, to] of [
    [extra(5, { Extra: 5n }), {}],
    [extra(5, { Items: [42] }), {}],
    [{}, extra(0, { Extra: 1n })],
    [{}, extra(5, { Extra: 2n })],
  ]) {
    const { session: s, box, check } = fixture({ From: region(0, [5], from), To: region(1, [0], to) });
    const pending = s.move(box(0), [1, 0, 0]).check();
    assert.deepEqual(check(pending), { unsupported: true });
    assert.deepEqual(check(pending, false), { unsupported: true });
  }
  const { session: s, box, check } = fixture({ Beam: region(0, [5, 0, 1], extra(1, { Extra: 7n })) });
  const plan = s.move(box(0), [1, 0, 0]);
  assert.deepEqual(check(plan.check()), { ok: true });
  assert.ok(s.apply(plan));
  const beam = readNbt(check(s, false).out).Regions.Beam;
  assert.deepEqual(beam.BlockStates, pack([0, 5, 1], 3));
  assert.equal(beam.BlockStatePalette[1].Extra, 7n);
});

test('A modern axial state can cross regions without changing its orientation', () => {
  const modern = (id, properties) => ({ id: 'minecraft:' + id, ...(properties && { properties }) });
  const from = [modern('air'), modern('stone'), modern('dirt'), modern('glass'), modern('oak_log', { axis: 'x' })];
  const {
    session: s,
    box,
    check,
  } = fixture({
    From: region(0, [4], { BlockStatePalette: from }),
    To: region(1, [0], { BlockStatePalette: from.slice(0, 2) }),
  });
  const plan = s.move(box(0), [1, 0, 0]);
  assert.deepEqual(check(plan.check()), { ok: true });
  assert.ok(s.apply(plan));
  const regions = readNbt(check(s, false).out).Regions;
  assert.equal(stateKey(regions.To.BlockStatePalette[2]), 'minecraft:oak_log[axis=x]');
  assert.deepEqual(regions.To.BlockStates, pack([2], 2));
});

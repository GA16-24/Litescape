import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { readLitematic } from '../src/client/resources/web/schematic.js';
import { blockAt, toDense } from '../src/client/resources/web/sections.js';
import { selectionBox } from '../src/client/resources/web/studio-selection.js';
import { studioSession } from '../src/client/resources/web/studio-session.js';
import { blockOf, viewOf } from './farm.js';
import { dbl, nbt, pack } from './nbt-fixture.mjs';
import { openTable } from './openlook.js';
import { blockDigest, replaceCells } from './replace.js';

const palette = ['air', 'oak_planks', 'stone', 'glass'].map((name) => ({ Name: `minecraft:${name}` }));
const table = openTable(palette);
const before = [2, 1, 0, 1, 1, 3];
const after = [2, 1, 0, 1, 0, 3];

// Scene index 8 is roof slot 4 at (-3, 5, 6). The column at X=-5 belongs to neither region.
function roof(cells = before, total = 7, items = 9) {
  return {
    Version: 6,
    SubVersion: 1,
    MinecraftDataVersion: 3953,
    Metadata: {
      Name: 'Eaves',
      TotalBlocks: total,
      TotalVolume: 8,
      RegionCount: 2,
      EnclosingSize: { x: 5, y: 1, z: 2 },
      TimeCreated: 1700000000000n,
    },
    Regions: {
      Roof: {
        Position: { x: -2, y: 5, z: 6 },
        Size: { x: -3, y: 1, z: -2 },
        BlockStatePalette: palette,
        BlockStates: pack(cells, 2),
        PendingBlockTicks: [{ x: 1, y: 0, z: 0, Block: 'minecraft:oak_planks', Time: 4 }],
        Custom: Buffer.from([0, 255, 17]),
      },
      Store: {
        Position: { x: -6, y: 5, z: 5 },
        Size: { x: 1, y: 1, z: 2 },
        BlockStatePalette: [palette[0], { Name: 'minecraft:chest' }, palette[2]],
        BlockStates: pack([1, 2], 2),
        TileEntities: [{ id: 'minecraft:chest', x: 0, y: 0, z: 0, Items: [{ id: 'minecraft:apple', count: items }] }],
        Entities: [{ id: 'minecraft:pig', Pos: dbl(0.5, 0, 1.5) }],
      },
    },
  };
}

function checkCopy(source, copy) {
  assert.deepEqual(source, nbt(roof()));
  assert.deepEqual(gunzipSync(copy), gunzipSync(nbt(roof(after, 6))));
}

test('Erase oracle rejects a stale count, wrong plank, extra deletion, altered payload or changed original', () => {
  const source = nbt(roof());
  const copy = nbt(roof(after, 6));
  checkCopy(source, copy);
  for (const wrong of [roof(after), roof([2, 1, 0, 0, 1, 3], 6), roof([2, 1, 0, 0, 0, 3], 6), roof(after, 6, 8)])
    assert.throws(() => checkCopy(source, nbt(wrong)), assert.AssertionError);
  assert.throws(() => checkCopy(copy, copy), assert.AssertionError);
});

function read(bytes) {
  const raw = gunzipSync(bytes);
  return { ...readLitematic(raw, undefined, true), raw };
}

function fixture(root = roof()) {
  const bytes = nbt(root);
  const source = read(bytes);
  const session = studioSession({ ...viewOf(source, table, 'test', 1), sec: source.blocks });
  const box = (x, z, end = x) => selectionBox([x, 0, z], [end, 0, z], source.size);
  const write = ({ cells, stored, shifts }, preview = false) =>
    replaceCells(source, table, cells, stored, shifts, preview);
  return { bytes, source, session, box, write };
}

test('Erase one plank in a signed roof, cancel, compare, undo, redo and reopen', () => {
  const { session: s, box, write, bytes, source } = fixture();
  const erase = () => s.erase(box(3, 1));
  const untouched = [...toDense(source.blocks)];
  assert.equal(untouched[8], 1);
  const plan = erase();
  assert.equal(blockAt(plan.view().sec, 8), 0);
  assert.deepEqual(write(plan.check(), true), { ok: true });
  assert.equal(s.canSave, false);
  s.cancelPlan();
  assert.equal(s.apply(plan), false);
  assert.equal(s.canUndo, false);
  assert.deepEqual([...toDense(s.view().sec)], untouched);
  assert.ok(s.apply(erase()));
  assert.equal(s.stored, 1);
  assert.ok(s.compare());
  assert.deepEqual([...toDense(s.view().sec)], untouched);
  assert.ok(s.compare());
  assert.ok(s.undo());
  assert.equal(s.canSave, false);
  assert.ok(s.redo());
  const copy = write(s);
  checkCopy(bytes, copy.out);
  const reopened = read(copy.out);
  assert.equal(blockDigest(reopened), copy.blocks);
  assert.deepEqual([...toDense(reopened.blocks)], untouched.with(8, 0));
  assert.deepEqual([...toDense(source.blocks)], untouched);
});

test('Erase requires a fresh single occupied selection and an exact replay', () => {
  const { session: s, box, write } = fixture();
  const old = s.erase(box(3, 1));
  for (const invalid of [null, { kind: 'all' }, box(2, 1, 3), box(4, 0), box(1, 0), box(-1, 0)]) {
    assert.equal(s.erase(invalid), null);
    assert.equal(s.apply(old), false);
  }
  const plan = s.erase(box(3, 1));
  const request = plan.check();
  const [step] = request.shifts.steps;
  for (const steps of [
    [],
    [step, step],
    [['erase', 7, 1, 'minecraft:oak_planks']],
    [['erase', 8, 2, 'minecraft:oak_planks']],
    [['erase', 8, 1, 'minecraft:oak_door']],
    [['erase', 8, 1]],
    [['erase', [7, 8], 1, 'minecraft:oak_planks']],
  ]) {
    const forged = { ...request, shifts: { steps, paint: [] } };
    assert.equal(write(forged, true).ok, undefined);
    assert.equal(write(forged).out, undefined);
  }
  assert.equal(write({ ...request, shifts: undefined }).out, undefined);
  assert.equal(write({ ...request, stored: 2, cells: [[1, 'minecraft:air', '', [7, 8]]] }).out, undefined);
  assert.ok(s.apply(plan));
  assert.equal(s.erase(box(3, 1)), null);
  assert.equal(s.count('minecraft:oak_planks', { kind: 'all' }).count, 2);
  assert.ok(s.compare());
  assert.equal(s.erase(box(2, 1)), null);
});

test('Erase refuses unsafe data, hidden coverage and inconsistent counts before preview and save', () => {
  const at = { x: 1, y: 0, z: 1 };
  for (const change of [
    (r) => (r.Metadata.TotalBlocks = 6),
    (r) => (r.Regions.Roof.TileEntities = [at]),
    (r) => (r.Regions.Roof.PendingBlockTicks = [at]),
    (r) => (r.Regions.Roof.PendingFluidTicks = [at]),
    (r) => (r.Regions.Roof.Entities = [{ id: 'minecraft:pig', Pos: dbl(1.5, 0, 1.5) }]),
    (r) => (r.Regions.Roof.BlockStatePalette = [palette[0], { Name: 'minecraft:oak_door' }, ...palette.slice(2)]),
    (r) => (r.Regions.Roof.BlockStatePalette = [palette[0], { ...palette[1], Custom: 1 }, ...palette.slice(2)]),
    (r) =>
      (r.Regions.Shadow = {
        Position: { x: -3, y: 5, z: 6 },
        Size: { x: 1, y: 1, z: 1 },
        BlockStatePalette: palette,
        BlockStates: pack([0], 2),
      }),
  ]) {
    const root = roof();
    change(root);
    const { session: s, box, write } = fixture(root);
    const plan = s.erase(box(3, 1));
    assert.equal(write(plan.check(), true).ok, undefined);
    assert.equal(write(plan.check()).out, undefined);
    s.cancelPlan();
    assert.equal(s.canUndo, false);
  }
});

test('Replace, then move into an erased position. Erasing the moved block leaves two holes', () => {
  const { session: s, box, write } = fixture();
  const stone = 'minecraft:stone';
  const apply = (plan) => {
    if (plan.check) assert.deepEqual(write(plan.check(), true), { ok: true });
    assert.ok(s.apply(plan));
  };
  apply(s.plan('minecraft:oak_planks', stone, new Map([[stone, blockOf(table, stone)]]), box(2, 1)));
  apply(s.erase(box(3, 1)));
  apply(s.move(box(2, 1), [1, 0, 0]));
  const moved = nbt(roof([2, 1, 0, 0, 2, 3], 6));
  assert.deepEqual(gunzipSync(write(s).out), gunzipSync(moved));
  apply(s.erase(box(3, 1)));
  const erased = nbt(roof([2, 1, 0, 0, 0, 3], 5));
  assert.deepEqual(gunzipSync(write(s).out), gunzipSync(erased));
  assert.ok(s.undo());
  assert.deepEqual(gunzipSync(write(s).out), gunzipSync(moved));
  assert.ok(s.redo());
  assert.deepEqual(gunzipSync(write(s).out), gunzipSync(erased));
});

test('An earlier Erase does not relabel a later Move refusal', () => {
  const { session: s, box, write } = fixture();
  assert.ok(s.apply(s.erase(box(3, 1))));
  const move = s.move(box(3, 0), [1, 0, 0]);
  assert.deepEqual(write(move.check(), true), { unsupported: true });
  s.cancelPlan();
  assert.equal(s.stored, 1);
});

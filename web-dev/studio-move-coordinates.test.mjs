import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf, viewOf } from '../desktop/farm.js';
import { gunzip, readNbt } from '../desktop/litematic.js';
import { nbt, pack } from '../desktop/nbt-fixture.mjs';
import { openTable } from '../desktop/openlook.js';
import { replaceCells } from '../desktop/replace.js';
import { readLitematic } from '../src/client/resources/web/schematic.js';
import { toDense } from '../src/client/resources/web/sections.js';
import { selectionBox } from '../src/client/resources/web/studio-selection.js';
import { studioSession } from '../src/client/resources/web/studio-session.js';

const air = 'minecraft:air';
const stone = 'minecraft:stone';
const dirt = 'minecraft:dirt';
const table = openTable([air, stone, dirt].map((Name) => ({ Name })));
const materials = new Map([stone, dirt].map((name) => [name, blockOf(table, name)]));
const position = { x: 1, y: 48, z: 0 };
const size = { x: -2, y: -49, z: 3 };
const coordinates = Array.from({ length: 294 }, (_, i) => [i % 2, Math.floor(i / 6), Math.floor(i / 2) % 3].join());

// The source and both outputs use two bits per cell. Resolve the packed words without the viewer's section mapping.
function unpack({ BlockStates, BlockStatePalette }) {
  assert.ok(BlockStatePalette.length <= 4);
  assert.equal(BlockStates.length, Math.ceil(coordinates.length / 32));
  return coordinates.map((_, i) => {
    const code = Number((BlockStates[Math.floor(i / 32)] >> BigInt(2 * (i % 32))) & 3n);
    return BlockStatePalette[code].Name;
  });
}

function verify(actual, expected, step) {
  assert.equal(actual.length, coordinates.length, step);
  coordinates.forEach((point, i) => {
    assert.equal(actual[i], expected.get(point) ?? air, `${step} at (${point}), index ${i}`);
  });
}

// Each checkpoint lists the occupied heights at X=1, Z=2 independently of the actions and the session's history.
function column(stones, soil = []) {
  return new Map([...stones.map((y) => [`1,${y},2`, stone]), ...soil.map((y) => [`1,${y},2`, dirt])]);
}

function run(a, b, c, branch) {
  const path = branch ? 'branched' : 'direct';
  const ids = Array(294).fill(0);
  for (const i of [5, 11, 17]) ids[i] = 1;
  const tower = {
    Position: position,
    Size: size,
    BlockStatePalette: [{ Name: air }, { Name: stone }],
    BlockStates: pack(ids, 2),
  };
  const bytes = nbt({ Regions: { Tower: tower } });
  const raw = gunzip(bytes);
  const source = { ...readLitematic(raw, undefined, true), raw };
  const view = (file) => ({ ...viewOf(file, table, 'tower'), sec: file.blocks });
  const session = studioSession(view(source));
  const box = (y) => selectionBox([1, y, 2], [1, y, 2], source.size);
  const write = ({ cells, stored, shifts }, preview) => replaceCells(source, table, cells, stored, shifts, preview);
  const names = ({ sec, palette }) => Array.from(toDense(sec), (i) => palette[i].n);
  const initial = column([0, 1, 2]);
  const painted = column([0, 1], [2]);
  const final = column([1], [0, 2]);

  function checkpoint(step, expected) {
    verify(names(session.view()), expected, `${path} ${step}`);
    assert.equal(session.canSave, expected !== initial, step);
  }
  function apply(plan, step, expected) {
    if (plan.check) assert.deepEqual(write(plan.check(), true), { ok: true }, `${path} preflight ${step}`);
    assert.ok(session.apply(plan), step);
    assert.equal(session.canRedo, false, step);
    checkpoint(step, expected);
  }
  function move(from, to, expected) {
    apply(session.move(box(from), [0, to - from, 0]), `move ${from} to ${to}`, expected);
  }

  verify(unpack(readNbt(bytes).Regions.Tower), initial, 'input');
  checkpoint('opened input', initial);
  apply(session.plan(stone, dirt, materials, box(2)), 'paint 2', painted);
  if (branch) {
    move(0, a, column([a, 1], [2]));
    assert.ok(session.undo());
    checkpoint('abandon move', painted);
    assert.ok(session.canRedo);
  }
  move(0, b, column([b, 1], [2]));
  move(1, c, column([b, c], [2]));
  apply(session.plan(stone, dirt, materials, box(b)), `paint ${b}`, column([c], [b, 2]));
  move(b, 0, column([c], [0, 2]));
  move(c, 1, final);
  apply(session.plan(dirt, stone, materials, { kind: 'all' }), 'reverse all', initial);
  assert.ok(session.undo());
  checkpoint('undo reversal', final);
  assert.ok(session.redo());
  checkpoint('redo reversal', initial);
  assert.ok(session.undo());
  checkpoint('undo again', final);

  assert.equal(session.stored, 2);
  assert.deepEqual(session.cells, [[1, dirt, '', [5, 17]]]);
  const copy = write(session, false);
  assert.ok(copy.out, JSON.stringify(Object.keys(copy)));
  const { Regions } = readNbt(copy.out);
  assert.deepEqual(Object.keys(Regions), ['Tower']);
  assert.deepEqual({ ...Regions.Tower.Position }, position);
  assert.deepEqual({ ...Regions.Tower.Size }, size);
  const saved = unpack(Regions.Tower);
  verify(saved, final, `${path} saved`);
  verify(names(view(readLitematic(gunzip(copy.out)))), final, `${path} reopened`);
  verify(names(view(source)), initial, 'original');
  assert.deepEqual(source.raw, gunzip(bytes));
  return saved;
}

for (const [a, b, c] of [
  [16, 32, 48],
  [48, 16, 32],
]) {
  test(`branch-y-${a}-${b}-${c}: abandoning a Move preserves the direct path's coordinates after Undo`, () => {
    const direct = run(a, b, c, false);
    const branched = run(a, b, c, true);
    assert.deepEqual(branched, direct);
  });
}

import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { blockOf, viewOf } from '../desktop/farm.js';
import { readLitematic, readSchematic, readSchematicFile, stateKey } from '../desktop/litematic.js';
import { nbt, pack } from '../desktop/nbt-fixture.mjs';
import { openTable } from '../desktop/openlook.js';
import { utilityProcess } from '../desktop/stub-electron.mjs';
import { blockAt, fromDense } from '../src/client/resources/web/sections.js';
import { checkDoorSelection } from '../src/client/resources/web/studio-door.js';
import { studioSession } from '../src/client/resources/web/studio-session.js';

const oak = 'minecraft:oak_door';
const spruce = 'minecraft:spruce_door';
const pair = (Name) =>
  ['lower', 'upper'].map((half) => ({
    Name,
    Properties: { facing: 'north', half, hinge: 'right', open: 'true', powered: 'false' },
  }));
const table = openTable([...pair(oak), ...pair(spruce)]);
const blocks = new Map([oak, spruce].map((n) => [n, blockOf(table, n)]));
const box = (y, top = y, x = 0) => ({ kind: 'box', min: [0, y, 0], max: [x, top, 0] });
const selectBoth = box(15, 16);
const warning = /Select both halves of the door/;

// Two staggered doors and a clipped lower half. The first pair straddles a section boundary.
const bytes = nbt({
  Version: 6,
  MinecraftDataVersion: 3953,
  Regions: {
    doors: {
      Position: { x: 2, y: 17, z: -3 },
      Size: { x: -3, y: -18, z: 1 },
      BlockStatePalette: [{ Name: 'minecraft:air' }, ...pair(oak)],
      BlockStates: pack([...Array(45).fill(0), 1, 0, 1, 2, 1, 0, 0, 2, 0], 2),
    },
  },
});

function open(input = bytes) {
  const s = readLitematic(input);
  return studioSession({ ...viewOf(s, table, 'doors', 42), sec: s.blocks });
}

test('one split door blocks the whole bounded replacement before preview', () => {
  const s = open();
  for (const selection of [box(15), box(16), box(15, 16, 1)]) {
    const bounds = structuredClone(selection);
    assert.throws(() => s.plan(oak, spruce, blocks, selection), warning);
    assert.deepEqual(selection, bounds);
    assert.deepEqual([s.total, s.revision, s.canUndo, s.canSave], [0, 0, false, false]);
  }
  assert.equal(s.plan(oak, spruce, blocks, { kind: 'all' }).count, 5);
});

test('the current draft determines the pair and a refusal preserves the undo and redo history', () => {
  const s = open();
  assert.ok(s.apply(s.plan(oak, spruce, blocks, selectBoth)));
  const changes = s.cells;
  assert.throws(() => s.plan(spruce, oak, blocks, box(16)), warning);
  assert.deepEqual(s.cells, changes);
  assert.equal(s.revision, 1);
  assert.ok(s.undo());
  assert.throws(() => s.plan(oak, spruce, blocks, box(15)), warning);
  assert.ok(s.redo());
  assert.deepEqual(s.cells, changes);
});

test('a door immediately after an empty section stays intact across replacements and undo', () => {
  const cells = Array(17 * 18).fill(0);
  for (const y of [0, 15]) {
    cells[y * 17 + 16] = 1;
    cells[(y + 1) * 17 + 16] = 2;
  }
  const s = open(
    nbt({
      Version: 6,
      MinecraftDataVersion: 3953,
      Regions: {
        doors: {
          Position: { x: 0, y: 0, z: 0 },
          Size: { x: 17, y: 18, z: 1 },
          BlockStatePalette: [{ Name: 'minecraft:air' }, ...pair(oak)],
          BlockStates: pack(cells, 2),
        },
      },
    }),
  );
  assert.ok(s.apply(s.plan(oak, spruce, blocks, box(0, 1, 16))));
  assert.equal(s.count(spruce, box(0, 1, 16)).count, 2);
  const first = s.cells;
  const both = box(15, 16, 16);
  const plan = s.plan(oak, spruce, blocks, both);
  assert.equal(plan.count, 2);
  assert.ok(s.apply(plan));
  assert.equal(s.count(spruce, both).count, 2);
  const complete = s.cells;
  assert.ok(s.undo());
  const revision = s.revision;
  for (const y of [15, 16]) {
    assert.throws(() => s.plan(oak, spruce, blocks, box(y, y, 16)), warning);
    assert.deepEqual(s.cells, first);
    assert.ok(s.canSave && s.canUndo && s.canRedo);
    assert.equal(s.revision, revision);
  }
  assert.ok(s.redo());
  assert.deepEqual(s.cells, complete);
  assert.ok(s.undo());
  assert.ok(s.undo());
  assert.equal(s.total, 0);
});

test('only a matching door crossing the boundary blocks the replacement', () => {
  const sec = fromDense([1, 2, 1], [1, 2]);
  const check = (from, upper, hinge) =>
    checkDoorSelection(
      sec,
      [null, { n: from, p: 'half=lower,hinge=left' }, { n: upper, p: `half=upper,hinge=${hinge}` }],
      from,
      box(0),
    );
  assert.throws(() => check(oak, oak, 'left'), warning);
  check(oak, spruce, 'left');
  check(oak, oak, 'right');
  check('minecraft:sunflower', 'minecraft:sunflower', 'left');
});

test('both halves save and reopen with their states, leaving the other door, clipped half and source untouched', async (context) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-door-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'source.litematic');
  const copy = path.join(dir, 'copy.litematic');
  fs.writeFileSync(file, bytes, { flag: 'wx' });
  const { gz, modified } = readSchematicFile(file);
  const s = open(gz);
  const plan = s.plan(oak, spruce, blocks, selectBoth);
  assert.equal(plan.count, 2);
  assert.ok(s.apply(plan));
  const child = utilityProcess.fork(fileURLToPath(new URL('../desktop/readfile.js', import.meta.url)));
  const reply = once(child, 'message');
  await child.postMessage({
    file,
    modified: String(modified),
    revision: hash('sha256', gz),
    table,
    list: s.states,
    studio: true,
    stored: s.stored,
    cells: s.cells,
  });
  const [result] = await reply;
  fs.writeFileSync(copy, result.out, { flag: 'wx' });
  const saved = readSchematic(copy);
  const expected = readLitematic(bytes);
  const at = (data, i) => stateKey(data.palette[blockAt(data.blocks, i)]);
  const [lower, upper] = pair(spruce).map(stateKey);
  for (let i = 0; i < 54; i++) assert.equal(at(saved, i), i === 45 ? lower : i === 48 ? upper : at(expected, i));
  assert.deepEqual(readSchematicFile(file).gz, bytes);
});

import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { dbl, nbt, overlap, pack } from './nbt-fixture.mjs';
import { openTable } from './openlook.js';
import { utilityProcess } from './stub-electron.mjs';
import { assertPlankCopy, plankHouse } from './studio-spatial-fixture.mjs';

const spruce = 'minecraft:spruce_planks';
const beam = { Name: 'minecraft:spruce_log', Properties: { axis: 'x' } };
const oak = { Name: 'minecraft:oak_log', Properties: { axis: 'x' } };
const chest = { Name: 'minecraft:chest', Properties: { facing: 'north', type: 'single', waterlogged: 'false' } };
const water = { Name: 'minecraft:water', Properties: { level: '0' } };
const table = openTable([oak, beam, chest, water, { Name: spruce }, { Name: 'minecraft:oak_planks' }]);

function worker(context, bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-spatial-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'in.litematic');
  const copy = path.join(dir, 'out.litematic');
  fs.writeFileSync(file, bytes);
  const modified = String(fs.statSync(file).mtimeMs);
  const revision = hash('sha256', bytes);
  return async ([from, to, properties, indices]) => {
    const child = utilityProcess.fork(path.join(import.meta.dirname, 'readfile.js'));
    const reply = once(child, 'message');
    await child.postMessage({
      file,
      modified,
      revision,
      table,
      list: [],
      studio: true,
      stored: indices.length,
      cells: [[from, to, properties, indices]],
    });
    const [message] = await reply;
    assert.deepEqual(fs.readFileSync(file), bytes);
    assert.deepEqual(fs.readdirSync(dir), ['in.litematic']);
    if (!message.out) return message;
    fs.writeFileSync(copy, message.out, { flag: 'wx' });
    return fs.readFileSync(copy);
  };
}

for (const [indices, words] of [
  [[21], [0x1258003400089249n, 0x26n]],
  [
    [18, 19, 20, 21, 22, 23],
    [0x4918003400089249n, 0x92n],
  ],
]) {
  test(`Studio changes only plank positions ${indices} across the first long boundary`, async (context) => {
    const source = plankHouse();
    const copy = await worker(context, source)([1, spruce, '', indices]);
    assert.ok(Buffer.isBuffer(copy), JSON.stringify(copy));
    assertPlankCopy(source, copy, indices);
    // A fixed pair of big-endian words checks the spill independently of the fixture packer.
    const raw = gunzipSync(copy);
    const tag = Buffer.from('BlockStates');
    const start = raw.indexOf(tag) + tag.length;
    assert.equal(raw.readInt32BE(start), 2);
    assert.deepEqual([raw.readBigUInt64BE(start + 4), raw.readBigUInt64BE(start + 12)], words);
  });
}

function signedRoom(edited) {
  const palette = [{ Name: 'minecraft:air' }, oak, { Name: 'minecraft:stone' }, chest, water];
  if (edited) palette.push(beam);
  return nbt({
    Version: 6,
    MinecraftDataVersion: 3953,
    Regions: {
      Room: {
        Position: { x: -3, y: 8, z: 11 },
        Size: { x: -3, y: 1, z: -2 },
        BlockStatePalette: palette,
        BlockStates: pack([edited ? 5 : 1, 1, 2, 3, 4, 0], 3),
        TileEntities: [{ x: 0, y: 0, z: 1, id: chest.Name, Items: [{ Slot: 0, id: 'minecraft:diamond', count: 7 }] }],
        Entities: [{ id: 'minecraft:pig', Pos: dbl(1.5, 0, 0.5) }],
        PendingBlockTicks: [{ x: 1, y: 0, z: 0, Block: oak.Name, Time: 3 }],
        PendingFluidTicks: [{ x: 1, y: 0, z: 1, Fluid: water.Name, Time: 5 }],
        Custom: { marker: 123456789123456789n },
      },
    },
  });
}

test('Studio keeps signed extents, log axis, entities, inventory, ticks and unknown tags', async (context) => {
  const save = worker(context, signedRoom(false));
  for (const [from, cell] of [
    [1, 1],
    [3, 3],
    [4, 4],
  ]) {
    assert.deepEqual(await save([from, spruce, '', [cell]]), { unsafeEntity: true });
  }
  const copy = await save([1, beam.Name, 'axis=x', [0]]);
  assert.ok(Buffer.isBuffer(copy), JSON.stringify(copy));
  assert.deepEqual(gunzipSync(copy), gunzipSync(signedRoom(true)));
});

test('Studio refuses an occupied overlap even when the two stored blocks look identical', async (context) => {
  const save = worker(context, overlap({ axis: 'x', cap: oak.Name }));
  assert.deepEqual(await save([1, beam.Name, 'axis=x', [1]]), { overlap: true });
});

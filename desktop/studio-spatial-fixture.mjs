import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { nbt, pack } from './nbt-fixture.mjs';

export function plankHouse(indices = []) {
  const size = { x: 3, y: 4, z: 2 };
  const planks = [1, 1, 1, 1, 1, 1];
  const cells = [...planks, 2, 0, 0, 0, 0, 2, 3, 0, 0, 0, 0, 3, ...planks];
  const palette = [
    { Name: 'minecraft:air' },
    { Name: 'minecraft:oak_planks' },
    { Name: 'minecraft:stone' },
    { Name: 'minecraft:oak_log', Properties: { axis: 'x' } },
  ];
  if (indices.length) palette.push({ Name: 'minecraft:spruce_planks' });
  for (const i of indices) {
    assert.equal(cells[i], 1);
    cells[i] = 4;
  }
  return nbt({
    Version: 6,
    SubVersion: 1,
    MinecraftDataVersion: 3953,
    Metadata: { Name: 'Plank House', RegionCount: 1, EnclosingSize: size, TotalBlocks: 16, TotalVolume: 24 },
    Regions: {
      House: {
        Position: { x: 0, y: 0, z: 0 },
        Size: size,
        BlockStatePalette: palette,
        // The fifth state grows the stream to three bits per cell. Cell 21 starts at bit 63.
        BlockStates: pack(cells, indices.length ? 3 : 2),
        Entities: [],
        TileEntities: [],
        PendingBlockTicks: [],
        PendingFluidTicks: [],
      },
    },
  });
}

export function assertPlankCopy(source, dest, indices) {
  assert.deepEqual(source, plankHouse());
  assert.deepEqual(gunzipSync(dest), gunzipSync(plankHouse(indices)));
}

import assert from 'node:assert/strict';
import { jobOf } from '../../desktop/farm.js';
import { sections, set } from '../../src/client/resources/web/sections.js';

// Coordinates are absolute. The desktop app places these schematics at (0,64,0).
const smelter = { size: [3, 4, 1], feed: '1,67,0,minecraft:raw_iron;2,66,0,minecraft:coal' };
const fixtures = {
  short: { ...smelter, ticks: 1100 },
  long: { ...smelter, ticks: 2100 },
  redstone: { size: [3, 3, 3], ticks: 200, flip: [0, 66, 1] },
  iron: { size: [16, 6, 16], ticks: 1200 },
  hostile: { size: [56, 36, 24], ticks: 2400, afk: [4, 99, 12] },
  cap: { size: [56, 36, 24], ticks: 1200, afk: [4, 99, 12] },
  near: { size: [56, 36, 24], ticks: 600, afk: [44, 99, 12] },
  portal: { size: [6, 5, 5], ticks: 200, flip: [2, 66, 1], feed: '2,65,1,minecraft:cobblestone' },
};

export function fixture(id, seed = 665) {
  const { size, ticks, flip, afk, feed } = fixtures[id];
  const commands = [];
  const collectors = [];
  const entities = [];
  const palette = [{ id: 'minecraft:air' }];
  const blocks = sections(size);
  const query = new URLSearchParams({ ticks });
  if (flip) query.set('flip', flip);
  if (afk) query.set('afk', afk);
  if (feed) query.set('feed', feed);
  function fill([x0, y0, z0], [x1, y1, z1], name, properties = {}) {
    assert(
      x0 >= 0 &&
        x0 <= x1 &&
        x1 < size[0] &&
        y0 >= 64 &&
        y0 <= y1 &&
        y1 < 64 + size[1] &&
        z0 >= 0 &&
        z0 <= z1 &&
        z1 < size[2],
    );
    const state = Object.entries(properties)
      .map(([key, value]) => `${key}=${value}`)
      .join(',');
    commands.push(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${name}${state ? `[${state}]` : ''} strict`);
    const index = palette.push({ id: `minecraft:${name}`, properties }) - 1;
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          set(blocks, x, y - 64, z, index);
          if (name === 'chest' || name === 'hopper') collectors.push([x, y, z]);
        }
  }
  const put = (pos, name, props) => fill(pos, pos, name, props);
  if (id === 'redstone') {
    put([1, 64, 1], 'hopper', { facing: 'east' });
    put([2, 64, 1], 'chest');
    put([1, 65, 1], 'pumpkin');
    put([1, 66, 1], 'piston', { facing: 'down' });
    put([0, 65, 1], 'stone');
    put([0, 66, 1], 'lever', { face: 'floor', facing: 'north' });
    for (const [x, z] of [
      [1, 0],
      [1, 2],
      [2, 1],
    ])
      put([x, 65, z], 'glass');
  } else if (id === 'short' || id === 'long') {
    put([1, 65, 0], 'furnace', { facing: 'north' });
    put([1, 66, 0], 'hopper', { facing: 'down' });
    put([1, 67, 0], 'chest');
    put([2, 65, 0], 'hopper', { facing: 'west' });
    put([2, 66, 0], 'chest');
    // Only finished deliveries count on the reference side.
    collectors.length = 0;
    put([1, 64, 0], 'hopper', { facing: 'west' });
    put([0, 64, 0], 'chest');
    commands.push(
      'item replace block 1 67 0 container.0 with minecraft:raw_iron 64',
      'item replace block 2 66 0 container.0 with minecraft:coal 64',
    );
  } else if (afk) {
    fill([32, 65, 0], [55, 97, 0], 'stone');
    fill([32, 65, 23], [55, 97, 23], 'stone');
    for (const x of [32, 55]) fill([x, 65, 1], [x, 97, 22], 'stone');
    fill([32, 98, 0], [55, 98, 23], 'stone');
    put([4, 98, 12], 'glass');
    if (id === 'cap') {
      for (let y = 66; y <= 94; y += 4) fill([33, y, 1], [54, y, 22], 'stone');
    } else {
      fill([33, 64, 1], [54, 64, 22], 'hopper', { facing: 'down' });
      fill([33, 94, 1], [54, 94, 22], 'stone');
      for (const x of [36, 41, 46, 51]) {
        fill([x, 94, 1], [x, 94, 22], 'oak_trapdoor', { open: 'true', half: 'top', facing: 'east' });
        fill([x + 1, 94, 1], [x + 1, 94, 22], 'oak_trapdoor', { open: 'true', half: 'top', facing: 'west' });
      }
    }
  } else if (id === 'iron') {
    fill([4, 64, 4], [11, 64, 11], 'stone');
    for (const x of [4, 11]) fill([x, 65, 4], [x, 67, 11], 'glass');
    for (const z of [4, 11]) fill([5, 65, z], [10, 67, z], 'glass');
    fill([5, 65, 8], [10, 65, 8], 'oak_fence');
    for (const x of [6, 7, 8]) {
      put([x, 65, 6], 'red_bed', { part: 'foot', facing: 'north' });
      put([x, 65, 5], 'red_bed', { part: 'head', facing: 'north' });
    }
    fill([0, 68, 0], [15, 68, 15], 'stone');
    for (const x of [6, 7, 8]) {
      entities.push({ id: 'minecraft:villager', pos: [x + 0.5, 1, 7.5] });
      commands.push(`summon villager ${x}.5 65 7.5`);
    }
  } else {
    fill([1, 64, 2], [4, 68, 2], 'obsidian');
    fill([2, 65, 2], [3, 67, 2], 'nether_portal', { axis: 'x' });
    put([2, 65, 1], 'dropper', { facing: 'south' });
    put([2, 66, 1], 'lever', { face: 'floor', facing: 'north' });
    commands.push('item replace block 2 65 1 container.0 with minecraft:cobblestone');
  }
  const job = jobOf({ size, blocks, palette, entities, dataVersion: 5023 }, id, query);
  assert.deepEqual(job.origin, [0, 64, 0]);
  return { job, plan: { id, seed, ticks, size, commands, collectors, flip, afk } };
}

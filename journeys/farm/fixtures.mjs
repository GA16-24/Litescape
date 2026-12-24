import { jobOf } from '../../desktop/farm.js';
import { sections, set } from '../../src/client/resources/web/sections.js';

export function fixture(id) {
  const size = [3, 3, 3];
  const ticks = 200;
  const commands = [];
  const palette = [{ id: 'minecraft:air' }];
  const blocks = sections(size);
  const query = new URLSearchParams({ ticks, flip: '0,66,1' });
  function put(x, y, z, name, properties = {}) {
    const state = Object.entries(properties)
      .map(([key, value]) => `${key}=${value}`)
      .join(',');
    commands.push(`setblock ${x} ${64 + y} ${z} ${name}${state ? `[${state}]` : ''}`);
    set(blocks, x, y, z, palette.push({ id: `minecraft:${name}`, properties }) - 1);
  }
  put(1, 0, 1, 'hopper', { facing: 'east' });
  put(2, 0, 1, 'chest');
  put(1, 1, 1, 'pumpkin');
  put(1, 2, 1, 'piston', { facing: 'down' });
  put(0, 1, 1, 'stone');
  put(0, 2, 1, 'lever', { face: 'floor', facing: 'north' });
  for (const [x, z] of [
    [1, 0],
    [1, 2],
    [2, 1],
  ])
    put(x, 1, z, 'glass');
  const job = jobOf({ size, blocks, palette, dataVersion: 5023 }, id, query);
  return { job, plan: { id, ticks, commands } };
}

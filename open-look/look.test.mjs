import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { draw, drawPng, names } from './look.mjs';

test('every texture shows something, and comes out the same each time', () => {
  // Layers with nothing on them: dust without a signal, a map without marks.
  const empty = names.filter(
    (n) => !/redstone_dust_overlay|map_markings/.test(n) && !draw(n).rgba.some((v, i) => i % 4 === 3 && v),
  );
  assert.deepEqual(empty, []);
  assert.deepEqual(
    names.filter((n) => !drawPng(n).equals(drawPng(n))),
    [],
  );
});

test('what the biome or a signal colors is grey', () => {
  for (const n of [
    'grass_block_top',
    'oak_leaves',
    'vine',
    'water_still',
    'redstone_dust_line0',
    'melon_stem',
    'short_grass',
  ]) {
    const { rgba } = draw(`block/${n}`);
    let spread = 0;
    for (let i = 0; i < rgba.length; i += 4)
      if (rgba[i + 3])
        spread = Math.max(spread, Math.max(...rgba.subarray(i, i + 3)) - Math.min(...rgba.subarray(i, i + 3)));
    assert.ok(spread < 24, `${n} is ${spread} off grey`);
  }
});

test('the command writes every texture under the name the viewer asks for', () => {
  const dir = mkdtempSync(join(tmpdir(), 'open-look-'));
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL('build.mjs', import.meta.url)), dir]);
    const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.png'));
    assert.equal(files.length, names.length);
    assert.deepEqual(readFileSync(join(dir, 'minecraft/block/stone.png')), drawPng('block/stone'));
    // As the mod recorded a chestplate with a gold sentry trim on 26.3.
    assert.deepEqual(
      readFileSync(join(dir, 'litescape/paletted/c71b02eb.png')),
      drawPng('trims/entity/humanoid/sentry_gold'),
    );
  } finally {
    rmSync(dir, { recursive: true });
  }
});

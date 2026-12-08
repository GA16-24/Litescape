// Writes the open look as PNG files under the names the viewer asks for: node open-look/build.mjs <folder>
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { drawPng, names } from './look.mjs';

const out = process.argv[2];
if (!out) throw new Error('Say where the textures should go: node open-look/build.mjs <folder>');
for (const name of names) {
  const file = join(out, `${name.includes(':') ? name.replace(':', '/') : `minecraft/${name}`}.png`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, drawPng(name));
}

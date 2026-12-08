// Fails if public/ holds one of Minecraft's own files, byte for byte: node website/check.mjs <client.jar>...
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

// unzip -lv: length, method, size, ratio, date, time, CRC-32, name
const ENTRY = /^ *(\d+) +\S+ +\d+ +\S+ +\S+ +\S+ +([0-9a-f]{8}) +(.+)$/gm;
const game = new Map();
for (const jar of process.argv.slice(2)) {
  const list = execFileSync('unzip', ['-lv', jar], { encoding: 'utf8', maxBuffer: 1 << 26 });
  for (const [, size, crc, name] of list.matchAll(ENTRY)) if (size !== '0') game.set(`${size} ${crc}`, name);
}
if (!game.size) throw new Error('No Minecraft files to compare with: node website/check.mjs <client.jar>...');

const dir = fileURLToPath(new URL('public', import.meta.url));
for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const file = join(f.parentPath, f.name);
  const data = readFileSync(file);
  const name = game.get(`${data.length} ${crc32(data).toString(16).padStart(8, '0')}`);
  if (!name) continue;
  console.error(`${file} is Minecraft's ${name}`);
  process.exitCode = 1;
}

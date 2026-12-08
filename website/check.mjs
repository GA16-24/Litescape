// Fails if public/ holds one of Minecraft's own files, going by size and CRC-32 in the game's client jar.
// Run after build.mjs (the website workflow does). The jar is only read here, never published.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { globSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const sha1 = (data) => createHash('sha1').update(data).digest('hex');
// Minecraft 26.3's client jar.
const JAR_SHA1 = 'e877b6a07acd633fb3bb475002175cec036e7b87';
const jar = at('.cache/client.jar');
let cached = null;
try {
  cached = readFileSync(jar);
} catch {}
if (!cached || sha1(cached) !== JAR_SHA1) {
  const res = await fetch(`https://piston-data.mojang.com/v1/objects/${JAR_SHA1}/client.jar`);
  if (!res.ok) throw new Error(`Downloading the Minecraft client jar failed: HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (sha1(data) !== JAR_SHA1) throw new Error("The Minecraft client jar doesn't match its SHA-1");
  mkdirSync(at('.cache/'), { recursive: true });
  writeFileSync(jar, data);
}

// unzip -lv: length, method, size, ratio, date, time, CRC-32, name
const list = execFileSync('unzip', ['-lv', jar], { encoding: 'utf8', maxBuffer: 1 << 26 });
const game = new Map();
for (const [, size, crc, name] of list.matchAll(/^ *(\d+) +\S+ +\d+ +\S+ +\S+ +\S+ +([0-9a-f]{8}) +(.+)$/gm))
  if (size !== '0') game.set(`${size} ${crc}`, name);
if (!game.size) throw new Error("Couldn't list the Minecraft client jar");

let found = 0;
for (const file of globSync('public/**/*', { cwd: at('.') }).map(at)) {
  if (!statSync(file).isFile()) continue;
  const data = readFileSync(file);
  const name = game.get(`${data.length} ${crc32(data).toString(16).padStart(8, '0')}`);
  if (!name) continue;
  console.error(`${file} is Minecraft's ${name}`);
  found++;
}
if (found) process.exit(1);

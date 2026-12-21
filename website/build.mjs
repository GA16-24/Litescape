// Builds public/demo/: the real viewer from src/client/resources/web, plus the open look's textures for it to draw with
// and, when DEMO_LOOK in wrangler.jsonc is "minecraft", the game's textures and skins the demo uses in public/demo/game/;
// and public/view/, a page of that viewer for visitors' own schematic files (files.js), with the demo's textures.
// Run before `wrangler pages deploy` (the website workflow does).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readZipEntry } from '../desktop/instances.js';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
rmSync(at('public/demo'), { recursive: true, force: true });
cpSync(at('../src/client/resources/web'), at('public/demo'), { recursive: true });
execFileSync(process.execPath, [at('../open-look/build.mjs'), at('public/demo/tex')], { stdio: 'inherit' });

const look = JSON.parse(readFileSync(at('wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '')).vars.DEMO_LOOK;
if (look === 'minecraft') {
  // Minecraft 26.3's client jar, the version the fixtures were recorded on, from Mojang's own download.
  const SHA1 = 'e877b6a07acd633fb3bb475002175cec036e7b87';
  const jar = at('.cache/client.jar');
  let data = null;
  try {
    data = readFileSync(jar);
  } catch {}
  if (!data || createHash('sha1').update(data).digest('hex') !== SHA1) {
    const res = await fetch(`https://piston-data.mojang.com/v1/objects/${SHA1}/client.jar`);
    if (!res.ok) throw new Error(`Downloading Minecraft's client jar failed: HTTP ${res.status}`);
    data = Buffer.from(await res.arrayBuffer());
    if (createHash('sha1').update(data).digest('hex') !== SHA1)
      throw new Error("Minecraft's client jar doesn't match its SHA-1");
    mkdirSync(at('.cache'), { recursive: true });
    writeFileSync(jar, data);
  }
  const extract = (entry, to) => {
    const png = readZipEntry(jar, `assets/minecraft/textures/${entry}`);
    if (!png) return;
    mkdirSync(dirname(at(to)), { recursive: true });
    writeFileSync(at(to), png);
  };
  // Every sprite the fixtures name; the worker falls back to the open look's for one the jar doesn't have.
  const sprites = new Set();
  for (const f of readdirSync(at('fixtures')))
    for (const [, path] of readFileSync(at(`fixtures/${f}`), 'utf8').matchAll(
      /"minecraft:([a-z0-9_]+\/[a-z0-9_./-]+)"/g,
    ))
      sprites.add(path);
  for (const path of sprites) extract(`${path}.png`, `public/demo/game/tex/minecraft/${path}.png`);
  // The demo's players, with default skins.
  const SKINS = {
    '2654e3c3-150d-3857-a426-0b141796a4e0': 'slim/efe',
    '5c2e7a10-0000-4000-8000-000000000b0b': 'slim/noor',
    'b6d1f0f2-0000-4000-8000-00000000a1ce': 'wide/sunny',
  };
  for (const [uuid, skin] of Object.entries(SKINS))
    extract(`entity/player/${skin}.png`, `public/demo/game/skins/${uuid}.png`);
} else if (look !== 'open') throw new Error(`DEMO_LOOK in wrangler.jsonc is "minecraft" or "open", not "${look}"`);
mkdirSync(at('public/view'), { recursive: true });
const head = '<head>\n  <base href="/demo/">\n  <meta name="litescape-files" content="">';
const textures = look === 'minecraft' ? '\n  <meta name="litescape-textures" content="Minecraft 26.3" data-demo>' : '';
const page = readFileSync(at('public/demo/index.html'), 'utf8').replace('<head>', head + textures);
writeFileSync(at('public/view/index.html'), page.replace('<title>Litescape', '<title>Open a schematic · Litescape'));

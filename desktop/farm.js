// The farm test window's data: schematic files found on this computer, turned into what the viewer draws,
// and into jobs for the test server (see Farm.java in the mod).

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { t } from './i18n.js';
import { blockId, stateKey } from './litematic.js';

/**
 * Where the mod saved how every block looks (BlockTable.java): the folder of Minecraft version `mc`, or while the game
 * hasn't written that, of the version the player ran last.
 */
export function blocksDir(mc, home = os.homedir()) {
  const root = path.join(home, '.litescape', 'blocks');
  const saved = (dir) => fs.statSync(path.join(dir, 'key.txt'), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const dir = path.join(root, mc);
  if (saved(dir)) return dir;
  let names = [];
  try {
    names = fs.readdirSync(root);
  } catch {}
  // The game writes a version's folder as <version>.tmp first.
  const dirs = names.filter((n) => !n.endsWith('.tmp')).map((n) => path.join(root, n));
  return dirs.filter(saved).sort((a, b) => saved(b) - saved(a))[0] ?? dir;
}

let cached = null;
/** The block table in `dir` (blocksDir), or null until the game has run once with the mod. Reloaded when the game rewrites it. */
export function blockTable(dir) {
  let key;
  try {
    key = fs.readFileSync(path.join(dir, 'key.txt'), 'utf8');
  } catch {
    return null;
  }
  // Entity looks come later, once the game has a world open, in a file of their own.
  let kinds = '';
  try {
    kinds = fs.readFileSync(path.join(dir, 'entities-key.txt'), 'utf8');
  } catch {}
  if (cached?.dir !== dir || cached.key !== key || cached.kinds !== kinds) {
    const json = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'states.json.gz'))));
    let read = null;
    try {
      if (kinds === key) read = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'entities.json.gz'))));
    } catch {} // a missing or broken file leaves entities as markers
    cached = { dir, key, kinds, ...json, ...(read && { entities: read.entities }) };
  }
  return cached;
}

export const SCHEMATIC = /\.(litematic|schem|nbt)$/i;

/**
 * Every schematic file under the folders, newest first, as { id, name, path, modified }, up to 500, and then every one of
 * `extra` (files the player opened) that still exists, so a file they just opened is never cut from the list.
 */
export function schematicFiles(dirs, extra = []) {
  const found = new Map();
  const add = (file) => {
    try {
      const st = fs.statSync(file);
      const id = crypto.createHash('sha1').update(file).digest('hex').slice(0, 16);
      // Only Litematica's extension is dropped, so "Farm" and "Farm.schem" stay apart in the list.
      found.set(id, { id, name: path.basename(file).replace(/\.litematic$/i, ''), path: file, modified: st.mtimeMs });
    } catch {}
  };
  const walk = (dir, depth) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {}
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.isFile() && SCHEMATIC.test(e.name)) add(p);
    }
  };
  const newest = () => [...found.values()].sort((a, b) => b.modified - a.modified);
  for (const dir of new Set(dirs)) walk(dir, 0);
  const walked = newest().slice(0, 500);
  found.clear();
  for (const f of walked) found.set(f.id, f);
  for (const f of extra) add(f);
  return newest();
}

/**
 * Files named in a launch's argv: paths relative to `cwd` or absolute, or file:// URLs a Linux file manager passes for
 * %U. Only existing files count, which drops switches, `electron .`'s own folder and litescape:// links.
 */
export function argFiles(argv, cwd) {
  return argv.slice(1).flatMap((a) => {
    if (a.startsWith('-')) return [];
    try {
      const p = a.startsWith('file:') ? fileURLToPath(a) : path.resolve(cwd, a);
      return fs.statSync(p).isFile() ? [p] : [];
    } catch {
      return [];
    }
  });
}

/** The schematic's bottom goes at Y 64 in the test world, lower if it wouldn't fit under the build limit. */
export const originOf = (size) => [0, Math.max(-64, Math.min(64, 320 - size[1])), 0];

// Blocks renamed since 1.13 (the DataFixer's renames, only those whose old id no longer exists).
const RENAMED = {
  'minecraft:sign': 'minecraft:oak_sign', // 1.14
  'minecraft:wall_sign': 'minecraft:oak_wall_sign', // 1.14
  'minecraft:grass_path': 'minecraft:dirt_path', // 1.17
  'minecraft:grass': 'minecraft:short_grass', // 1.20.3
  'minecraft:chain': 'minecraft:iron_chain', // 1.21.9
};
const WALL_SIDE = { true: 'low', false: 'none' }; // walls before 1.16 had boolean sides

const props = (p) => Object.fromEntries(p ? p.split(',').map((kv) => kv.split('=')) : []);
const byBlock = new WeakMap();

/**
 * The table's state closest to one saved by an older Minecraft: the most properties in common, then the most of the block's
 * defaults, so a property added since takes its default and a value that's gone falls back to it. Null for unknown blocks.
 */
function closest(table, st) {
  if (!byBlock.has(table)) {
    const m = new Map();
    for (const e of Object.values(table.states)) {
      if (!m.has(e.n)) m.set(e.n, []);
      m.get(e.n).push([e, props(e.p)]);
    }
    byBlock.set(table, m);
  }
  const blocks = byBlock.get(table);
  const n = RENAMED[blockId(st)] ?? blockId(st);
  const states = blocks.get(n);
  if (!states) return null;
  const want = { ...(st.properties ?? st.Properties) };
  if (n.endsWith('_wall')) for (const k of ['north', 'east', 'south', 'west']) want[k] = WALL_SIDE[want[k]] ?? want[k];
  const def = props(table.defaults?.[n]);
  let best = null;
  let bestScore = -1;
  for (const [e, p] of states) {
    let score = 0;
    // A table saved before the mod listed defaults has none; false is the usual default (waterlogged, powered, …).
    for (const k in p) score += (p[k] === want[k]) * 100 + (p[k] === (def[k] ?? 'false'));
    if (score > bestScore) [best, bestScore] = [e, score];
  }
  return best;
}

/** A palette entry from the table, its texture indices renumbered by texOf. */
function withTex(e, texOf) {
  if (e.air) return e;
  const out = { ...e, q: e.q.map(([t, ...rest]) => [texOf(t), ...rest]) };
  if (e.f) out.f = { ...e.f, t: texOf(e.f.t) };
  return out;
}

/** Collects the table textures a reply uses: `tex` lists them, and `texOf` gives a table index's place in it. */
function texList(table) {
  const used = new Map();
  const tex = [];
  const texOf = (i) => {
    if (!used.has(i)) {
      used.set(i, tex.length);
      tex.push(table.tex[i]);
    }
    return used.get(i);
  };
  return { tex, texOf };
}

/** The viewer's /api/blocks, as the mod's WebServer.blocks lists them: every block the table draws with a model. */
export function blocksOf(table) {
  const blocks = [];
  for (const [n, p] of Object.entries(table.defaults ?? {})) {
    const key = p ? `${n}[${p}]` : n;
    const e = Object.hasOwn(table.states, key) ? table.states[key] : null;
    if (!e || e.air || e.fallback) continue;
    const icon = table.items?.[e.i ?? n] || table.tex[e.q[0]?.[0]]?.id || '';
    blocks.push([n, icon, p.replace(/=[^,]*/g, ''), e.be ?? '']);
  }
  return { blocks };
}

/** The viewer's /api/block: every state of block `n` as palette entries, or null when the table doesn't have it. */
export function blockOf(table, n) {
  if (!Object.hasOwn(table.defaults ?? {}, n)) return null;
  const { tex, texOf } = texList(table);
  const states = Object.entries(table.states)
    .filter(([k]) => k === n || k.startsWith(`${n}[`))
    .map(([, e]) => withTex(e, texOf));
  return { states, def: table.defaults[n], tex };
}

/** The viewer's /api/names: the game's names in one of its languages, or null when the table doesn't have them. */
export const namesOf = (table, lang) => (Object.hasOwn(table?.names ?? {}, lang) ? table.names[lang] : null);

/**
 * The swaps the viewer sends to save a file, [[palette index in viewOf's answer, block id, properties], ...], as
 * replaceBlocks (replace.js) takes them; null when one isn't a block state the table has.
 */
export function replacements(s, table, list) {
  const states = new Map();
  for (const [i, n, p] of Array.isArray(list) ? list : []) {
    const key = typeof n === 'string' && typeof p === 'string' ? (p ? `${n}[${p}]` : n) : '';
    if (!Number.isInteger(i) || !s.palette[i] || !Object.hasOwn(table.states, key)) return null;
    states.set(stateKey(s.palette[i]), { n, p, be: table.states[key].be ?? '' });
  }
  return states.size ? states : null;
}

/** The viewer's /api/view answer for a schematic, with only the textures it uses. Blocks the table doesn't have at all stay invisible. */
export function viewOf(s, table, id) {
  const { tex, texOf } = texList(table);
  const unknown = new Set();
  const palette = s.palette.map((st) => {
    const key = stateKey(st);
    // hasOwn: an id like "constructor" would otherwise find Object's own properties.
    const e = (Object.hasOwn(table.states, key) ? table.states[key] : null) ?? closest(table, st);
    if (!e) {
      const n = blockId(st);
      unknown.add(n);
      const p = stateKey(st).slice(n.length + 1, -1);
      return {
        n,
        p,
        air: false,
        opaque: false,
        selfCull: false,
        light: 0,
        spawnOn: false,
        spawnIn: false,
        q: [],
      };
    }
    return withTex(e, texOf);
  });
  const origin = originOf(s.size);
  return {
    type: 'file',
    id,
    name: s.name,
    source: 'file',
    origin,
    size: s.size,
    contents: {},
    entities: s.entities.map(({ variant, kind, ...e }) => {
      const art = variant && table.paintings && Object.hasOwn(table.paintings, variant) && table.paintings[variant];
      const held = heldLook(e, table);
      const look = kindLook(kind, table);
      return {
        ...e,
        ...(art && { art }),
        ...(held && { held }),
        ...(look && { look }),
        ...(e.pos && { pos: e.pos.map((v, k) => v + origin[k]) }),
      };
    }),
    icons: iconsOf(s.entities, table),
    looks: looksOf(s.entities, table),
    ...(table.frames && s.entities.some((e) => e.id.endsWith('item_frame')) && { frames: table.frames }),
    ...blockEntityExtras(s.blockEntities, origin),
    blocks: Buffer.from(s.blocks.buffer, s.blocks.byteOffset, s.blocks.byteLength).toString('base64'),
    palette,
    tex,
    biomes: [],
    unknown: [...unknown],
  };
}

/** The view's "signs" and "layers" from the file's block entities, keyed by world position like the mod's. */
function blockEntityExtras(list = [], origin) {
  const signs = {},
    layers = {};
  for (const { pos, sign, layers: l } of list) {
    const key = pos.map((v, k) => v + origin[k]).join(',');
    if (sign) signs[key] = sign;
    if (l) layers[key] = l;
  }
  return { ...(Object.keys(signs).length && { signs }), ...(Object.keys(layers).length && { layers }) };
}

/** The look of a frame's item from the block table: the plain item's, since a file's item components aren't read. */
function heldLook(e, table) {
  const id = /^minecraft:(glow_)?item_frame$/.test(e.id) && e.items?.[0]?.[0];
  return id && id !== 'minecraft:filled_map' && table.looks && Object.hasOwn(table.looks, id) ? id : undefined;
}

/** The look of the entity's kind from the block table, the same for every armor stand that has the same flags. */
function kindLook(kind, table) {
  return kind && table.entities && Object.hasOwn(table.entities, kind) ? `entity ${kind}` : undefined;
}

/** The block table's looks the entities' frames hold, by item id, and the entities' own, by "entity " and their kind. */
function looksOf(entities, table) {
  const looks = {};
  for (const e of entities) {
    const id = heldLook(e, table);
    if (id) looks[id] = table.looks[id];
    if (kindLook(e.kind, table)) looks[`entity ${e.kind}`] = table.entities[e.kind];
  }
  return looks;
}

/** The icon sprite of each item id the entities name, from the block table's items (older tables have none). */
function iconsOf(entities, table) {
  const icons = {};
  for (const id of entities.flatMap((e) => [e.id, ...(e.items || []).map(([item]) => item)]))
    if (table.items && Object.hasOwn(table.items, id)) icons[id] = table.items[id];
  return icons;
}

const DIMENSIONS = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];
const xyz = (s) => {
  const p = String(s).split(',').map(Number);
  if (p.length !== 3 || !p.every(Number.isInteger)) throw new Error('Bad coordinates');
  return p;
};

/** The test server's job for a schematic; the query comes from the viewer, so every value is checked. */
export function jobOf(s, id, q) {
  const ticks = Number(q.get('ticks'));
  if (!Number.isInteger(ticks) || ticks < 20 || ticks > 24 * 72000)
    throw new Error('Run between 1 second and 24 hours of game time');
  const dimension = q.get('dim') || DIMENSIONS[0];
  if (!DIMENSIONS.includes(dimension)) throw new Error('Unknown dimension');
  const biome = q.get('biome') || 'minecraft:plains';
  if (!/^minecraft:[a-z_]+$/.test(biome)) throw new Error('Unknown biome');
  return {
    id,
    origin: originOf(s.size),
    size: s.size,
    palette: s.palette,
    dataVersion: s.dataVersion,
    blocks: Buffer.from(s.blocks.buffer, s.blocks.byteOffset, s.blocks.byteLength).toString('base64'),
    afk: q.get('afk') ? xyz(q.get('afk')) : null,
    flips: (q.get('flip') || '').split(';').filter(Boolean).map(xyz),
    // "x,y,z,minecraft:item;…": containers the test keeps full
    feed: (q.get('feed') || '')
      .split(';')
      .filter(Boolean)
      .map((f) => {
        const i = f.lastIndexOf(',');
        const item = f.slice(i + 1);
        if (!/^minecraft:[a-z0-9_]+$/.test(item)) throw new Error('Unknown item');
        return [...xyz(f.slice(0, i)), item];
      }),
    ticks,
    biome,
    dimension,
  };
}

/** The desktop notification for a finished or failed farm test, else null; a stopped test gets none (the player
 * stopped it, or Farm.start replaced it). `show` is false while the window has focus. A failure without its message is
 * the first of the two lines the mod prints (Farm.finish), so it waits for the second. */
export function farmNotice(status, name, focused) {
  const show = !focused;
  if (status.state === 'done')
    return {
      show,
      title: t('{name}: farm test finished', { name }),
      body: t('Click to see what it made in the Farm Test window.'),
    };
  if (status.state === 'error' && status.error != null)
    return { show, title: t('{name}: farm test failed', { name }), body: status.error };
  return null;
}

/** The states of a farm test that isn't over yet, from farmStatus() in farmwindow.js. The viewer's farmLive() lists the same. */
const LIVE = ['server', 'sent', 'clearing', 'baseline', 'pasting', 'loading', 'running'];

/**
 * Whether the farm test `status` still runs: the server is starting for it, or the LocalServer process it went to (its
 * `starts` count when sent) is still up. A test ends with its server, even if the server is started again.
 */
export const farmRunning = (status, server, sentTo) =>
  LIVE.includes(status.state) && (status.state === 'server' || (server.running && server.starts === sentTo));

/** The farm test `status`, as failed with `error` once the server it runs on is gone without reporting its end. */
export const unlessLost = (status, server, sentTo, error) =>
  LIVE.includes(status.state) && !farmRunning(status, server, sentTo) ? { ...status, state: 'error', error } : status;

/**
 * Keeps the computer (not the display) awake while live() is true, through Electron's powerSaveBlocker. Call the
 * returned sync() when a test may have started or ended, and on a timer for the endings only the server knows about.
 */
export function keepAwake(blocker, live) {
  let id = null;
  return () => {
    let on = false;
    try {
      on = live();
    } catch {} // a leaked blocker keeps the computer awake for good, so an error counts as over
    if (on && id === null) id = blocker.start('prevent-app-suspension');
    else if (!on && id !== null) {
      blocker.stop(id);
      id = null;
    }
  };
}

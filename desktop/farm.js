// The farm test window's data: schematic files found on this computer, turned into what the viewer draws,
// and into jobs for the test server (see Farm.java in the mod).

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { viewOf as fileView, originOf } from '../src/client/resources/web/fileview.js';
import { SCHEMATIC } from '../src/client/resources/web/schematic.js';
import { toDense } from '../src/client/resources/web/sections.js';
import { t } from './i18n.js';
import { stateKey } from './litematic.js';

export { blockOf, blocksOf } from '../src/client/resources/web/fileview.js';
export { SCHEMATIC } from '../src/client/resources/web/schematic.js';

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
  const seen = new Set(); // instances can share one folder through links
  for (const dir of dirs) {
    const real = fs.existsSync(dir) && fs.realpathSync(dir);
    if (!real || seen.has(real)) continue;
    seen.add(real);
    walk(dir, 0);
  }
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

/**
 * The viewer's /api/view answer for a schematic read when the file was last `modified`. Its blocks come as bytes from
 * `sections` (sectionsBody), whose address names that version: a big build's base64 is too long for a string.
 */
export function viewOf(s, table, id, modified) {
  const { blocks, ...view } = fileView(s, table, id);
  return { ...view, sections: `api/view/sections?id=${encodeURIComponent(id)}&modified=${modified}` };
}

const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
/** A schematic's blocks for /api/view/sections, as fromBytes in sections.js reads them. */
export const sectionsBody = (s) => Buffer.concat([bytes(s.blocks.at), bytes(s.blocks.data)]);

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
  // The test server's Volume (Volume.java) takes one block per position, up to MAX_VOLUME of them.
  if (s.size[0] * s.size[1] * s.size[2] > 16_777_216)
    throw new Error('The test server takes builds of up to 16,777,216 blocks with the air');
  const rawForce = q.get('force');
  if (rawForce && !['0', '1', 'false', 'true'].includes(rawForce)) throw new Error('Bad force flag');
  const force = rawForce === '1' || rawForce === 'true';
  return {
    id,
    origin: originOf(s.size),
    size: s.size,
    palette: s.palette,
    dataVersion: s.dataVersion,
    blocks: bytes(toDense(s.blocks)).toString('base64'),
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
    ...(force && { force: true }),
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

/** Active test details when the server refused a run because another test is running, else null. */
export function farmConflict(status) {
  if (!status || (status.state !== 'busy' && !status.conflict)) return null;
  return {
    id: status.id ?? null,
    error: status.error || 'Another farm test is already running',
    active: status.active ?? null,
  };
}

/** Attaches the LocalServer's current startup stage while a farm test is waiting for the server. */
export function withServerStage(status, server) {
  if (status?.state !== 'server' || !server?.stage) return status;
  return { ...status, stage: server.stage };
}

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

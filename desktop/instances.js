// Finds Minecraft instances from the common launchers and installs the bundled mod jar for each one's version.

import { isUtf8 } from 'node:buffer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import timers from 'node:timers/promises';
import zlib from 'node:zlib';
import { t } from './i18n.js';

const MOD_ID = 'litweb';
// Modrinth slugs, which are also the mod ids. MaLiLib comes before Litematica, which needs it.
export const DEPS = ['fabric-api', 'malilib', 'litematica'];
const UA = 'GA16-24/Litescape (github.com/GA16-24/Litescape)';
// Electron's net.fetch follows the system proxy, Node's fetch doesn't. Plain Node (the tests) has no electron module.
const { net } = process.versions.electron ? await import('electron') : {};

/** Reads one entry of a zip (a jar) with positioned reads, so big jars aren't loaded whole. */
export function readZipEntry(file, name) {
  return readZip(file, { name });
}

export function readSmallJar(file) {
  return readZip(file, { verify: true, maxOutputLength: 1024 * 1024 });
}

function readZip(file, { name, verify = false, maxOutputLength }) {
  const fd = fs.openSync(file, 'r');
  try {
    const read = (len, pos) => {
      const buf = Buffer.alloc(len);
      return buf.subarray(0, fs.readSync(fd, buf, 0, len, pos));
    };
    const size = fs.fstatSync(fd).size;
    const limit = 16 * 1024 * 1024;
    if (verify && size > limit) return null;
    const tail = read(Math.min(size, 65557), Math.max(0, size - 65557));
    const eocd = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
    if (eocd < 0 || eocd + 22 > tail.length) return null;
    const offset = tail.readUInt32LE(eocd + 16);
    const length = tail.readUInt32LE(eocd + 12);
    const end = size - tail.length + eocd;
    if (offset + length > end || (maxOutputLength && length > limit)) return null;
    if (verify && (offset + length !== end || eocd + 22 + tail.readUInt16LE(eocd + 20) !== tail.length)) return null;
    const cd = read(length, offset);
    if (verify && (tail.readUInt32LE(eocd + 4) !== 0 || tail.readUInt16LE(eocd + 10) > 4096)) return null;
    const entries = new Map();
    let total = 0;
    let compressed = 0;
    for (let p = 0; p < cd.length; ) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) return null;
      const nameLen = cd.readUInt16LE(p + 28);
      const extra = p + 46 + nameLen;
      const extraEnd = extra + cd.readUInt16LE(p + 30);
      const next = extraEnd + cd.readUInt16LE(p + 32);
      const method = cd.readUInt16LE(p + 10);
      if (next > cd.length || (verify && (cd[p + 8] & 1 || (method !== 0 && method !== 8)))) return null;
      const filename = cd.subarray(p + 46, extra);
      if (verify) {
        if (!nameLen || !isUtf8(filename) || !isUtf8(cd.subarray(extraEnd, next))) return null;
        for (let field = extra; field < extraEnd; ) {
          if (field + 4 > extraEnd || cd.readUInt16LE(field) === 1) return null;
          field += 4 + cd.readUInt16LE(field + 2);
          if (field > extraEnd) return null;
        }
      }
      const key = filename.toString('utf8');
      if (verify || key === name) {
        const local = cd.readUInt32LE(p + 42);
        const header = read(30, local);
        if (header.length !== 30 || header.readUInt32LE(0) !== 0x04034b50) return null;
        if (verify && (entries.size >= 4096 || entries.has(key) || header[6] & 1 || header.readUInt16LE(8) !== method))
          return null;
        if (verify && (header.readUInt16LE(26) !== nameLen || !read(nameLen, local + 30).equals(filename))) return null;
        const start = local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
        const packed = cd.readUInt32LE(p + 20);
        const unpacked = cd.readUInt32LE(p + 24);
        total += unpacked;
        compressed += packed;
        if (maxOutputLength && (packed > limit || unpacked > maxOutputLength)) return null;
        if (maxOutputLength && method === 0 && packed !== unpacked) return null;
        if (verify && (total > limit || compressed > size)) return null;
        if (start + packed > offset || (method !== 0 && method !== 8)) return null;
        const data = read(packed, start);
        const entry = method === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength });
        if (!verify) return entry;
        if (entry.length !== unpacked || zlib.crc32(entry) !== cd.readUInt32LE(p + 16)) return null;
        entries.set(key, entry);
      }
      p = next;
    }
    if (!verify || entries.size !== tail.readUInt16LE(eocd + 8) || entries.size !== tail.readUInt16LE(eocd + 10))
      return null;
    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

/** The jar's fabric.mod.json, or null when it isn't a readable Fabric mod. */
export function modInfo(jar) {
  try {
    return JSON.parse(readZip(jar, { name: 'fabric.mod.json', maxOutputLength: 1024 * 1024 }));
  } catch {
    return null;
  }
}

/** Every jar in the instance's mods folder with the mod ids it provides. */
export function jars(dir, { regularOnly = false } = {}) {
  const modsDir = path.join(dir, 'mods');
  let names = [];
  try {
    names = fs
      .readdirSync(modsDir, { withFileTypes: true })
      .filter((entry) => entry.name.endsWith('.jar') && (!regularOnly || entry.isFile()))
      .map((entry) => entry.name);
  } catch {}
  return names.map((n) => {
    const info = modInfo(path.join(modsDir, n));
    return {
      file: path.join(modsDir, n),
      ids: [info?.id, ...(Array.isArray(info?.provides) ? info.provides : [])],
      version: typeof info?.version === 'string' ? info.version : undefined,
    };
  });
}

/** The mod jars shipped with the app, one per Minecraft release line: path, version and the Minecraft range it declares. */
export function bundledMods(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.jar') && !n.endsWith('-sources.jar'));
  } catch {}
  return names.flatMap((n) => {
    const info = modInfo(path.join(dir, n));
    return info?.id === MOD_ID ? [{ file: path.join(dir, n), version: info.version, mc: info.depends?.minecraft }] : [];
  });
}

/** The newest bundled jar that runs on a Minecraft version, or null. A dev build/libs can hold older ones too. */
export function modFor(mods, mc) {
  const fits = mc ? mods.filter((m) => mcMatches(mc, m.mc)) : [];
  return fits.sort((a, b) => compare(b.version.split('+')[0], a.version.split('+')[0]))[0] ?? null;
}

/** The first version a range names, such as 26.3 for "~26.3" or 1.21.6 for ">=1.21.6 <=1.21.8". */
export function mcBase(range) {
  return typeof range === 'string' && range !== '*'
    ? range
        .trim()
        .split(/\s+/)[0]
        .replace(/^[~^>=<]+/, '')
    : null;
}

/** Numeric comparison of dotted versions; NaN for snapshots and other names. */
export function compare(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Whether a Minecraft version is in a fabric.mod.json range: space-separated >=, <=, >, <, ~ or exact predicates. */
export function mcMatches(version, range) {
  if (!range || range === '*') return true;
  return range
    .trim()
    .split(/\s+/)
    .every((p) => {
      const [, op, v] = p.match(/^(>=|<=|>|<|~)?(.+)$/);
      const c = compare(version, v);
      if (op === '>=') return c >= 0;
      if (op === '<=') return c <= 0;
      if (op === '>') return c > 0;
      if (op === '<') return c < 0;
      if (op === '~') {
        // Up to the next minor version, as in Fabric Loader: ~26.3 is 26.3 and every 26.3.x.
        const [major, minor] = v.split('.');
        return c >= 0 && compare(version, `${major}.${Number(minor) + 1}`) < 0;
      }
      return c === 0;
    });
}

/** The first Minecraft version of each bundled jar, oldest first. */
export function mcBases(mods) {
  return mods
    .map((m) => mcBase(m.mc))
    .filter(Boolean)
    .sort(compare);
}

/** Whether a jar should replace the installed one: a different build of the same version or newer, never older. */
export function shouldUpdate(installed, bundled) {
  if (!installed) return false;
  return installed !== bundled && compare(installed.split('+')[0], bundled.split('+')[0]) <= 0;
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

function subdirs(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(dir, d.name));
  } catch {
    return [];
  }
}

// Each reader returns { launcher, name, dir, mc, fabric }; mc and fabric are null when unknown.

// The second is the Microsoft Store launcher's.
const PROFILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'];

function vanilla(root) {
  const out = [];
  for (const f of PROFILES) {
    for (const p of Object.values(readJson(path.join(root, f))?.profiles ?? {})) {
      const id = p.lastVersionId ?? '';
      const fabric = /^fabric-loader-[^-]+-(.+)$/.exec(id);
      if (!fabric && !/^\d/.test(id)) continue; // "latest-release" and friends are never Fabric
      const name = p.name || (p.type === 'latest-release' ? 'Latest release' : id);
      out.push({
        launcher: 'Minecraft Launcher',
        name,
        dir: p.gameDir || root,
        mc: fabric ? fabric[1] : id,
        fabric: !!fabric,
      });
    }
  }
  return out;
}

function prismInstance(dir, launcher = 'Prism Launcher') {
  const pack = readJson(path.join(dir, 'mmc-pack.json'));
  if (!pack || (pack.components != null && !Array.isArray(pack.components))) return null;
  const component = (uid) => pack.components?.find((entry) => entry?.uid === uid);
  const name = /^name=(.*)$/m.exec(readText(path.join(dir, 'instance.cfg')) ?? '')?.[1]?.trim() || path.basename(dir);
  const gameDir = ['minecraft', '.minecraft'].map((n) => path.join(dir, n)).find((d) => fs.existsSync(d));
  return {
    launcher,
    name,
    dir: gameDir ?? path.join(dir, '.minecraft'),
    mc: component('net.minecraft')?.version ?? null,
    fabric: !!component('net.fabricmc.fabric-loader'),
  };
}

function qtString(value) {
  return value
    .replace(/^"(.*)"$/, '$1')
    .replace(/^@@/, '@')
    .replace(/\\(["\\])/g, '$1');
}

function additionalPrismDirs(cfg) {
  const value = /^AdditionalInstanceDirs=(.*)$/m.exec(cfg)?.[1].trim();
  if (!value) return [];
  try {
    const dirs = JSON.parse(/^\[\s*\\"/.test(value) || value.startsWith('"') ? qtString(value) : value);
    return Array.isArray(dirs) ? dirs.filter((dir) => typeof dir === 'string' && dir.trim()) : [];
  } catch {
    return [];
  }
}

function physicalPath(dir) {
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return dir;
  }
}

function prism(root, libraries) {
  const cfg = readText(path.join(root, 'prismlauncher.cfg')) ?? '';
  const primary = qtString(/^InstanceDir=(.*)$/m.exec(cfg)?.[1].trim() ?? '') || 'instances';
  const instances = [];
  for (const dir of [primary, ...additionalPrismDirs(cfg)]) {
    const library = path.resolve(root, dir);
    const key = physicalPath(library);
    if (libraries.has(key)) continue;
    libraries.add(key);
    for (const folder of subdirs(library)) {
      const instance = prismInstance(folder);
      if (instance) instances.push(instance);
    }
  }
  return instances;
}

function curseforgeInstance(dir) {
  const json = readJson(path.join(dir, 'minecraftinstance.json'));
  if (!json) return null;
  const loader = json.baseModLoader?.name ?? '';
  return {
    launcher: 'CurseForge',
    name: json.name || path.basename(dir),
    dir,
    mc: json.gameVersion ?? null,
    fabric: loader.startsWith('fabric'),
  };
}

function curseforge(root) {
  return subdirs(root).map(curseforgeInstance).filter(Boolean);
}

const MODRINTH = 'Modrinth App';
const customLibraries = new Map();

function modrinthIndex(root, protection) {
  let base = root;
  const profiles = new Map();
  const file = path.join(root, 'app.db');
  if (fs.existsSync(file)) {
    let db;
    try {
      db = new DatabaseSync(file, { readOnly: true });
      const table = (name) => db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name);
      if (table('settings')) {
        const custom = db.prepare('SELECT custom_dir FROM settings').get()?.custom_dir;
        if (typeof custom === 'string' && path.isAbsolute(custom)) base = custom;
      }
      if (base === root) customLibraries.delete(root);
      else customLibraries.set(root, base);
      // Modrinth moved the game and loader versions to the instance's applied content set.
      const sql = table('instances')
        ? `SELECT i.path, i.name, c.game_version, c.loader AS mod_loader
           FROM instances i JOIN instance_content_sets c
           ON c.instance_id = i.id AND c.id = i.applied_content_set_id`
        : 'SELECT path, name, game_version, mod_loader FROM profiles';
      for (const row of db.prepare(sql).all()) profiles.set(row.path, row);
    } catch (e) {
      if (protection) protection.incomplete = true;
      // SQLITE_BUSY or SQLITE_LOCKED on refocus must not switch a custom library back to the default.
      if (e.errcode === 5 || e.errcode === 6) base = customLibraries.get(root) ?? root;
    } finally {
      db?.close();
    }
  } else {
    if (protection && fs.existsSync(root)) protection.incomplete = true;
    customLibraries.delete(root);
  }
  return { base, profiles };
}

function modrinth(root, recovered, protection) {
  const { base, profiles } = modrinthIndex(root, protection);
  const library = path.join(base, 'profiles');
  const out = [];
  let entries;
  try {
    entries = fs.readdirSync(library, { withFileTypes: true });
  } catch (e) {
    if (protection && e.code !== 'ENOENT') protection.incomplete = true;
    return out;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const leaf = entry.name;
    const dir = path.join(library, leaf);
    const modsDir = path.join(dir, 'mods');
    // Protect aliases of linked profiles too, but only offer real children of the library as install targets.
    try {
      protection?.destinations.add(fs.realpathSync.native(modsDir));
    } catch (e) {
      // Missing mods folders are normal. An inaccessible alias can hide a shared destination.
      if (e.code !== 'ENOENT') protection.incomplete = true;
    }
    if (!entry.isDirectory()) continue;
    const row = profiles.get(leaf);
    try {
      const mods = fs.lstatSync(modsDir, { throwIfNoEntry: false });
      if (mods && !mods.isDirectory()) continue;
      if (!row && !mods) continue;
    } catch {
      continue;
    }
    if (!row) {
      const all = jars(dir, { regularOnly: true });
      if (!all.some((j) => j.ids.includes('fabric-api'))) continue;
      recovered.set(dir, all);
    }
    out.push({
      launcher: MODRINTH,
      recovered: !row,
      name: typeof row?.name === 'string' && row.name.trim() ? row.name : leaf,
      dir,
      mc: typeof row?.game_version === 'string' ? row.game_version : null,
      fabric: row ? row.mod_loader === 'fabric' : null,
    });
  }
  return out;
}

function linkedModsMessage() {
  return t("Can't verify the mod files. Check for links in the mods folder or manage this instance in your launcher.");
}

function recoveryBlocker(dir) {
  try {
    const mods = path.join(dir, 'mods');
    if (!fs.lstatSync(dir).isDirectory() || !fs.lstatSync(mods).isDirectory()) return linkedModsMessage();
    const files = fs.readdirSync(mods, { withFileTypes: true });
    if (files.some((entry) => /\.jar(?:\.part)?$/i.test(entry.name) && !entry.isFile())) return linkedModsMessage();
    return null;
  } catch {
    return linkedModsMessage();
  }
}

/** A folder the user picked: a Prism or CurseForge instance, or else a plain game folder. */
export function folderInstance(dir) {
  return (
    prismInstance(dir, t('Folder')) ??
    prismInstance(path.dirname(dir), t('Folder')) ??
    curseforgeInstance(dir) ?? { launcher: t('Folder'), name: path.basename(dir), dir, mc: null, fabric: null }
  );
}

/** Where each launcher keeps its data on this OS. */
export function defaultRoots(home = os.homedir(), platform = process.platform, env = process.env) {
  const appData = env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
  const share = env.XDG_DATA_HOME ?? path.join(home, '.local', 'share');
  const data = (n) =>
    platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support', n)
      : platform === 'win32'
        ? path.join(appData, n)
        : path.join(share, n);
  return {
    vanilla: [
      platform === 'darwin'
        ? data('minecraft')
        : platform === 'win32'
          ? path.join(appData, '.minecraft')
          : path.join(home, '.minecraft'),
    ],
    prism: [
      data('PrismLauncher'),
      path.join(home, '.var', 'app', 'org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher'),
    ],
    modrinth:
      env.THESEUS_CONFIG_DIR && path.isAbsolute(env.THESEUS_CONFIG_DIR)
        ? [env.THESEUS_CONFIG_DIR]
        : [
            data('ModrinthApp'),
            ...(platform === 'linux'
              ? [path.join(home, '.var', 'app', 'com.modrinth.ModrinthApp', 'data', 'ModrinthApp')]
              : []),
          ],
    curseforge: [path.join(home, platform === 'darwin' ? 'Documents' : '', 'curseforge', 'minecraft', 'Instances')],
  };
}

/** Every instance found, each with what blocks the install (if anything) and the mod version it has. */
export function scan(roots, folders, mods, protection) {
  const libraries = new Set();
  const recovered = new Map();
  const readers = {
    vanilla,
    prism: (root) => prism(root, libraries),
    modrinth: (root) => modrinth(root, recovered, protection),
    curseforge,
  };
  const bases = mcBases(mods);
  const span = bases.length > 1 ? t('{from} to {to}', { from: bases[0], to: bases.at(-1) }) : bases[0];
  const found = [];
  for (const [kind, dirs] of Object.entries(roots)) {
    for (const root of dirs) {
      try {
        found.push(...readers[kind](root));
      } catch (e) {
        if (protection && kind === 'modrinth') protection.incomplete = true;
        console.warn(`Skipping ${kind} instances in ${root}:`, e.message);
      }
    }
  }
  const managed = new Map();
  for (const i of found) {
    if (i.launcher !== MODRINTH) continue;
    const target = physicalPath(i.dir);
    if (!managed.has(target) || i.fabric !== null) managed.set(target, i);
  }
  const saved = new Set();
  for (const dir of folders) {
    const target = physicalPath(dir);
    if (!managed.has(target) && !saved.has(target)) found.push(folderInstance(dir));
    saved.add(target);
  }

  const seen = new Set();
  return found
    .filter((instance) => {
      const { dir, name } = instance;
      const profileOwner = managed.size && managed.get(physicalPath(dir));
      if (profileOwner) return instance === profileOwner;
      const leaf = path.basename(dir);
      const profile =
        leaf === 'minecraft' || leaf === '.minecraft' ? path.join(physicalPath(path.dirname(dir)), leaf) : dir;
      const key = `${profile}\0${name}`;
      return !seen.has(key) && seen.add(key);
    })
    .map((i) => {
      const all = recovered.get(i.dir) ?? jars(i.dir);
      const has = (id) => all.some((j) => j.ids.includes(id));
      // A folder added by hand may not say its version, but Fabric API's ends in +<Minecraft version>.
      const mc = i.mc ?? all.find((j) => j.ids.includes('fabric-api'))?.version?.split('+')[1] ?? null;
      const mod = modFor(mods, mc);
      const blocker =
        i.fabric === false
          ? t('Not a Fabric instance')
          : !mods.length || mod
            ? null
            : mc
              ? t('Minecraft {mc}. Litescape needs {span}.', { mc, span })
              : t("Can't tell which Minecraft version this folder runs. Install Fabric API in it first.");
      return {
        ...i,
        mc,
        mod,
        blocker: i.recovered ? (recoveryBlocker(i.dir) ?? blocker) : blocker,
        installed: all.find((j) => j.ids.includes(MOD_ID))?.version ?? null,
        missing: DEPS.filter((d) => !has(d)),
      };
    })
    .sort((a, b) => (a.blocker ? 1 : 0) - (b.blocker ? 1 : 0) || a.name.localeCompare(b.name));
}

export function installerInstances(roots, folders, mods) {
  // Different launchers can share a mods directory even when the game folders themselves are distinct.
  const protection = { destinations: new Set(), incomplete: false };
  const instances = scan(roots, folders, mods, protection);
  // A custom library may be linked anywhere. Until the index is readable, even another launcher's path can alias it.
  if (protection.incomplete) return instances;
  for (const i of instances) {
    if (i.blocker || !i.mod || !shouldUpdate(i.installed, i.mod.version)) continue;
    if (i.launcher === MODRINTH) continue;
    try {
      if (protection.destinations.has(fs.realpathSync.native(path.join(i.dir, 'mods')))) continue;
      install(i.dir, i.mod);
      i.installed = i.mod.version;
    } catch (e) {
      console.warn(`Couldn't update the mod in ${i.dir}:`, e.message); // usually the game has the jar open
    }
  }
  return instances;
}

export async function installInstance({ dir, mc, mod, blocker, recovered }) {
  if (blocker) throw new Error(blocker);
  if (!mod) throw new Error(t('This build has no mod jar for Minecraft {mc}', { mc }));
  const check = () => {
    const problem = recovered && recoveryBlocker(dir);
    if (problem) throw new Error(problem);
  };
  // The player can change the folder after discovery or while dependencies download.
  check();
  await installDeps(dir, mc, DEPS, undefined, check);
  check();
  install(dir, mod);
}

/** Puts the bundled jar in the instance and removes any other copy of the mod, so Fabric never sees two. */
export function install(dir, mod, removeOld = fs.rmSync) {
  const modsDir = path.join(dir, 'mods');
  fs.mkdirSync(modsDir, { recursive: true });
  const target = path.join(modsDir, path.basename(mod.file));
  const part = `${target}.part`; // not a .jar, so a half-copied file is never loaded
  const old = jars(dir).filter((j) => j.ids.includes(MOD_ID));
  for (const file of [target, part, ...old.map((j) => j.file)]) {
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(linkedModsMessage());
  }
  fs.copyFileSync(mod.file, part);
  try {
    for (const j of old) removeOld(j.file);
    fs.renameSync(part, target);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}

export function uninstall(dir, remove = fs.rmSync) {
  for (const j of jars(dir)) if (j.ids.includes(MOD_ID)) remove(j.file);
}

const DOWNLOAD_MS = 60000;

function retryDelay(after, attempt) {
  if (/^\d+$/.test(after)) return Number(after) * 1000;
  const date = Date.parse(after);
  if (Number.isFinite(date) && new Date(date).toUTCString() === after) return Math.max(0, date - Date.now());
  return 1000 * 2 ** attempt;
}

/** Downloads `url` and reads it as `type`, a method of Response. Its errors are for the player. */
export async function get(url, type = 'json', { signal, deadline = Date.now() + DOWNLOAD_MS } = {}) {
  const timeout = AbortSignal.timeout(Math.max(0, deadline - Date.now()));
  const init = { headers: { 'User-Agent': UA }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
  const { host } = new URL(url);
  let res;
  try {
    for (let attempt = 0; ; attempt++) {
      init.signal.throwIfAborted();
      if (Date.now() >= deadline) throw new Error('Download timed out');
      res = await (net ? net.fetch(url, init) : fetch(url, init));
      if (res.ok) {
        const data = await res[type]();
        init.signal.throwIfAborted();
        return data;
      }
      res.body?.cancel().catch(() => {});
      if (res.status !== 429 || attempt >= 2) break;
      const delay = retryDelay(res.headers.get('Retry-After'), attempt);
      if (delay >= deadline - Date.now()) break;
      await timers.setTimeout(delay, undefined, { signal: init.signal });
    }
  } catch (e) {
    signal?.throwIfAborted();
    // Offline, cut off, or a Wi-Fi sign-in page in place of the JSON
    throw new Error(t("Couldn't reach {host}", { host }), { cause: e });
  }
  throw new Error(t('{host} answered {status}', { host, status: String(res.status) }));
}

/** Downloads the newest Fabric build of each dependency the instance lacks from Modrinth, checking its hash. */
export async function installDeps(dir, mc, deps = DEPS, signal, check) {
  signal?.throwIfAborted();
  const budget = { signal, deadline: Date.now() + DOWNLOAD_MS };
  const modsDir = path.join(dir, 'mods');
  fs.mkdirSync(modsDir, { recursive: true });
  const have = jars(dir).flatMap((j) => j.ids);
  for (const slug of deps.filter((d) => !have.includes(d))) {
    const q = new URLSearchParams({ loaders: '["fabric"]', game_versions: JSON.stringify([mc]) });
    const versions = await get(`https://api.modrinth.com/v2/project/${slug}/version?${q}`, 'json', budget);
    // Newest first, betas included: Fabric API's build for a new Minecraft version is often still marked beta.
    const file = versions[0]?.files.find((f) => f.primary) ?? versions[0]?.files[0];
    if (!file) throw new Error(t('Modrinth has no {mod} for Minecraft {mc} yet', { mod: slug, mc }));
    if (!file.url.startsWith('https://cdn.modrinth.com/')) throw new Error(`Modrinth sent ${slug} from ${file.url}`);
    const data = Buffer.from(await get(file.url, 'arrayBuffer', budget));
    if (crypto.createHash('sha512').update(data).digest('hex') !== file.hashes.sha512) {
      throw new Error(`${file.filename} from Modrinth failed its checksum`);
    }
    // The name comes from the network: keep it a plain file name inside mods/.
    const target = path.join(modsDir, `${file.filename.replace(/\.jar$/, '').replace(/[^\w.+-]/g, '_')}.jar`);
    check?.();
    fs.writeFileSync(`${target}.part`, data);
    fs.renameSync(`${target}.part`, target);
  }
}

/** Adds a "Litescape" Fabric profile with its own game folder to the Minecraft Launcher, like Fabric's installer. */
export async function createInstance(root, mc) {
  const files = PROFILES.map((f) => path.join(root, f)).filter((f) => readJson(f));
  if (!files.length) throw new Error(t('Minecraft Launcher not found. Install it and open it once, then try again'));
  const meta = `https://meta.fabricmc.net/v2/versions/loader/${mc}`;
  const loaders = await get(meta);
  const loader = (loaders.find((l) => l.loader.stable) ?? loaders[0])?.loader.version;
  if (!loader) throw new Error(t("Fabric doesn't support Minecraft {mc} yet", { mc }));
  if (!/^[\w.+-]+$/.test(loader)) throw new Error(`Fabric meta sent an odd loader version: ${loader}`);
  const profile = await get(`${meta}/${loader}/profile/json`);
  // The folder name comes from versions we checked, never from the response, so it can't point outside versions/.
  const id = `fabric-loader-${loader}-${mc}`;
  if (profile.id !== id) throw new Error(`Fabric meta sent profile ${profile.id}, expected ${id}`);
  const versionDir = path.join(root, 'versions', id);
  fs.mkdirSync(versionDir, { recursive: true });
  fs.writeFileSync(path.join(versionDir, `${id}.json`), JSON.stringify(profile, null, 2));
  fs.writeFileSync(path.join(versionDir, `${id}.jar`), ''); // Fabric's installer leaves the same empty jar

  const gameDir = path.join(root, 'litescape');
  const now = new Date().toISOString();
  for (const file of files) {
    const json = readJson(file);
    json.profiles ??= {};
    const old = json.profiles.litescape;
    // One made for another Minecraft version: its mods would stop this one from starting, so installDeps gets new ones.
    if (old && !old.lastVersionId?.endsWith(`-${mc}`))
      for (const j of jars(gameDir)) if (DEPS.some((d) => j.ids.includes(d))) fs.rmSync(j.file);
    json.profiles.litescape = {
      created: now,
      ...old,
      name: 'Litescape',
      type: 'custom',
      lastUsed: now,
      lastVersionId: id,
      gameDir,
    };
    fs.writeFileSync(file, JSON.stringify(json, null, 2));
  }
  fs.mkdirSync(gameDir, { recursive: true });
  return gameDir;
}

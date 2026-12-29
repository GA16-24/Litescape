// Finds Minecraft instances from the common launchers and installs the bundled mod jar for each one's version.

import { isUtf8 } from 'node:buffer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import timers from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import zlib from 'node:zlib';
import {
  additionalRoots,
  cachedVersions,
  distinctProfiles,
  entries,
  extraProfiles,
  launcherInstance,
  loaderName,
  modsDestination,
  physicalPath,
  prism,
  prismInstance,
  readJson,
  subdirs,
  versionProfile,
} from './discovery.js';
import { t } from './i18n.js';

const MOD_ID = 'litweb';
// Modrinth slugs, which are also the mod ids. MaLiLib comes before Litematica, which needs it.
export const DEPS = ['fabric-api', 'malilib', 'litematica'];
const UA = 'GA16-24/Litescape (github.com/GA16-24/Litescape)';
// Electron's net.fetch follows the system proxy, Node's fetch doesn't. Plain Node (the tests) has no electron module.
const { net } = isMainThread && process.versions.electron ? await import('electron') : {};

/** Reads one entry of a zip (a jar) with positioned reads, so big jars aren't loaded whole. */
export function readZipEntry(file, name, maxOutputLength) {
  return readZip(file, { name, maxOutputLength, local: !!maxOutputLength });
}

export function readSmallJar(file) {
  return readZip(file, { verify: true, maxOutputLength: 1024 * 1024 });
}

function readZip(file, { name, verify = false, maxOutputLength, local = false }) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const fd = fs.openSync(file, local ? O_RDONLY | (O_NOFOLLOW ?? 0) | (O_NONBLOCK ?? 0) : 'r');
  try {
    const read = (len, pos) => {
      const buf = Buffer.alloc(len);
      return buf.subarray(0, fs.readSync(fd, buf, 0, len, pos));
    };
    const stat = fs.fstatSync(fd);
    if (local && !stat.isFile()) return null;
    const size = stat.size;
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
    names = (regularOnly ? entries(modsDir, 4096) : fs.readdirSync(modsDir, { withFileTypes: true }))
      .filter((entry) => /\.jar$/i.test(entry.name) && (!regularOnly || entry.isFile()))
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

function preventsInstall(version, mod) {
  return version && version !== mod.version && !shouldUpdate(version, mod.version);
}

// The second is the Microsoft Store launcher's.
const PROFILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'];

function vanilla(root, otherOwners) {
  const out = [];
  for (const f of PROFILES) {
    for (const [profileId, p] of Object.entries(readJson(path.join(root, f))?.profiles ?? {})) {
      const id = p?.lastVersionId;
      if (!p || typeof p !== 'object') continue;
      const gameDir = p.gameDir || root;
      if (typeof gameDir !== 'string' || !path.isAbsolute(gameDir)) continue;
      const dir = path.resolve(gameDir);
      const fabric = typeof id === 'string' && /^fabric-loader-[^-]+-(.+)$/.exec(id);
      if (!fabric && (typeof id !== 'string' || !/^\d/.test(id))) {
        otherOwners.push({ dir, profileId });
        continue;
      }
      const name = p.name || (p.type === 'latest-release' ? 'Latest release' : id);
      out.push({
        launcher: 'Minecraft Launcher',
        profileId,
        versionId: id,
        name,
        dir,
        mc: fabric ? fabric[1] : id,
        fabric: !!fabric,
        loader: fabric ? 'Fabric' : /^\d+\.\d+(?:\.\d+)?$/.test(id) ? 'Vanilla' : null,
      });
    }
  }
  return out;
}

function curseforgeInstance(dir) {
  const json = readJson(path.join(dir, 'minecraftinstance.json'));
  if (typeof json?.gameVersion !== 'string') return null;
  const type = json.baseModLoader?.name;
  const loader = typeof type === 'string' ? loaderName(type.split('-')[0]) : null;
  return {
    launcher: 'CurseForge',
    name: (typeof json.name === 'string' && json.name) || path.basename(dir),
    dir,
    mc: json.gameVersion ?? null,
    loader,
    fabric: loader === 'Fabric',
  };
}

function curseforge(root) {
  return subdirs(root).map(curseforgeInstance).filter(Boolean);
}

const MODRINTH = 'Modrinth App';
const customLibraries = new Map();

// Opening a closed WAL database even read-only can create -wal and -shm files.
// Only use immutable mode for a checkpointed database. Live logs need SQLite's normal locking.
function indexLocation(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const header = Buffer.alloc(20);
    if (!fs.fstatSync(fd).isFile() || fs.readSync(fd, header) !== header.length) return null;
    if (header[18] !== 2) return file;
    const wal = fs.lstatSync(`${file}-wal`, { throwIfNoEntry: false });
    if (!wal) return `${pathToFileURL(file).href}?immutable=1`;
    const shm = fs.lstatSync(`${file}-shm`, { throwIfNoEntry: false });
    return wal.isFile() && shm?.isFile() ? file : null;
  } finally {
    fs.closeSync(fd);
  }
}

function modrinthIndex(root) {
  let base = root;
  const profiles = new Map();
  const file = path.join(root, 'app.db');
  let db;
  try {
    const location = indexLocation(file);
    if (!location) return { base: customLibraries.get(root) ?? root, profiles };
    db = new DatabaseSync(location, { readOnly: true });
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
    for (const row of db.prepare(`${sql} LIMIT 4096`).iterate()) profiles.set(row.path, row);
  } catch (e) {
    // SQLITE_BUSY or SQLITE_LOCKED on refocus must not switch a custom library back to the default.
    if (e.code === 'ENOENT') customLibraries.delete(root);
    else if (e.errcode === 5 || e.errcode === 6) base = customLibraries.get(root) ?? root;
  } finally {
    db?.close();
  }
  return { base, profiles };
}

function modrinth(root, recovered, otherOwners) {
  const { base, profiles } = modrinthIndex(root);
  const library = path.join(base, 'profiles');
  const out = [];
  for (const entry of entries(library, 4096)) {
    const leaf = entry.name;
    const dir = path.join(library, leaf);
    if (entry.isSymbolicLink()) {
      // Count linked games for sharing without inspecting their jars or authorizing actions.
      otherOwners.push({ dir });
      continue;
    }
    if (!entry.isDirectory()) continue;
    const modsDir = path.join(dir, 'mods');
    const row = profiles.get(leaf);
    try {
      const mods = fs.lstatSync(modsDir, { throwIfNoEntry: false });
      if (!row && !mods?.isDirectory()) continue;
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
      loader: loaderName(row?.mod_loader),
      fabric: row ? row.mod_loader === 'fabric' : null,
    });
  }
  return out;
}

function linkedModsMessage() {
  return t("Can't verify the mod files. Check for links in the mods folder or manage this instance in your launcher.");
}

function modsBlocker(dir, recovered) {
  try {
    dir = path.resolve(dir);
    const mods = path.join(dir, 'mods');
    const game = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!game) return recovered ? linkedModsMessage() : null;
    if (!game.isDirectory()) return linkedModsMessage();
    const folder = fs.lstatSync(mods, { throwIfNoEntry: false });
    if (!folder) return recovered ? linkedModsMessage() : null;
    if (!folder.isDirectory()) return linkedModsMessage();
    fs.realpathSync.native(mods);
    const files = entries(mods, 4097);
    if (files.length > 4096) return linkedModsMessage();
    if (files.some((entry) => /\.jar(?:\.part)?$/i.test(entry.name) && !entry.isFile())) return linkedModsMessage();
    return null;
  } catch {
    return linkedModsMessage();
  }
}

// A migrated game can have records from two launchers. Check the enclosing pack as well as the game itself.
function gameRecords(dir) {
  const leaf = path.basename(dir);
  const parent = path.dirname(dir);
  return [
    leaf === 'instance' && launcherInstance(parent),
    /^\.?minecraft$/.test(leaf) && prismInstance(parent, t('Folder')),
    versionProfile(dir, t('Folder')),
    launcherInstance(dir),
    curseforgeInstance(dir),
  ].filter((record) => record?.dir === dir);
}

export function folderInstance(dir) {
  dir = path.resolve(dir);
  // Preserve the selected path for link checks. A real-path alias is only useful for deduplication.
  try {
    if (fs.lstatSync(dir).isSymbolicLink())
      return { dir, launcher: t('Folder'), name: path.basename(dir), linked: true };
  } catch {
    return { dir, launcher: t('Folder'), name: path.basename(dir), fabric: null };
  }
  const parent = path.dirname(dir);
  const leaf = path.basename(dir);
  const version = versionProfile(dir, t('Folder'));
  if (version) return version;
  const pack = gameRecords(dir)[0] ?? prismInstance(dir, t('Folder')) ?? launcherInstance(dir);
  if (pack) return pack;
  // A broken or incomplete launcher record is not permission to fall back to a leftover Fabric API.
  const manual =
    path.basename(parent) !== 'versions' &&
    leaf !== 'instance' &&
    !(/^\.?minecraft$/.test(leaf) && fs.existsSync(path.join(parent, 'mmc-pack.json'))) &&
    !['instance.json', 'minecraftinstance.json', 'mmc-pack.json', 'versions', ...PROFILES].some((name) =>
      fs.existsSync(path.join(dir, name)),
    );
  const versions = manual ? cachedVersions(dir) : new Set();
  return {
    manual: manual && !!versions && versions.size <= 1,
    launcher: t('Folder'),
    name: path.basename(dir),
    dir,
    mc: versions?.size === 1 ? [...versions][0] : null,
    fabric: null,
  };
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
    ...additionalRoots(home, platform, env, data),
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
export function scan(roots, folders, mods, includeOwners = false) {
  const otherOwners = [];
  const libraries = new Set();
  const recovered = new Map();
  const readers = {
    vanilla: (root) => vanilla(root, otherOwners),
    prism: (root) => prism(root, libraries),
    multimc: (root) => prism(root, libraries, 'MultiMC', 'multimc.cfg'),
    polymc: (root) => prism(root, libraries, 'PolyMC', 'polymc.cfg'),
    modrinth: (root) => modrinth(root, recovered, otherOwners),
    curseforge,
  };
  const bases = mcBases(mods);
  const span = bases.length > 1 ? t('{from} to {to}', { from: bases[0], to: bases.at(-1) }) : bases[0];
  const found = [];
  for (const [kind, read] of Object.entries(readers)) {
    for (const root of roots[kind] ?? []) {
      try {
        found.push(...read(root));
      } catch {
        // A launcher may be updating its library.
      }
    }
  }
  const fallback = [];
  const readPack = (dir) => {
    // Prism and PolyMC also use mmc-pack.json. A library search only infers the launcher.
    const pack = prismInstance(dir, 'MultiMC');
    return pack ? { ...pack, inferredLauncher: true } : curseforgeInstance(dir);
  };
  for (const i of extraProfiles(roots, readPack, t('Game folder'), t('Running game'))) {
    if (i.fabric == null) fallback.push(i);
    else found.push(i);
  }
  const managed = new Map();
  for (const i of found) {
    if (i.launcher !== MODRINTH) continue;
    const target = physicalPath(i.dir);
    if (!managed.has(target) || i.fabric !== null) managed.set(target, i);
  }
  // An indexed Modrinth profile supersedes its recovery record, never another launcher's profile.
  const profiles = found.filter((i) => i.launcher !== MODRINTH || managed.get(physicalPath(i.dir)) === i);
  const manual = folders.filter((dir) => typeof dir === 'string' && path.isAbsolute(dir)).map(folderInstance);
  manual.sort((a, b) => Number(!!a.linked) - Number(!!b.linked));
  const rows = distinctProfiles(profiles, [...manual, ...fallback], otherOwners);
  if (includeOwners) return [...rows, ...otherOwners];
  const inspected = new Map();
  const contents = new Map();
  return rows
    .map((i) => {
      if (!inspected.has(i.dir)) {
        const unsafe = modsBlocker(i.dir, i.recovered);
        const game = physicalPath(i.dir);
        if (!unsafe && !contents.has(game))
          contents.set(game, recovered.get(i.dir) ?? jars(i.dir, { regularOnly: true }));
        inspected.set(i.dir, {
          unsafe,
          all: unsafe ? [] : contents.get(game),
          records: unsafe ? [] : gameRecords(i.dir),
        });
      }
      const { all, unsafe, records } = inspected.get(i.dir);
      const has = (id) => all.some((j) => j.ids.includes(id));
      const apis = all.filter((j) => j.ids.includes('fabric-api'));
      const api = apis.length === 1 ? /\+(\d+\.\d+(?:\.\d+)?)$/.exec(apis[0].version)?.[1] : null;
      const mc = i.mc ?? api ?? null;
      const mod = modFor(mods, mc);
      const verified =
        ((i.fabric === true && i.mc) || ((i.recovered || i.manual) && !i.shared && api && api === mc)) &&
        records.every((record) => record.fabric && record.mc === mc);
      const copies = all.filter((j) => j.ids[0] === MOD_ID);
      const protectedCopy = mod && copies.find((j) => preventsInstall(j.version, mod));
      const installed = (protectedCopy ?? copies[0])?.version ?? null;
      const occupied = mod?.file && occupiedTarget(all, mod.file);
      let blocker = null;
      if (i.fabric === false) blocker = t('Not a Fabric instance');
      else if (occupied) blocker = linkedModsMessage();
      else if (mods.length) {
        if (!mc && i.manual)
          blocker = t("Can't tell which Minecraft version this folder runs. Install Fabric API in it first.");
        else if (!verified || !/^\d+\.\d+(?:\.\d+)?$/.test(mc) || apis.length > 1 || (api && api !== mc))
          blocker = t('Could not verify Fabric and the Minecraft version. Check your launcher.');
        else if (!mod) blocker = t('Minecraft {mc}. Litescape needs {span}.', { mc, span });
      }
      return {
        ...i,
        mc,
        loader: i.loader ?? (verified ? 'Fabric' : null),
        mod,
        blocker: unsafe ?? blocker,
        unsafe: !!unsafe,
        key: JSON.stringify([i.key, mc, installed, !!i.shared, i.launcher, !!(unsafe || blocker)]),
        installed,
        update: mod && shouldUpdate(installed, mod.version),
        missing: DEPS.filter((d) => !has(d)),
      };
    })
    .sort((a, b) => (a.blocker ? 1 : 0) - (b.blocker ? 1 : 0) || a.name.localeCompare(b.name));
}

export async function installInstance({ key, dir, mc, mod, installed, blocker, recovered }, lookup) {
  if (blocker) throw new Error(blocker);
  if (!mod) throw new Error(t('This build has no mod jar for Minecraft {mc}', { mc }));
  if (preventsInstall(installed, mod)) throw new Error(t('The instance changed. Check the list and try again.'));
  const check = () => {
    const problem = modsBlocker(dir, recovered);
    if (problem) throw new Error(problem);
  };
  // The player can change the folder after discovery or while dependencies download.
  check();
  const revalidate = async (dependency) => {
    check();
    const current = await lookup(key);
    if (
      !current ||
      current.key !== key ||
      current.blocker ||
      current.dir !== dir ||
      (dependency && !current.missing.includes(dependency))
    )
      throw new Error(t('The instance changed. Check the list and try again.'));
    check();
  };
  await installDeps(dir, mc, DEPS, undefined, revalidate);
  await revalidate();
  install(dir, mod);
}

function occupiedTarget(all, target) {
  const name = path.basename(target).toLowerCase();
  return all.some((j) => path.basename(j.file).toLowerCase() === name && j.ids[0] !== MOD_ID);
}

/** Puts the bundled jar in the instance and removes any other copy of the mod, so Fabric never sees two. */
export function install(dir, mod, backup) {
  const problem = modsBlocker(dir);
  if (problem) throw new Error(problem);
  const modsDir = path.join(dir, 'mods');
  fs.mkdirSync(modsDir, { recursive: true });
  const target = path.join(modsDir, path.basename(mod.file));
  const part = path.join(modsDir, `${crypto.randomUUID()}.${path.basename(target)}.part`);
  const all = jars(dir, { regularOnly: true });
  const old = all.filter((j) => j.ids[0] === MOD_ID);
  if (occupiedTarget(all, target)) throw new Error(linkedModsMessage());
  // The private test server backs up its jars. A player instance would delete them permanently.
  if (!backup && old.some((j) => preventsInstall(j.version, mod)))
    throw new Error(t('The instance changed. Check the list and try again.'));
  for (const file of [target, part, ...old.map((j) => j.file)]) {
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(linkedModsMessage());
  }
  fs.copyFileSync(mod.file, part, fs.constants.COPYFILE_EXCL);
  try {
    const removeOld = backup ?? fs.rmSync;
    for (const j of old) removeOld(j.file);
    // Never replace an unrelated target that was missed by the inventory or appeared after the scan.
    fs.copyFileSync(part, target, fs.constants.COPYFILE_EXCL);
  } finally {
    fs.rmSync(part, { force: true });
  }
}

export function uninstall(dir, remove = fs.rmSync) {
  const problem = modsBlocker(dir);
  if (problem) throw new Error(problem);
  for (const j of jars(dir)) if (j.ids[0] === MOD_ID) remove(j.file);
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
    await check?.(slug);
    if (jars(dir, { regularOnly: true }).some((jar) => jar.ids.includes(slug)))
      throw new Error(t('The instance changed. Check the list and try again.'));
    const part = path.join(modsDir, `${crypto.randomUUID()}.${path.basename(target)}.part`);
    fs.writeFileSync(part, data, { flag: 'wx' });
    try {
      // A launcher may have written a different file to this exact name during the download.
      fs.copyFileSync(part, target, fs.constants.COPYFILE_EXCL);
    } finally {
      fs.rmSync(part, { force: true });
    }
  }
}

/** Adds a "Litescape" Fabric profile with its own game folder to the Minecraft Launcher, like Fabric's installer. */
export async function createInstance(root, mc, discover) {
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
  const gameDir = path.join(root, 'litescape');
  const otherOwners = [];
  const instances = discover ? await discover(true, true) : [...vanilla(root, otherOwners), ...otherOwners];
  const destination = modsDestination(gameDir);
  if (instances.some((i) => (i.profileId !== 'litescape' || i.shared) && modsDestination(i.dir) === destination))
    throw new Error(t('These profiles share a mods folder. Changes affect all of them.'));
  const problem = modsBlocker(gameDir);
  if (problem) throw new Error(problem);
  const versions = path.join(root, 'versions');
  const versionDir = path.join(versions, id);
  for (const dir of [versions, versionDir]) {
    const entry = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (entry && !entry.isDirectory()) throw new Error(linkedModsMessage());
  }
  for (const file of [...files, path.join(versionDir, `${id}.json`), path.join(versionDir, `${id}.jar`)]) {
    const entry = fs.lstatSync(file, { throwIfNoEntry: false });
    if (entry && (!entry.isFile() || entry.nlink !== 1)) throw new Error(linkedModsMessage());
  }
  fs.mkdirSync(versionDir, { recursive: true });
  fs.writeFileSync(path.join(versionDir, `${id}.json`), JSON.stringify(profile, null, 2));
  fs.writeFileSync(path.join(versionDir, `${id}.jar`), ''); // Fabric's installer leaves the same empty jar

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

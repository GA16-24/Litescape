import fs from 'node:fs';
import path from 'node:path';

export function readText(file) {
  let fd;
  try {
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
    fd = fs.openSync(file, O_RDONLY | (O_NOFOLLOW ?? 0) | (O_NONBLOCK ?? 0));
    const stat = fs.fstatSync(fd, { bigint: true });
    if (!stat.isFile() || stat.size > 2n * 1024n * 1024n) return null;
    const data = Buffer.alloc(Number(stat.size));
    if (fs.readSync(fd, data) !== data.length) return null;
    // Windows lacks O_NOFOLLOW. Also discard a launcher's replacement or partial rewrite during the read.
    const current = fs.lstatSync(file, { bigint: true });
    if (
      !current.isFile() ||
      current.dev !== stat.dev ||
      current.ino !== stat.ino ||
      current.size !== stat.size ||
      current.mtimeNs !== stat.mtimeNs
    )
      return null;
    return data.toString('utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export function readJson(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

export function entries(dir, limit) {
  const handle = fs.opendirSync(dir);
  const result = [];
  try {
    while (result.length < limit) {
      const entry = handle.readSync();
      if (!entry) break;
      result.push(entry);
    }
    return result;
  } finally {
    handle.closeSync();
  }
}

export function subdirs(dir, limit = 512) {
  try {
    return entries(dir, limit)
      .filter((d) => d.isDirectory())
      .map((d) => path.join(dir, d.name));
  } catch {
    return [];
  }
}

export function physicalPath(dir) {
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return dir;
  }
}

function directory(dir) {
  try {
    return fs.lstatSync(dir).isDirectory();
  } catch {
    return false;
  }
}

export function loaderName(type) {
  const types = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt', vanilla: 'Vanilla' };
  const key = typeof type === 'string' ? type.toLowerCase() : '';
  return Object.hasOwn(types, key) ? types[key] : null;
}

function profile(dir, launcher, name, mc, loader, confirmed = true) {
  return {
    dir,
    launcher,
    name: typeof name === 'string' && name.trim() ? name : path.basename(dir),
    mc: typeof mc === 'string' && /^\d+\.\d+(?:\.\d+)?$/.test(mc) ? mc : null,
    loader,
    fabric: loader && loader !== 'Fabric' ? false : confirmed && loader ? true : null,
  };
}

export function prismInstance(dir, launcher = 'Prism Launcher') {
  const pack = readJson(path.join(dir, 'mmc-pack.json'));
  if (!pack || (pack.components != null && !Array.isArray(pack.components))) return null;
  const component = (uid) => pack.components?.find((entry) => entry?.uid === uid);
  const minecraft = pack.components?.filter((entry) => entry?.uid === 'net.minecraft');
  const name = /^name=(.*)$/m.exec(readText(path.join(dir, 'instance.cfg')) ?? '')?.[1]?.trim() || path.basename(dir);
  const gameDir = ['minecraft', '.minecraft'].map((n) => path.join(dir, n)).find((d) => fs.existsSync(d));
  const loader = component('net.neoforged')
    ? 'NeoForge'
    : component('net.minecraftforge')
      ? 'Forge'
      : component('org.quiltmc.quilt-loader')
        ? 'Quilt'
        : component('net.fabricmc.fabric-loader')
          ? 'Fabric'
          : null;
  return profile(
    gameDir ?? path.join(dir, '.minecraft'),
    launcher,
    name,
    minecraft?.length === 1 ? minecraft[0].version : null,
    loader,
  );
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

export function prism(root, libraries, launcher = 'Prism Launcher', file = 'prismlauncher.cfg') {
  const cfg = readText(path.join(root, file)) ?? '';
  const primary = qtString(/^InstanceDir=(.*)$/m.exec(cfg)?.[1].trim() ?? '') || 'instances';
  const instances = [];
  for (const dir of [primary, ...additionalPrismDirs(cfg).slice(0, 64)]) {
    const library = path.resolve(root, dir);
    const key = physicalPath(library);
    if (libraries.has(key)) continue;
    libraries.add(key);
    for (const folder of subdirs(library)) {
      const instance = prismInstance(folder, launcher);
      if (instance) instances.push(instance);
    }
  }
  return instances;
}

export function launcherInstance(dir) {
  const info = readJson(path.join(dir, 'instance.json'));
  if (typeof info?.launcher?.name === 'string' && typeof info.id === 'string') {
    const loader = info.launcher.loaderVersion;
    return profile(dir, 'ATLauncher', info.launcher.name, info.id, loader ? loaderName(loader.type) : 'Vanilla');
  }
  const version = info?.game_configuration?.version;
  const game = path.join(dir, 'instance');
  if (!version || typeof info.name !== 'string' || !directory(game)) return null;
  const loaders = version.modloaders;
  const type = Array.isArray(loaders) && loaders.length === 1 ? loaderName(loaders[0]?.type) : null;
  return profile(game, 'GDLauncher', info.name, version.release, loaders?.length === 0 ? 'Vanilla' : type);
}

export function hmclLibraries(home) {
  const roots = [];
  for (const file of ['game-directories.json', 'user-game-directories.json']) {
    const dirs = readJson(path.join(home, 'config', file))?.directories;
    if (!Array.isArray(dirs)) continue;
    for (const item of dirs.slice(0, 32)) {
      if (typeof item?.path !== 'string' || !item.path.trim()) continue;
      if (path.isAbsolute(item.path)) roots.push(item.path);
      else if (file === 'game-directories.json') roots.push(path.resolve(home, '..', item.path));
    }
  }
  for (const name of ['hmcl.json', '.hmcl.json']) {
    const file = path.resolve(home, '..', name);
    const configs = readJson(file)?.configurations;
    if (configs && typeof configs === 'object') {
      for (const config of Object.values(configs).slice(0, 32)) {
        const value = config?.gameDir ?? config?.path;
        if (typeof value === 'string' && value.trim()) roots.push(path.resolve(home, '..', value));
      }
    }
  }
  return roots;
}

export function pclLibraries(value) {
  return value
    .split('|')
    .slice(0, 32)
    .map((entry) => entry.split('>')[1])
    .filter((p) => p && path.win32.isAbsolute(p));
}

export function gdLibrary(home, override) {
  const value = override || readText(path.join(home, 'runtime_path_override'))?.trim();
  return path.join(value && path.isAbsolute(value) ? value : path.join(home, 'data'), 'instances');
}

function manifest(data) {
  if (typeof data?.id !== 'string') return null;
  const libraries = Array.isArray(data.libraries) ? data.libraries : [];
  const patches = Array.isArray(data.patches) ? data.patches : [];
  if (!libraries.length && !patches.length) return null;
  const names = [...libraries, ...patches].map((item) => item?.name ?? item?.id).filter((n) => typeof n === 'string');
  const has = (pattern) => names.some((name) => pattern.test(name));
  const loader = has(/^net\.neoforged:|^neoforge$/)
    ? 'NeoForge'
    : has(/^net\.minecraftforge:|^forge$/)
      ? 'Forge'
      : has(/^org\.quiltmc:quilt-loader:|^quilt$/)
        ? 'Quilt'
        : has(/^net\.fabricmc:fabric-loader:|^fabric$/)
          ? 'Fabric'
          : null;
  const games = patches.filter((p) => p?.id === 'game');
  const versions = new Set([data.inheritsFrom, games[0]?.version, data.clientVersion].filter(Boolean));
  const valid = games.length === 0 || (games.length === 1 && games[0].version);
  const mc = valid && versions.size === 1 ? [...versions][0] : null;
  return { mc, loader };
}

function gameFiles(dir) {
  const options = readText(path.join(dir, 'options.txt'));
  if (!options || !/^(?:version:\d+|key_key\.\w+:|renderDistance:\d+)/m.test(options)) return false;
  return ['mods', 'saves', 'resourcepacks', '.fabric'].some((name) => directory(path.join(dir, name)));
}

export function cachedVersions(dir) {
  const versions = new Set();
  try {
    const caches = entries(path.join(dir, '.fabric', 'remappedJars'), 17);
    if (caches.length > 16) return null;
    for (const cache of caches) {
      if (!cache.isDirectory()) continue;
      const mc = /^minecraft-(\d+\.\d+(?:\.\d+)?)-\d/.exec(cache.name)?.[1];
      if (mc) versions.add(mc);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') return null;
  }
  return versions;
}

function portable(dir, source) {
  const leaf = path.basename(dir);
  const name = /^\.?minecraft$/.test(leaf) ? path.basename(path.dirname(dir)) : leaf;
  const versions = cachedVersions(dir);
  return profile(
    dir,
    source,
    name,
    versions?.size === 1 ? [...versions][0] : null,
    versions?.size ? 'Fabric' : null,
    false,
  );
}

export function versionProfile(dir, source) {
  if (path.basename(path.dirname(dir)) !== 'versions') return null;
  const name = path.basename(dir);
  const data = readJson(path.join(dir, `${name}.json`));
  const version = manifest(data);
  if (!version || data.id !== name) return null;
  const pcl = readText(path.join(dir, 'PCL', 'Setup.ini'));
  const hmcl = readJson(path.join(dir, '.hmcl', 'config', 'instance-game-settings.json'));
  const legacy = readJson(path.join(dir, 'hmclversion.cfg'));
  const modpack = readText(path.join(dir, 'modpack.cfg')) !== null;
  const launcher = pcl ? 'PCL2' : hmcl || legacy || modpack ? 'HMCL' : source;
  const indie = /^VersionArgumentIndieV2:(True|False)\s*$/im.exec(pcl)?.[1].toLowerCase();
  const isolated = pcl
    ? indie
      ? indie === 'true'
      : /^VersionArgumentIndie:1\s*$/m.test(pcl)
    : hmcl
      ? Array.isArray(hmcl.overrideProperties) &&
        hmcl.overrideProperties.includes('runningDirectory') &&
        !hmcl.runningDirectory
      : legacy?.gameDirType === 1 && legacy.usesGlobal !== true;
  const root = path.dirname(path.dirname(dir));
  const shared = pcl
    ? indie === 'false' || (!indie && /^VersionArgumentIndie:2\s*$/m.test(pcl))
    : !hmcl && legacy?.gameDirType === 0 && legacy.usesGlobal !== true;
  if (pcl && (hmcl || legacy || modpack)) return profile(dir, launcher, name, version.mc, version.loader, false);
  if (modpack) return profile(dir, launcher, name, version.mc, version.loader);
  if (shared) return { ...profile(root, launcher, name, version.mc, version.loader), shared: true };
  if (!isolated && !gameFiles(dir)) return null;
  return profile(dir, launcher, name, version.mc, version.loader, isolated);
}

const skip =
  /^(assets|backups|cache|config|libraries|logs|mods|natives|node_modules|resourcepacks|runtime|saves|screenshots|shaderpacks)$/i;

// Breadth first. Never follow a discovered symlink or walk into worlds and mod contents.
export function searchLibrary(root, source, readPack, limit = 384) {
  const queue = [[path.resolve(root), 0]];
  const results = [];
  for (const [dir, depth] of queue) {
    if (!directory(dir)) continue;
    const pack = launcherInstance(dir) ?? readPack(dir);
    if (pack) {
      if (pack.dir !== dir && !directory(pack.dir)) continue;
      results.push(pack);
      continue;
    }
    const version = versionProfile(dir, source);
    if (version) {
      if (version.dir === dir || depth >= 2) results.push(version);
    } else if (gameFiles(dir)) results.push(portable(dir, source));
    if (version || depth === 4 || queue.length >= limit) continue;
    for (const child of subdirs(dir, limit)) {
      const name = path.basename(child);
      if (skip.test(name) || (name.startsWith('.') && name !== '.minecraft')) continue;
      queue.push([child, depth + 1]);
      if (queue.length === limit) break;
    }
  }
  return results;
}

export function additionalRoots(home, platform, env, data) {
  const flatpak = (app, folder) => path.join(home, '.var', 'app', app, 'data', folder);
  const linux = platform === 'linux';
  return {
    multimc: [data('MultiMC'), path.join(home, 'MultiMC'), ...(linux ? [data('multimc')] : [])],
    polymc: [data('PolyMC'), ...(linux ? [flatpak('org.polymc.PolyMC', 'PolyMC')] : [])],
    atlauncher: [
      data('ATLauncher'),
      ...(linux ? [data('atlauncher'), flatpak('com.atlauncher.ATLauncher', 'ATLauncher')] : []),
    ],
    gdlauncher: [data('gdlauncher_carbon')],
    gdRuntime: env.GDL_RUNTIME_PATH && path.isAbsolute(env.GDL_RUNTIME_PATH) ? [env.GDL_RUNTIME_PATH] : [],
    hmcl: [
      data(platform === 'win32' ? '.hmcl' : 'hmcl'),
      path.join(home, '.hmcl'),
      ...[env.HMCL_USER_HOME, env.HMCL_LOCAL_HOME].filter((p) => p && path.isAbsolute(p)),
    ],
    portable: [path.join(home, '.minecraft'), path.join(home, 'Minecraft'), path.join(home, 'Games', 'Minecraft')],
  };
}

export function extraProfiles(roots, readPack, source, running) {
  const results = [];
  const searched = new Set();
  function add(root, label, limit) {
    if (!directory(root)) return;
    const key = physicalPath(root);
    if (searched.has(key)) return;
    searched.add(key);
    results.push(...searchLibrary(root, label, readPack, limit));
  }
  for (const base of roots.atlauncher ?? []) {
    for (const folder of ['instances', 'Instances']) add(path.join(base, folder), 'ATLauncher');
  }
  for (const home of roots.gdlauncher ?? []) add(gdLibrary(home, roots.gdRuntime?.[0]), 'GDLauncher');
  for (const home of roots.hmcl ?? []) {
    for (const root of hmclLibraries(home)) add(root, 'HMCL');
  }
  for (const root of roots.pcl ?? []) add(root, 'PCL2');
  for (const root of roots.library ?? []) add(root, source, 1024);
  for (const root of roots.vanilla ?? []) add(root, source);
  for (const root of roots.portable ?? []) add(root, source);
  for (const root of roots.running ?? []) add(root, running, 1);
  return results;
}

// Profile identity is separate from the game directory. Two profiles can share one mods folder.
export function modsDestination(dir) {
  return physicalPath(path.join(physicalPath(dir), 'mods'));
}

export function distinctProfiles(profiles, fallback, otherOwners = []) {
  const seen = new Set();
  const games = new Set();
  const destinations = new Map();
  const reserved = new Set(otherOwners.map((owner) => modsDestination(owner.dir)));
  const rows = [];
  function add(i, weak) {
    if (typeof i.dir !== 'string' || !path.isAbsolute(i.dir) || typeof i.name !== 'string') return;
    i = { ...i, dir: path.resolve(i.dir) };
    const game = fs.existsSync(i.dir)
      ? physicalPath(i.dir)
      : path.join(physicalPath(path.dirname(i.dir)), path.basename(i.dir));
    if (weak && games.has(game)) return;
    const leaf = path.basename(i.dir);
    const profile = /^\.?minecraft$/.test(leaf) ? path.join(physicalPath(path.dirname(i.dir)), leaf) : game;
    const key = JSON.stringify([profile, game, i.name, i.mc, i.fabric, i.loader, i.profileId, i.versionId]);
    if (seen.has(key)) return;
    seen.add(key);
    const row = { ...i, key };
    games.add(game);
    // A linked mods folder blocks that profile, but its writable sibling also needs a warning.
    const destination = physicalPath(path.join(game, 'mods'));
    if (reserved.has(destination)) row.shared = true;
    const previous = destinations.get(destination);
    if (previous) {
      previous.shared = true;
      row.shared = true;
    }
    destinations.set(destination, row);
    rows.push(row);
  }
  for (const i of profiles) add(i, false);
  for (const i of fallback) add(i, true);
  return rows;
}

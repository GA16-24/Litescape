// Offline Java block names. Only the launcher coordinates and digests ship with Desktop.
import { hash } from 'node:crypto';
import path from 'node:path';
import { readText, subdirs } from './discovery.js';
import { namesOf } from './farm.js';
import { defaultRoots, readZipEntry } from './instances.js';
import { languages } from './language-hashes.js';

export function gameRoots(configured, roots = defaultRoots()) {
  return [
    ...new Set([
      ...roots.vanilla,
      ...roots.prism,
      ...roots.multimc,
      ...roots.polymc,
      ...roots.modrinth.map((dir) => path.join(dir, 'meta')),
      ...roots.curseforge.map((dir) => path.resolve(dir, '../Install')),
      ...roots.portable,
      ...roots.atlauncher,
      ...configured.filter((dir) => path.isAbsolute(dir)).slice(0, 64),
    ]),
  ];
}

function* clients(root, version) {
  const versions = path.join(root, 'versions');
  yield path.join(versions, version, `${version}.jar`);
  yield path.join(root, 'libraries', 'com', 'mojang', 'minecraft', version, `minecraft-${version}-client.jar`);
  // Modrinth App appends the loader version to both the folder and the jar name.
  for (const dir of subdirs(versions)
    .filter((d) => path.basename(d).startsWith(`${version}-`))
    .slice(0, 8))
    yield path.join(dir, `${path.basename(dir)}.jar`);
}

export function blockLabels(text) {
  const names = {};
  for (const [key, value] of Object.entries(text)) {
    const id = /^block\.minecraft\.([a-z0-9_]+)$/.exec(key)?.[1];
    if (!id || typeof value !== 'string' || !value.trim()) continue;
    names[`minecraft:${id}`] = value;
    // A wall banner uses the standing banner's translation key.
    if (id.endsWith('_banner') && !id.endsWith('_wall_banner'))
      names[`minecraft:${id.replace(/_banner$/, '_wall_banner')}`] = value;
  }
  return names;
}

export function vanillaNames(roots, version, lang, pins = languages) {
  const line = Object.hasOwn(pins, version) && pins[version];
  if (!line || !Object.hasOwn(line, lang)) return null;
  const digest = line[lang];
  for (const root of roots) {
    if (lang === 'en_us') {
      for (const file of clients(root, version)) {
        try {
          const data = readZipEntry(file, 'assets/minecraft/lang/en_us.json', 2 * 1024 * 1024);
          if (data && hash('sha256', data) === digest) return blockLabels(JSON.parse(data));
        } catch {} // Another launcher may have an intact client.
      }
    } else {
      const text = readText(path.join(root, 'assets', 'objects', digest.slice(0, 2), digest));
      if (text && hash('sha1', text) === digest) return blockLabels(JSON.parse(text));
    }
  }
  return null;
}

/** The table comes from the running game's complete resource stack. A schematic's data version only affects decoding. */
export function gameNames(table, version, lang, roots, search = false, pins = languages) {
  // The flat response feeds standalone exports. Only the viewer can request local lookup data.
  if (!search) return namesOf(table, lang);
  const active = table?.dir ? path.basename(table.dir) : version;
  const read = (code) => {
    const saved = { ...namesOf(table, code) };
    // Older tables have no provenance. Never guess from a label that happens to match English.
    for (const id of Object.keys(table?.inheritedEnglish?.[code] ?? {})) delete saved[id];
    const vanilla = vanillaNames(roots, active, code, pins);
    const names = { ...vanilla, ...saved };
    const aliases = {};
    if (vanilla) for (const [id, label] of Object.entries(vanilla)) if (names[id] !== label) aliases[id] = label;
    return { names, aliases };
  };
  const local = read(lang);
  if (lang === 'en_us') return { version: active, names: local.names, aliases: [local.aliases] };
  const english = read('en_us');
  return { version: active, names: local.names, english: english.names, aliases: [local.aliases, english.aliases] };
}

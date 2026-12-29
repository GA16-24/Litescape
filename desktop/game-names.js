// Only launcher coordinates and digests ship with Desktop. Recheck cached files on each read.
import { hash } from 'node:crypto';
import path from 'node:path';
import { blockLabels, localizedNames } from '../src/client/resources/web/official-names.js';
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

export function vanillaNames(roots, version, lang, pins = languages, cache) {
  const line = Object.hasOwn(pins, version) && pins[version];
  if (!line || !Object.hasOwn(line, lang)) return null;
  const digest = line[lang];
  if (cache) {
    const text = readText(path.join(cache, digest));
    if (text && hash(lang === 'en_us' ? 'sha256' : 'sha1', text) === digest) return blockLabels(JSON.parse(text));
  }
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
export function gameNames(table, version, lang, roots, search = false, pins = languages, cache) {
  // The flat response feeds standalone exports. Only the viewer can request local lookup data.
  if (!search) return namesOf(table, lang);
  const active = table?.dir ? path.basename(table.dir) : version;
  const read = (code, english) => {
    const saved = { ...namesOf(table, code) };
    for (const id of Object.keys(table?.inheritedEnglish?.[code] ?? {})) delete saved[id];
    const vanilla = vanillaNames(roots, active, code, pins, cache);
    // New tables explicitly identify inherited labels. Respect intentional pack overrides in those tables.
    const names = localizedNames(saved, table?.inheritedEnglish ? null : english, vanilla);
    const aliases = {};
    if (vanilla) for (const [id, label] of Object.entries(vanilla)) if (names[id] !== label) aliases[id] = label;
    return { names, aliases, verified: !!vanilla };
  };
  const english = read('en_us');
  const local = lang === 'en_us' ? english : read(lang, english.names);
  const available = Object.hasOwn(pins, active) && Object.hasOwn(pins[active], lang);
  return {
    version: active,
    names: local.names,
    english: local === english ? undefined : english.names,
    aliases: local === english ? [local.aliases] : [local.aliases, english.aliases],
    download: available && !local.verified,
  };
}

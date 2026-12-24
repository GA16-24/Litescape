// Run node website/downloads.mjs when updating the website's published version.
// Pin links and sizes together so visitors don't need the GitHub API or its rate limit.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { packages } from './public/platform.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

export function catalog(release) {
  const version = JSON.parse(read('./fixtures/state.json')).version.split('+')[0];
  if (release.draft || release.prerelease || release.tag_name !== `v${version}`)
    throw new Error(`Expected published release v${version}`);

  function sizeOf(name) {
    const item = release.assets.find((asset) => asset.name === name);
    if (item?.state !== 'uploaded' || !Number.isSafeInteger(item.size) || item.size <= 0)
      throw new Error(`Missing or incomplete upload: ${name}`);
    return Number(item.size);
  }

  const files = {};
  const minecraft = {};
  for (const suffix of Object.values(packages).flat().sort()) {
    const name = `Litescape-${version}-${suffix}`;
    files[name] = sizeOf(name);
  }
  for (const line of readdirSync(new URL('../versions/', import.meta.url)).sort()) {
    if (!/^\d+(\.\d+)+$/.test(line)) continue;
    const name = `litescape-${version}+${line}.jar`;
    sizeOf(name);
    const properties = read(`../versions/${line}/gradle.properties`);
    for (const [, game] of properties.matchAll(/^test\.([\d.]+)=/gm)) minecraft[game] = name;
  }
  return { version, files, minecraft };
}

if (import.meta.main) {
  const response = await fetch('https://api.github.com/repos/GA16-24/Litescape/releases/latest');
  if (!response.ok) throw new Error(`GitHub release: HTTP ${response.status}`);
  const data = catalog(await response.json());
  writeFileSync(new URL('./public/downloads.json', import.meta.url), `${JSON.stringify(data, null, 2)}\n`);
}

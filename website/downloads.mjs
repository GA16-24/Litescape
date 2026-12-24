// Run node website/downloads.mjs when updating the website's published version.
// Pin links and sizes together so visitors don't need the GitHub API or its rate limit.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const version = JSON.parse(read('./fixtures/state.json')).version.split('+')[0];
const response = await fetch(`https://api.github.com/repos/GA16-24/Litescape/releases/tags/v${version}`);
if (!response.ok) throw new Error(`Release v${version}: HTTP ${response.status}`);
const release = await response.json();
if (release.draft || release.prerelease || release.tag_name !== `v${version}`)
  throw new Error('Expected a published release');

const files = {};
const minecraft = {};
for (const { name, size, state } of release.assets) {
  if (state !== 'uploaded' || !size) throw new Error(`Incomplete upload: ${name}`);
  if (name.startsWith(`Litescape-${version}-`)) files[name] = size;
  if (!name.startsWith(`litescape-${version}+`) || !name.endsWith('.jar')) continue;
  const line = name.slice(name.indexOf('+') + 1, -4);
  if (!/^\d+(\.\d+)+$/.test(line)) throw new Error(`Unexpected jar: ${name}`);
  const properties = read(`../versions/${line}/gradle.properties`);
  for (const [, game] of properties.matchAll(/^test\.([\d.]+)=/gm)) minecraft[game] = name;
}

writeFileSync(
  new URL('./public/downloads.json', import.meta.url),
  `${JSON.stringify({ version, files, minecraft }, null, 2)}\n`,
);

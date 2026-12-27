// Reads, compares or replaces schematic blocks for farmwindow.js in a process of its own. A big
// build's file takes hundreds of MB while it's read, and all of it goes back to the system when farmwindow.js ends this process.
import { hash } from 'node:crypto';
import { readLitematic } from '../src/client/resources/web/schematic.js';
import { counts } from '../src/client/resources/web/sections.js';
import { replacements } from './farm.js';
import { blockId, gunzip, parse, readSchematic, readSchematicFile, stateKey } from './litematic.js';
import { blockDigest, replaceBlocks, replaceCells } from './replace.js';

process.parentPort.once('message', async ({ data }) => {
  try {
    if (data.baseline) {
      const { compareSchematics } = await import('../src/client/resources/web/schematic-diff.js');
      const before = readSchematic(data.baseline);
      const s = read(data.candidate);
      return process.parentPort.postMessage({ s, result: compareSchematics(before, s) });
    }
    if (typeof data === 'string') process.parentPort.postMessage({ s: read(data) });
    else if (data.verify) {
      const { gz, modified } = readSchematicFile(data.file);
      const blocks = blockDigest(storedFile(gz));
      process.parentPort.postMessage({ revision: hash('sha256', gz), modified, blocks });
    } else process.parentPort.postMessage(replaced(data));
  } catch (e) {
    process.parentPort.postMessage({ error: e.message, code: e.code });
  }
});

// Copies can preserve the modification time. Identify the exact bytes that supplied the preview's palette.
function read(file) {
  const { gz, modified } = readSchematicFile(file);
  return { ...parse(gz), modified, revision: hash('sha256', gz) };
}

function storedFile(gz) {
  const raw = gunzip(gz);
  return { ...readLitematic(raw, undefined, true), raw };
}

// A material has one final block ID across all its used states. A round trip can change just some properties.
function preview(gz, table, list, stored) {
  const source = storedFile(gz);
  const swaps = replacements(source, table, list);
  if (!swaps || swaps.size !== list.length || swaps.has('minecraft:air')) return {};
  const used = source.storedCounts ?? counts(source.blocks, source.palette.length);
  const targets = new Map();
  let edits = 0;
  for (const [i, entry] of source.palette.entries()) {
    const from = blockId(entry);
    const key = stateKey(entry);
    const to = swaps.get(key);
    if (to) {
      if (!used[i] || to.n === 'minecraft:air') return {};
      if (key === (to.p ? `${to.n}[${to.p}]` : to.n)) return { unchanged: true };
      edits += used[i];
    }
    if (!used[i]) continue;
    const target = to?.n ?? from;
    if (targets.has(from) && targets.get(from) !== target) return { invalid: true };
    targets.set(from, target);
  }
  if (edits !== stored) return { invalid: true };
  const blocks = blockDigest(source, swaps, table);
  return blocks ? { swaps, blocks } : { unsafeEntity: true };
}

/** The .litematic at `file` with the swaps `list` (see replacements) as gzipped bytes, if it's still the same file. */
function replaced({ file, modified, revision, table, list, studio, stored, cells, shifts, preflight }) {
  const { gz, modified: now } = readSchematicFile(file);
  if (String(now) !== modified || hash('sha256', gz) !== revision) return { changed: true };
  if ((preflight || shifts !== undefined) && cells === undefined) return { invalid: true };
  if (cells !== undefined) {
    if (studio !== true || !Array.isArray(list) || list.length) return { invalid: true };
    const result = replaceCells(storedFile(gz), table, cells, stored, shifts, preflight);
    if (result.out) result.revision = hash('sha256', result.out);
    return result;
  }
  if (studio) {
    const expected = preview(gz, table, list, stored);
    if (!expected.swaps) return expected;
    const { swaps, blocks } = expected;
    const out = replaceBlocks(gz, swaps);
    return { out, blocks, revision: hash('sha256', out) };
  }
  // This version opened in the viewer, so its blocks were checked there.
  return { out: replaceBlocks(gz, (palette) => replacements({ palette }, table, list)) };
}

// Reads one schematic for farmwindow.js in a process of its own, or makes a copy of one with blocks replaced. A big
// build's file takes hundreds of MB while it's read, and all of it goes back to the system when farmwindow.js ends this process.
import { hash } from 'node:crypto';
import { replacements } from './farm.js';
import { parse, readSchematicFile } from './litematic.js';
import { replaceBlocks } from './replace.js';

process.parentPort.once('message', ({ data }) => {
  try {
    process.parentPort.postMessage(typeof data === 'string' ? { s: read(data) } : replaced(data));
  } catch (e) {
    process.parentPort.postMessage({ error: e.message, code: e.code });
  }
});

// Copies can preserve the modification time. Identify the exact bytes that supplied the preview's palette.
function read(file) {
  const { gz, modified } = readSchematicFile(file);
  return { ...parse(gz), modified, revision: hash('sha256', gz) };
}

/** The .litematic at `file` with the swaps `list` (see replacements) as gzipped bytes, if it's still the same file. */
function replaced({ file, modified, revision, table, list }) {
  const { gz, modified: now } = readSchematicFile(file);
  if (String(now) !== modified || hash('sha256', gz) !== revision) return { changed: true };
  // This version opened in the viewer, so its blocks were checked there.
  return { out: replaceBlocks(gz, (palette) => replacements({ palette }, table, list)) };
}

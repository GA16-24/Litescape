// Reads one schematic for farmwindow.js in a process of its own, or makes a copy of one with blocks replaced. A big
// build's file takes hundreds of MB while it's read, and all of it goes back to the system when farmwindow.js ends this process.
import { replacements } from './farm.js';
import { readSchematic, readSchematicFile } from './litematic.js';
import { replaceBlocks } from './replace.js';

process.parentPort.once('message', ({ data }) => {
  try {
    process.parentPort.postMessage(typeof data === 'string' ? { s: readSchematic(data) } : replaced(data));
  } catch (e) {
    process.parentPort.postMessage({ error: e.message, code: e.code });
  }
});

/** The .litematic at `file` with the swaps `list` (see replacements) as gzipped bytes, if it's still version `modified`. */
function replaced({ file, modified, table, list }) {
  const { gz, modified: now } = readSchematicFile(file);
  if (String(now) !== modified) return { changed: true };
  // This version opened in the viewer, so its blocks were checked there.
  const out = replaceBlocks(gz, (palette) => replacements({ palette }, table, list));
  return out ? { out } : { unknown: true };
}

// Reads one schematic file for files.js, off the page's main thread: unpacks, parses and turns it into a view.

import { viewOf } from './fileview.js';
import { DAMAGED, parse, TOO_LARGE, TOO_MANY_BLOCKS, TOO_MANY_KINDS, unpack } from './schematic.js';
import { tableFor } from './shapes/index.js';

// Less than the desktop app allows: a phone's browser closes a page that takes this much for long.
const MAX_FILE = 64 * 2 ** 20;
const MAX_UNPACKED = 256 * 2 ** 20;

const KNOWN = [DAMAGED, TOO_LARGE, TOO_MANY_BLOCKS, TOO_MANY_KINDS];
/** An error whose message is for the visitor; files.js translates it. */
class Told extends Error {}

/** The visitor's file, read whole first, so one that changed or moved since it was picked isn't called damaged. */
async function pick(file) {
  if (file.size > MAX_FILE) throw new Told(TOO_LARGE);
  return new Blob([
    await file.arrayBuffer().catch(() => {
      throw new Told('This file changed since you opened it');
    }),
  ]);
}

self.onmessage = async ({ data: { id, source } }) => {
  try {
    const blob = await pick(source);
    const s = parse(await unpack(blob.stream(), MAX_UNPACKED));
    const view = { ...viewOf(s, tableFor(s.palette), id, [0, 0, 0]), palettes: s.palettes };
    postMessage({ view }, [s.blocks.buffer]);
  } catch (e) {
    if (!(e instanceof Told) && !KNOWN.includes(e.message)) console.error(e);
    postMessage({ error: e instanceof Told || KNOWN.includes(e.message) ? e.message : DAMAGED });
  }
};

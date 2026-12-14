// Reads one schematic file for files.js, off the page's main thread: unpacks, parses and turns it into a view.

import { viewOf } from './fileview.js';
import { DAMAGED, parse, TOO_BIG, TOO_LARGE, TOO_MANY_BLOCKS, TOO_MANY_KINDS, unpack } from './schematic.js';
import { tableFor } from './shapes/index.js';

// Less than the desktop app allows: a phone's browser closes a page that takes this much for long.
const MAX_FILE = 64 * 2 ** 20;
const MAX_UNPACKED = 256 * 2 ** 20;

const KNOWN = [DAMAGED, TOO_BIG, TOO_LARGE, TOO_MANY_BLOCKS, TOO_MANY_KINDS];
/** An error whose message is for the visitor; files.js translates it. */
class Told extends Error {}

/** The bytes at `address`, which must be on this site: a page that fetched any address could be made to show anything. */
async function download(address) {
  const failed = () => new Told("Couldn't download this build. Check your connection and try again.");
  postMessage({ progress: 0 });
  const res = await fetch(address, { mode: 'same-origin' }).catch(() => {
    throw failed();
  });
  if (res.status === 404) throw new Told("This build doesn't exist. Check that the link is complete.");
  if (res.status === 410) throw new Told('This build was removed');
  if (res.status === 413) throw new Told(TOO_LARGE);
  if (!res.ok) throw failed();
  const total = +res.headers.get('Content-Length') || 0;
  if (total > MAX_FILE) throw new Told(TOO_LARGE);
  const chunks = [];
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw failed();
    });
    if (done) return new Blob(chunks);
    chunks.push(value);
    got += value.length;
    if (got > MAX_FILE) throw new Told(TOO_LARGE);
    if (total) postMessage({ progress: got / total });
  }
}

/** The visitor's file, read whole first, so one that changed or moved since it was picked isn't called damaged. */
async function pick(file, expected) {
  if (file.size > MAX_FILE) throw new Told(TOO_LARGE);
  const changed = new Told('This file changed since you opened it');
  const bytes = await file.arrayBuffer().catch(() => {
    throw changed;
  });
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (!expected) return { digest };
  if (digest !== expected) throw changed;
  return new Blob([bytes]);
}

self.onmessage = async ({ data: { id, source, digest, maxSections } }) => {
  try {
    const blob = typeof source === 'string' ? await download(source) : await pick(source, digest);
    if (blob.digest) return postMessage(blob);
    postMessage({ progress: 1 });
    const s = parse(await unpack(blob.stream(), MAX_UNPACKED), maxSections);
    const view = { ...viewOf(s, tableFor(s.palette), id, [0, 0, 0]), palettes: s.palettes };
    postMessage({ view }, [s.blocks.at.buffer, s.blocks.data.buffer]);
  } catch (e) {
    if (!(e instanceof Told) && !KNOWN.includes(e.message)) console.error(e);
    postMessage({ error: e instanceof Told || KNOWN.includes(e.message) ? e.message : DAMAGED });
  }
};

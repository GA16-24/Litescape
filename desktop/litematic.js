// Schematic files on disk, for the reader the app shares with the web viewer (schematic.js). Packaged builds carry the
// viewer's modules it needs as resources at the same relative path (extraResources in package.json).

import fs from 'node:fs';
import zlib from 'node:zlib';
import * as nbt from '../src/client/resources/web/schematic.js';

const { DAMAGED, MAX_FILE, MAX_NBT, TOO_LARGE } = nbt;

export {
  blockId,
  compound,
  DAMAGED,
  entityOf,
  isState,
  stateKey,
  TOO_BIG,
  TOO_LARGE,
  TOO_MANY_BLOCKS,
  TOO_MANY_KINDS,
} from '../src/client/resources/web/schematic.js';

export function gunzip(gz) {
  if (gz.length > MAX_FILE) throw new Error(TOO_LARGE);
  // One output chunk the size the gzip trailer gives: in many, zlib keeps them all and a copy joined, twice the memory.
  const size = gz.length >= 4 ? gz.readUInt32LE(gz.length - 4) : 0;
  try {
    return zlib.gunzipSync(gz, {
      maxOutputLength: MAX_NBT,
      chunkSize: Math.max(64 * 1024, Math.min(size + 1, MAX_NBT)),
    });
  } catch (e) {
    throw new Error(e.code === 'ERR_BUFFER_TOO_LARGE' ? TOO_LARGE : DAMAGED, { cause: e });
  }
}

// The shared readers, from a file's gzipped bytes.
export const readNbt = (gz, ...args) => nbt.readNbt(gunzip(gz), ...args);
export const readLitematic = (gz) => nbt.readLitematic(gunzip(gz));
export const readSponge = (gz) => nbt.readSponge(gunzip(gz));
export const parse = (gz) => nbt.parse(gunzip(gz));

/** Reads the schematic at `file`, after checking it's a file small enough to read. Only reads: it never writes or moves it. */
export const readSchematic = (file) => parse(readSchematicFile(file).gz);

/** The bytes of the schematic at `file` and when it was last modified, after the same checks as readSchematic. */
export function readSchematicFile(file) {
  // One handle for the check and the read, so the file can't be swapped in between. O_NONBLOCK, so a named pipe
  // opens at once (and fails the check) instead of waiting for a writer; files ignore it, and Windows has none.
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error(DAMAGED);
    if (st.size > MAX_FILE) throw new Error(TOO_LARGE);
    return { gz: fs.readFileSync(fd), modified: st.mtimeMs };
  } finally {
    fs.closeSync(fd);
  }
}

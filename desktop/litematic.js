// Reads Litematica's .litematic schematic files: gzipped NBT with one or more regions of packed block states.
// Every file is untrusted: it may come from a download, so nothing in it is believed before it's checked.

import fs from 'node:fs';
import zlib from 'node:zlib';

// The readers' messages for the player. The app's dialog and the viewer's api() translate them, so keep them in step
// with reason() in farmwindow.js and SERVER in web-dev/i18n.test.mjs.
export const DAMAGED = "This file is damaged, or it isn't a schematic";
export const TOO_LARGE = 'This file is too large to open';
export const TOO_MANY_BLOCKS = 'This schematic is larger than 16,777,216 blocks, the most Litescape can show';
export const TOO_MANY_KINDS = 'This schematic has more than 32,768 kinds of blocks, the most Litescape can show';

// The viewer draws at most 16,777,216 blocks; even then a .litematic packs to a few dozen MB, so these leave room for
// block entities without letting a small gzip bomb or a list of millions of empty tags take the app's memory.
const MAX_FILE = 256 * 2 ** 20;
const MAX_NBT = 512 * 2 ** 20;
// Tags kept as JavaScript values (a long array's longs share one typed array and aren't counted). Block entities
// and the like are skipped without being kept, so a storage build's millions of item tags only count toward
// MAX_SEEN, which bounds the time spent walking them.
const MAX_TAGS = 2_000_000;
const MAX_SEEN = 64_000_000;
const MAX_DEPTH = 512; // Minecraft's own limit
// The fewest bytes each tag type's payload takes, so a list's length is checked against what's left before allocating.
const MIN_SIZE = [0, 1, 2, 4, 8, 4, 8, 4, 2, 5, 1, 4, 4];

/**
 * Parses gzipped NBT into plain values: compounds become objects, lists arrays, longs BigInts and long arrays
 * BigInt64Arrays. A field named in `skipped` that isn't itself a compound is checked but left out. Throws DAMAGED for
 * anything malformed or truncated and TOO_LARGE past the caps above.
 */
export function readNbt(gz, skipped = new Set()) {
  if (gz.length > MAX_FILE) throw new Error(TOO_LARGE);
  let b;
  try {
    b = zlib.gunzipSync(gz, { maxOutputLength: MAX_NBT });
  } catch (e) {
    throw new Error(e.code === 'ERR_BUFFER_TOO_LARGE' ? TOO_LARGE : DAMAGED, { cause: e });
  }
  let p = 0;
  let tags = 0;
  let seen = 0;
  let depth = 0;
  /** Moves past n bytes and returns where they start. Buffer reads past the end throw, which becomes DAMAGED. */
  const skip = (n) => {
    if (n < 0 || p + n > b.length) throw new Error(DAMAGED);
    p += n;
    return p - n;
  };
  /** Checks n more tags of `type` fit in what's left of the file and in the budgets; `kept` ones become values. */
  const room = (n, type, kept = true) => {
    if (n < 0 || n * (MIN_SIZE[type] || 1) > b.length - p) throw new Error(DAMAGED);
    seen += n;
    if (kept) tags += n;
    if (tags > MAX_TAGS || seen > MAX_SEEN) throw new Error(TOO_LARGE);
  };
  const str = () => {
    const n = b.readUInt16BE(skip(2));
    return b.toString('utf8', skip(n), p);
  };
  const nested = (fn) => {
    if (++depth > MAX_DEPTH) throw new Error(DAMAGED);
    const v = fn();
    depth--;
    return v;
  };
  const read = (type) => {
    switch (type) {
      case 1:
        return b.readInt8(skip(1));
      case 2:
        return b.readInt16BE(skip(2));
      case 3:
        return b.readInt32BE(skip(4));
      case 4:
        return b.readBigInt64BE(skip(8));
      case 5:
        return b.readFloatBE(skip(4));
      case 6:
        return b.readDoubleBE(skip(8));
      case 7: {
        const n = read(3);
        return b.subarray(skip(n), p);
      }
      case 8:
        return str();
      case 9: {
        const t = read(1);
        const n = read(3);
        room(n, t);
        return nested(() => Array.from({ length: n }, () => read(t)));
      }
      case 10:
        return nested(() => {
          const o = Object.create(null); // so a "__proto__" tag is a field like any other, and compound() can tell
          for (let t = read(1); t !== 0; t = read(1)) {
            const k = str();
            // Never a compound: Litematica's regions are compounds named by the player, who may call one "Entities".
            const skip = t !== 10 && skipped.has(k);
            room(1, t, !skip);
            if (skip) pass(t);
            else o[k] = read(t);
          }
          return o;
        });
      case 11: {
        const n = read(3);
        room(n, 3);
        return Array.from({ length: n }, () => read(3));
      }
      case 12: {
        const n = read(3);
        room(n, 4, false);
        const a = new BigInt64Array(n);
        for (let i = 0; i < n; i++) a[i] = read(4);
        return a;
      }
      default:
        throw new Error(DAMAGED);
    }
  };
  /** Moves past a tag of `type`, checking it the way read() does, without keeping anything. */
  const pass = (type) => {
    if (type >= 1 && type <= 6) return skip(MIN_SIZE[type]);
    switch (type) {
      case 7:
        return skip(read(3));
      case 8:
        return skip(b.readUInt16BE(skip(2)));
      case 9: {
        const t = read(1);
        const n = read(3);
        room(n, t, false);
        return nested(() => {
          for (let i = 0; i < n; i++) pass(t);
        });
      }
      case 10:
        return nested(() => {
          for (let t = read(1); t !== 0; t = read(1)) {
            room(1, t, false);
            skip(b.readUInt16BE(skip(2))); // the name
            pass(t);
          }
        });
      case 11:
        return skip(read(3) * 4);
      case 12:
        return skip(read(3) * 8);
      default:
        throw new Error(DAMAGED);
    }
  };
  try {
    if (read(1) !== 10) throw new Error(DAMAGED);
    str(); // the root's name
    return read(10);
  } catch (e) {
    throw e.message === TOO_LARGE ? e : new Error(DAMAGED, { cause: e });
  }
}

/** Whether `v` is a compound from readNbt, not a list, an array tag or a number. */
export const compound = (v) => v != null && typeof v === 'object' && Object.getPrototypeOf(v) === null;

/** A palette entry the readers can use: a compound with a string id and, if any, string properties. */
export const isState = (s) => {
  if (!compound(s) || typeof blockId(s) !== 'string') return false;
  const props = s.properties ?? s.Properties;
  return props === undefined || (compound(props) && Object.values(props).every((v) => typeof v === 'string'));
};

/** Reads the schematic at `file`, after checking it's a file small enough to read. Only reads: it never writes or moves it. */
export function readSchematic(file) {
  // One handle for the check and the read, so the file can't be swapped in between. O_NONBLOCK, so a named pipe
  // opens at once (and fails the check) instead of waiting for a writer; files ignore it, and Windows has none.
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error(DAMAGED);
    if (st.size > MAX_FILE) throw new Error(TOO_LARGE);
    return readLitematic(fs.readFileSync(fd));
  } finally {
    fs.closeSync(fd);
  }
}

/** A palette entry's block id; files from before Minecraft 26.3 call it Name, newer ones id. */
export const blockId = (s) => s.id ?? s.Name;

/** The state's key in the block table: "minecraft:lever[face=floor,facing=east,powered=false]", properties sorted like the game sorts them. */
export function stateKey(s) {
  const props = s.properties ?? s.Properties ?? {};
  const list = Object.keys(props)
    .sort()
    .map((k) => `${k}=${props[k]}`);
  return list.length ? `${blockId(s)}[${list.join(',')}]` : blockId(s);
}

// What a .litematic holds besides its blocks: often most of a storage build's tags, none of which the app uses.
const LITEMATIC_SKIP = new Set([
  'TileEntities',
  'Entities',
  'PendingBlockTicks',
  'PendingFluidTicks',
  'PreviewImageData',
]);

/**
 * A .litematic file as one box: { name, author, dataVersion, size, palette, blocks: Uint16Array }, palette entries as the file
 * has them ({ Name, Properties } or, from Minecraft 26.3, { id, properties }) so the game can upgrade them,
 * blocks indexed (y * sz + z) * sx + x like the viewer, palette entry 0 air. Regions are merged; where they overlap, later ones win.
 */
export function readLitematic(gz) {
  const root = readNbt(gz, LITEMATIC_SKIP);
  if (!compound(root.Regions)) throw new Error(DAMAGED);
  let volume = 0;
  const regions = Object.values(root.Regions).map((r) => {
    // Every value is checked for its type before use: a byte array where a compound belongs would be read as
    // millions of fields.
    if (!compound(r) || !compound(r.Size) || !compound(r.Position)) throw new Error(DAMAGED);
    const { Size, Position, BlockStatePalette: palette } = r;
    const xyz = ['x', 'y', 'z'];
    // Int tags only: a long would be a BigInt, which the sums below can't mix with numbers.
    if (![...xyz.map((k) => Size[k]), ...xyz.map((k) => Position[k])].every(Number.isInteger)) throw new Error(DAMAGED);
    const size = xyz.map((k) => Math.abs(Size[k]));
    // A negative size grows the region the other way from its position.
    const min = xyz.map((k) => Position[k] + (Size[k] < 0 ? Size[k] + 1 : 0));
    // Every side at least 1, or the loops below would walk a huge empty region; regions together within the
    // viewer's limit, so overlapping ones can't add up to billions of steps; a palette of ids; enough packed longs.
    if (!size.every((v) => v >= 1)) throw new Error(DAMAGED);
    volume += size[0] * size[1] * size[2];
    if (volume > 16_777_216) throw new Error(TOO_MANY_BLOCKS);
    if (
      !Array.isArray(palette) ||
      !palette.length ||
      !palette.every(isState) ||
      !(r.BlockStates instanceof BigInt64Array) ||
      r.BlockStates.length * 64 < size[0] * size[1] * size[2] * Math.max(2, 32 - Math.clz32(palette.length - 1))
    )
      throw new Error(DAMAGED);
    return { r, size, min };
  });
  if (!regions.length) throw new Error(DAMAGED);
  // Loops, not Math.min(...): a file can hold more regions than a call takes arguments.
  const lo = [0, 1, 2].map((k) => regions.reduce((m, g) => Math.min(m, g.min[k]), Infinity));
  const hi = [0, 1, 2].map((k) => regions.reduce((m, g) => Math.max(m, g.min[k] + g.size[k]), -Infinity));
  const size = hi.map((v, k) => v - lo[k]);
  const total = size[0] * size[1] * size[2];
  if (total > 16_777_216) throw new Error(TOO_MANY_BLOCKS);
  const blocks = new Uint16Array(total);
  const palette = [{ id: 'minecraft:air' }];
  const index = new Map([['minecraft:air', 0]]);
  for (const {
    r,
    size: [rx, ry, rz],
    min,
  } of regions) {
    const ids = r.BlockStatePalette.map((s) => {
      const key = stateKey(s);
      if (!index.has(key)) {
        // The farm test's server (Volume) numbers block states with signed shorts.
        if (palette.length === 32768) throw new Error(TOO_MANY_KINDS);
        index.set(key, palette.length);
        // Only the id and properties, under the names the file uses: other tags (a long, a byte array) would break
        // the test server's JSON.
        const props = s.properties ?? s.Properties;
        palette.push(
          s.id !== undefined
            ? { id: s.id, ...(props && { properties: props }) }
            : { Name: s.Name, ...(props && { Properties: props }) },
        );
      }
      return index.get(key);
    });
    // Litematica packs entries back to back, so one can span two longs.
    const bits = BigInt(Math.max(2, 32 - Math.clz32(r.BlockStatePalette.length - 1)));
    const mask = (1n << bits) - 1n;
    const longs = new BigUint64Array(r.BlockStates.buffer, r.BlockStates.byteOffset, r.BlockStates.length);
    for (let y = 0; y < ry; y++)
      for (let z = 0; z < rz; z++)
        for (let x = 0; x < rx; x++) {
          const i = BigInt((y * rz + z) * rx + x);
          const start = i * bits;
          const word = Number(start >> 6n);
          const off = start & 63n;
          let v = longs[word] >> off;
          if (off + bits > 64n) v |= longs[word + 1] << (64n - off);
          const id = ids[Number(v & mask)];
          if (id) blocks[((y + min[1] - lo[1]) * size[2] + z + min[2] - lo[2]) * size[0] + x + min[0] - lo[0]] = id;
        }
  }
  return {
    name: typeof root.Metadata?.Name === 'string' ? root.Metadata.Name : '',
    author: typeof root.Metadata?.Author === 'string' ? root.Metadata.Author : '',
    dataVersion: Number.isInteger(root.MinecraftDataVersion) ? root.MinecraftDataVersion : 0,
    size,
    palette,
    blocks,
  };
}

// Reads schematic files, NBT that comes here gunzipped: Litematica's .litematic (regions of packed block states), Sponge
// .schem 2 and 3 (a palette of block state strings and varint-packed block data), and vanilla structure .nbt (a palette
// and a list of blocks with positions). Every file is untrusted, so nothing in it is believed before it's checked.
// The desktop app (desktop/litematic.js) and web pages both run this, so it uses nothing of Node's or the DOM's.

import { blockEntityReader } from './blockentities.js';
import { blockXYZ, packed, sections, set, TOO_BIG } from './sections.js';

// The readers' messages for the player. The app's dialog and the viewer's api() translate them, so keep them in step
// with reason() in desktop/farmwindow.js and SERVER in web-dev/i18n.test.mjs.
export const DAMAGED = "This file is damaged, or it isn't a schematic";
export const TOO_LARGE = 'This file is too large to open';
export const TOO_MANY_BLOCKS = 'This schematic is larger than 1,073,741,824 blocks, the most Litescape can show';
export { TOO_BIG };
export const TOO_MANY_KINDS = 'This schematic has more than 32,768 kinds of blocks, the most Litescape can show';

export const SCHEMATIC = /\.(litematic|schem|nbt)$/i;

// A box can hold 2^30 positions (1,024³), which bounds the time spent walking a file's. Memory goes by the 16³ sections
// that aren't all air, up to `maxSections`: the app's is the most, a page asks for fewer. 640 MB of NBT holds a
// 1,024×384×1,024 Litematica region of up to 4,096 block states, without letting a gzip bomb take the app's memory.
const MAX_BOX = 2 ** 30;
// 65,536 sections (512 MB) hold a flat build of up to 4,096×4,096, a 256³ box's worth of blocks.
const MAX_SECTIONS = 65_536;
export const MAX_FILE = 256 * 2 ** 20;
export const MAX_NBT = 640 * 2 ** 20;
// Tags kept as JavaScript values (a long array's longs share one typed array and aren't counted). Block entities
// and the like are skipped without being kept, so a storage build's millions of item tags only count toward
// MAX_SEEN, which bounds the time spent walking them.
const MAX_TAGS = 2_000_000;
const MAX_SEEN = 64_000_000;
const MAX_DEPTH = 512; // Minecraft's own limit
// The fewest bytes each tag type's payload takes, so a list's length is checked against what's left before allocating.
const MIN_SIZE = [0, 1, 2, 4, 8, 4, 8, 4, 2, 5, 1, 4, 4];
const NO_LONGS = new BigInt64Array(0); // shared, since a file can hold millions of empty arrays
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });

/** Gunzips a ReadableStream of bytes into a Uint8Array of at most `max`, stopping a gzip bomb as it goes past. */
export async function unpack(stream, max = MAX_NBT) {
  const chunks = [];
  let length = 0;
  try {
    const reader = stream.pipeThrough(new DecompressionStream('gzip')).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      length += r.value.length;
      if (length > max) {
        reader.cancel().catch(() => {});
        throw new Error(TOO_LARGE);
      }
      chunks.push(r.value);
    }
  } catch (e) {
    throw e.message === TOO_LARGE ? e : new Error(DAMAGED, { cause: e });
  }
  const out = new Uint8Array(length);
  let p = 0;
  for (const c of chunks) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** Parses NBT (a Uint8Array) into plain values (longs and long arrays as BigInts). A list or int array in `skipped` is checked
 * but left out; a list in `mapped` holds what mapped[name](each element) returns, unless null; a root list in `streamed` goes an
 * element at a time to what streamed[name](length, type, bytes left) returns. Throws DAMAGED for anything malformed or
 * truncated, TOO_LARGE past the caps on tags, or a streamed function's TOO_MANY_BLOCKS. */
export function readNbt(b, skipped = new Set(), streamed = {}, mapped = {}) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 0;
  let tags = 0;
  let seen = 0;
  let depth = 0;
  /** Moves past n bytes and returns where they start. Reads past the end throw, which becomes DAMAGED. */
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
    const n = view.getUint16(skip(2));
    const bytes = b.subarray(skip(n), p);
    const s = utf8.decode(bytes);
    return s.includes('\ufffd') ? javaString(bytes) : s;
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
        return view.getInt8(skip(1));
      case 2:
        return view.getInt16(skip(2));
      case 3:
        return view.getInt32(skip(4));
      case 4:
        return view.getBigInt64(skip(8));
      case 5:
        return view.getFloat32(skip(4));
      case 6:
        return view.getFloat64(skip(8));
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
            if (depth === 1 && t === 9 && Object.hasOwn(streamed, k)) {
              room(1, t, false);
              stream(streamed[k]);
              continue;
            }
            if (t === 9 && Object.hasOwn(mapped, k)) {
              room(1, t, false);
              o[k] = list(mapped[k]);
              continue;
            }
            // Only lists and int arrays, which is what the skipped fields are: a region (a compound named by the
            // player) or a block property (a string) may share a name with one. A mapped list is never an int array.
            const skip = (t === 9 || t === 11) && (skipped.has(k) || Object.hasOwn(mapped, k));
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
        if (!n) return NO_LONGS;
        // Two 32-bit halves at a time: a BigInt per long takes seconds in a big build. Typed arrays are little-endian.
        const from = skip(n * 8);
        const a = new Uint32Array(n * 2);
        for (let i = 0; i < n * 2; i++) a[i ^ 1] = view.getUint32(from + i * 4);
        return new BigInt64Array(a.buffer);
      }
      default:
        throw new Error(DAMAGED);
    }
  };
  /** Reads a list into start(length, type)'s function, one element at a time; each counts against the cap alone. */
  const stream = (start) => {
    const t = read(1);
    const n = read(3);
    room(n, t, false);
    const each = start(n, t, b.length - p);
    nested(() => {
      for (let i = 0; i < n; i++) {
        const kept = tags;
        each(read(t));
        tags = kept;
      }
    });
  };
  const list = (fn) => {
    const t = read(1);
    const n = read(3);
    room(n, t, false);
    return nested(() => {
      const out = [];
      for (let i = 0; i < n; i++) {
        const kept = tags;
        const v = fn(read(t));
        tags = kept;
        if (!v) continue;
        if (++tags > MAX_TAGS) throw new Error(TOO_LARGE);
        out.push(v);
      }
      return out;
    });
  };
  /** Moves past a tag of `type`, checking it the way read() does, without keeping anything. */
  const pass = (type) => {
    if (type >= 1 && type <= 6) return skip(MIN_SIZE[type]);
    switch (type) {
      case 7:
        return skip(read(3));
      case 8:
        return skip(view.getUint16(skip(2)));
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
            skip(view.getUint16(skip(2))); // the name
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
    throw [TOO_LARGE, TOO_MANY_BLOCKS, TOO_BIG].includes(e.message) ? e : new Error(DAMAGED, { cause: e });
  }
}

/** Java's own UTF-8, which NBT is in. It differs for emoji, each half of whose UTF-16 is written as three bytes. */
function javaString(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; ) {
    let c = bytes[i++];
    if (c >= 0xe0) c = ((c & 0xf) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    else if (c >= 0x80) c = ((c & 0x1f) << 6) | (bytes[i++] & 0x3f);
    s += String.fromCharCode(c);
  }
  return s;
}

/** Whether `v` is a compound from readNbt, not a list, an array tag or a number. */
export const compound = (v) => v != null && typeof v === 'object' && Object.getPrototypeOf(v) === null;

/** A palette entry the readers can use: a compound with a string id and, if any, string properties. */
export const isState = (s) => {
  if (!compound(s) || typeof blockId(s) !== 'string') return false;
  const props = s.properties ?? s.Properties;
  return props === undefined || (compound(props) && Object.values(props).every((v) => typeof v === 'string'));
};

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

// What a schematic holds besides its blocks, block entities and entities, none of which the app uses. Items are a
// container's (a chest's, a shulker box's in it): often most of a storage build's tags.
const SKIP = new Set(['PendingBlockTicks', 'PendingFluidTicks', 'PreviewImageData', 'Items']);

const ITEM_ID = /^[a-z0-9_.-]{1,64}:[a-z0-9_./-]{1,128}$/;
const MAX_ENTITIES = 20_000; // the viewer makes an object for each
const FAR = 16_777_216; // blocks from the file's corner, as long as a build can be
const SLOTS = ['head', 'chest', 'legs', 'feet', 'mainhand', 'offhand', 'body', 'saddle'];
const itemId = (id) => (typeof id !== 'string' ? '' : id.includes(':') ? id : `minecraft:${id}`);

/** The block table's key for the look of the entity's kind (BlockTable.entityKinds): its id and the flags that change it. */
function kindOf(id, tag, variant) {
  if (id === 'minecraft:painting') return variant && `${id} ${variant}`;
  if (id === 'minecraft:end_crystal') return tag.ShowBottom === 0 || tag.ShowBottom === false ? `${id} nobase` : id;
  if (/(minecart|boat|raft)$/.test(id)) return id;
  if (id !== 'minecraft:armor_stand') return undefined;
  const flags = [
    ['Small', 'small'],
    ['ShowArms', 'arms'],
    ['NoBasePlate', 'noplate'],
  ];
  return id + flags.map(([k, f]) => (tag[k] ? ` ${f}` : '')).join('');
}

/**
 * An entity in any of the three formats as { id, items: [[item id, count]], pos, face or yaw, painting variant, kind }, or
 * null for mobs, dropped items and anything unreadable. Ids only: entity NBT can hold names players typed and UUIDs, which the viewer never gets.
 */
export function entityOf(e) {
  if (!compound(e)) return null;
  // Sponge 3 keeps the entity's own tags under Data, a structure file under nbt.
  const tag = compound(e.nbt) ? e.nbt : compound(e.Data) ? e.Data : e;
  let id = itemId(e.Id ?? tag.id);
  if (!ITEM_ID.test(id) || id === 'minecraft:item' || id === 'minecraft:experience_orb') return null;
  if (tag.Health !== undefined && id !== 'minecraft:armor_stand') return null; // a mob
  // One boat entity with a Type until 1.21.2 (none is oak); named like later versions, after its item.
  if (id === 'minecraft:boat' || id === 'minecraft:chest_boat') {
    const wood = typeof tag.Type === 'string' && /^[a-z_]{1,64}$/.test(tag.Type) ? tag.Type : 'oak';
    const chest = id === 'minecraft:chest_boat' ? '_chest' : '';
    id = `minecraft:${wood}${chest}${wood === 'bamboo' ? '_raft' : '_boat'}`;
  }
  // An item frame's item and an armor stand's gear, which 1.21.5 moved from two lists into "equipment". Only the
  // real slots, so a crafted entity can't list millions of items past readNbt's cap.
  const equipment = compound(tag.equipment) ? tag.equipment : {};
  const held = [tag.Item, ...SLOTS.map((k) => equipment[k])];
  for (const [k, n] of [
    ['ArmorItems', 4],
    ['HandItems', 2],
  ])
    if (Array.isArray(tag[k])) held.push(...tag[k].slice(0, n));
  const items = [];
  for (const it of held) {
    const n = compound(it) ? (it.count ?? it.Count ?? 1) : 0;
    const item = compound(it) ? itemId(it.id) : '';
    if (ITEM_ID.test(item) && Number.isInteger(n) && n > 0) items.push([item, Math.min(n, 99)]); // the game's cap
  }
  const out = { id, ...(items.length && { items }) };
  const pos = e.pos ?? e.Pos;
  if (Array.isArray(pos) && pos.length === 3 && pos.every(Number.isFinite)) out.pos = pos;
  // An item frame saves its facing in 3D order (down, up, north, south, west, east), a painting in 2D (south, west, north, east).
  const face = id.endsWith('item_frame')
    ? (tag.Facing ?? 0)
    : id === 'minecraft:painting'
      ? ([3, 4, 2, 5][tag.facing ?? tag.Facing] ?? 2)
      : null;
  if (face != null) out.face = Number.isInteger(face) && face >= 0 && face < 6 ? face : 2;
  else if (Array.isArray(tag.Rotation) && Number.isFinite(tag.Rotation[0])) out.yaw = Math.round(tag.Rotation[0]);
  if (id.endsWith('item_frame') && Number.isInteger(tag.ItemRotation) && tag.ItemRotation & 7)
    out.rot = tag.ItemRotation & 7;
  const variant = itemId(tag.variant ?? tag.Motive);
  if (id === 'minecraft:painting' && ITEM_ID.test(variant)) out.variant = variant;
  const kind = kindOf(id, tag, out.variant);
  if (kind) out.kind = kind;
  return out;
}

// Entity lists: Litematica's per region, Sponge's and a structure's at the top, up to a cap per file. Block entities keep
// only what the viewer draws, with caps of their own (blockEntityReader).
const lists = (be) => {
  let left = MAX_ENTITIES;
  const entity = (e) => {
    const out = left > 0 ? entityOf(e) : null;
    if (out) left--;
    return out;
  };
  return { Entities: entity, entities: entity, TileEntities: be, BlockEntities: be };
};
/** The list's block entities, with positions moved by `by`. */
const blockEntitiesOf = (list, by = [0, 0, 0]) =>
  (Array.isArray(list) ? list.filter((e) => e?.pos) : []).map((e) => ({ ...e, pos: e.pos.map((v, k) => v + by[k]) }));
/** The list's entities, with positions moved by `by` (Litematica's are from their region's corner); one FAR off has none. */
const entitiesOf = (list, by = [0, 0, 0]) =>
  (Array.isArray(list) ? list.filter(Boolean) : []).map(({ pos, ...e }) => {
    const at = pos?.map((v, k) => Math.round((v + by[k]) * 1000) / 1000);
    return at?.every((v) => Math.abs(v) < FAR) ? { ...e, pos: at } : e;
  });

/**
 * A .litematic as { name, author, dataVersion, size, palette, blocks, entities }, regions merged (later ones win),
 * blocks in 16³ sections (sections.js) like the viewer keeps them, palette entry 0 air, entities as entityOf gives them.
 */
export function readLitematic(nbt, max = MAX_SECTIONS, keepRegions = false) {
  const root = readNbt(nbt, SKIP, {}, lists(blockEntityReader()));
  const result = litematicOf(root, max);
  if (keepRegions) result.regions = root.Regions;
  return result;
}

const int32 = (v) => Number.isInteger(v) && v === (v | 0);

function litematicOf(root, max) {
  if (!compound(root.Regions)) throw new Error(DAMAGED);
  let volume = 0;
  const regions = Object.values(root.Regions).map((r) => {
    // Every value is checked for its type before use: a byte array where a compound belongs would be read as
    // millions of fields.
    if (!compound(r) || !compound(r.Size) || !compound(r.Position)) throw new Error(DAMAGED);
    const { Size, Position, BlockStatePalette: palette } = r;
    const xyz = ['x', 'y', 'z'];
    // Ints only: a long would be a BigInt, which the sums below can't mix with numbers, and they'd lose a big double's ones.
    if (![...xyz.map((k) => Size[k]), ...xyz.map((k) => Position[k])].every(int32)) throw new Error(DAMAGED);
    const size = xyz.map((k) => Math.abs(Size[k]));
    // A negative size grows the region the other way from its position.
    const min = xyz.map((k) => Position[k] + (Size[k] < 0 ? Size[k] + 1 : 0));
    // Every side at least 1, or the loops below would walk a huge empty region; regions together within the
    // viewer's limit, so overlapping ones can't add up to billions of steps; a palette of ids; enough packed longs.
    if (!size.every((v) => v >= 1)) throw new Error(DAMAGED);
    volume += size[0] * size[1] * size[2];
    if (volume > MAX_BOX) throw new Error(TOO_MANY_BLOCKS);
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
  if (total > MAX_BOX) throw new Error(TOO_MANY_BLOCKS);
  const blocks = sections(size, max);
  const { palette, add, ambiguous } = paletteBuilder();
  // A whole-file replacement also writes states that a later region covers in the merged view.
  const storedCounts = regions.length > 1 ? [0] : null;
  const empty = new Set();
  let incomplete = false;
  for (const {
    r,
    size: [rx, ry, rz],
    min,
  } of regions) {
    const ids = r.BlockStatePalette.map(add);
    if (storedCounts) {
      while (storedCounts.length < palette.length) {
        const index = storedCounts.length;
        if (/^(minecraft:)?((cave_|void_)?air|structure_void)$/.test(stateKey(palette[index]))) empty.add(index);
        storedCounts.push(0);
      }
    }
    // Litematica packs entries back to back, so one can span two words.
    const bits = Math.max(2, 32 - Math.clz32(r.BlockStatePalette.length - 1));
    const mask = 2 ** bits - 1;
    const words = new Uint32Array(r.BlockStates.buffer, r.BlockStates.byteOffset, r.BlockStates.length * 2);
    let start = 0;
    for (let y = 0; y < ry; y++)
      for (let z = 0; z < rz; z++)
        for (let x = 0; x < rx; x++) {
          const word = Math.floor(start / 32);
          const off = start % 32;
          let v = words[word] >>> off;
          if (off + bits > 32) v |= words[word + 1] << (32 - off);
          start += bits;
          const id = ids[v & mask];
          if (id === undefined) incomplete = true;
          else if (id) {
            const bx = x + min[0] - lo[0],
              by = y + min[1] - lo[1],
              bz = z + min[2] - lo[2];
            if (storedCounts) {
              storedCounts[id]++;
              // Like palette zero, empty aliases leave an earlier region's block in place.
              if (empty.has(id) && blockXYZ(blocks, bx, by, bz)) continue;
            }
            set(blocks, bx, by, bz, id);
          }
        }
  }
  const entities = regions.flatMap((g) =>
    entitiesOf(
      g.r.Entities,
      ['x', 'y', 'z'].map((k, i) => g.r.Position[k] - lo[i]),
    ),
  );
  // A block entity's x, y, z count from its region's corner, like its blocks.
  const blockEntities = regions.flatMap((g) =>
    blockEntitiesOf(
      g.r.TileEntities,
      g.min.map((v, i) => v - lo[i]),
    ),
  );
  return {
    ...metadata(root.Metadata, root.MinecraftDataVersion),
    ...(storedCounts && { storedCounts }),
    origin: lo,
    incomplete: incomplete || ambiguous(),
    size,
    palette,
    blocks: packed(blocks),
    entities,
    blockEntities,
  };
}

const MAX_TEXT = 256; // a string tag can hold 65,535 characters, which no page should show
const MAX_STATE = 1024; // the same for a block state, whose name the materials list shows

/** Name and author if they're strings, and the data version if it's an int, so the view's JSON never meets a BigInt. */
const metadata = (m, dataVersion) => ({
  name: typeof m?.Name === 'string' ? m.Name.slice(0, MAX_TEXT).toWellFormed() : '',
  author: typeof m?.Author === 'string' ? m.Author.slice(0, MAX_TEXT).toWellFormed() : '',
  dataVersion: Number.isInteger(dataVersion) ? dataVersion : 0,
});

// stateKey uses delimiters and picks one spelling. Check before it can merge two distinct source entries.
function ambiguousState(s, props) {
  const reserved = /[[\],=]/;
  if (reserved.test(blockId(s)) || (s.id !== undefined && s.Name !== undefined && s.id !== s.Name)) return true;
  if (!props) return false;
  const keys = Object.keys(props);
  if (keys.some((k) => reserved.test(k) || reserved.test(props[k]))) return true;
  if (s.properties === undefined || s.Properties === undefined) return false;
  return (
    !compound(s.Properties) ||
    Object.keys(s.Properties).length !== keys.length ||
    keys.some((k) => props[k] !== s.Properties[k])
  );
}

/**
 * The palette every reader builds: air, then one entry per state key; add(state) returns its index. Entries keep only
 * id and properties, named as in the file so the game can upgrade them; other tags would break the test server's JSON.
 */
function paletteBuilder() {
  const palette = [{ id: 'minecraft:air' }];
  const index = new Map([['minecraft:air', 0]]);
  let ambiguous = false;
  const add = (s) => {
    const props = s.properties ?? s.Properties;
    ambiguous ||= ambiguousState(s, props);
    const key = stateKey(s);
    if (key.length > MAX_STATE) throw new Error(DAMAGED);
    if (!index.has(key)) {
      // The farm test's server (Volume) numbers block states with signed shorts.
      if (palette.length === 32768) throw new Error(TOO_MANY_KINDS);
      index.set(key, palette.length);
      palette.push(
        s.id !== undefined
          ? { id: s.id, ...(props && { properties: props }) }
          : { Name: s.Name, ...(props && { Properties: props }) },
      );
    }
    return index.get(key);
  };
  return { palette, add, ambiguous: () => ambiguous };
}

/** "minecraft:lever[face=floor,powered=false]" as { Name, Properties }, or null if it isn't one. */
export function parseState(text) {
  const m = /^([^[\],=]+)(?:\[([^[\]]*)\])?$/.exec(text);
  if (!m) return null;
  const Properties = Object.create(null);
  for (const kv of m[2] ? m[2].split(',') : []) {
    const [k, v, extra] = kv.split('=');
    if (!k || v === undefined || extra !== undefined || Object.hasOwn(Properties, k)) return null;
    Properties[k] = v;
  }
  return { Name: m[1], ...(m[2] && { Properties }) };
}

export const readSponge = (nbt, max = MAX_SECTIONS) =>
  spongeOf(readNbt(nbt, SKIP, {}, lists(blockEntityReader())), max);

const offsetXYZ = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isInteger(n) && n === (n | 0));

// WorldEdit v2 stores the world minimum in Offset and the paste-relative minimum in WEOffsetX/Y/Z.
// Its newer writers also save a copy under WorldEdit. A partial or conflicting offset cannot align two builds.
function spongeOrigin(s) {
  const offset = s.Offset ?? [0, 0, 0];
  if (!offsetXYZ(offset)) return null;
  if (s.Version === 3) return offset;
  const m = s.Metadata;
  const relative = [m?.WEOffsetX, m?.WEOffsetY, m?.WEOffsetZ];
  if (relative.every((n) => n === undefined) && m?.WorldEdit === undefined) return offset;
  if (!offsetXYZ(relative)) return null;
  const copy = m?.WorldEdit?.Offset;
  if (copy !== undefined && (!offsetXYZ(copy) || copy.some((n, i) => n !== relative[i]))) return null;
  return relative;
}

/**
 * A Sponge .schem as readLitematic returns one. Version 3 nests everything under Schematic, palette and data under
 * Blocks; version 2 has Palette and BlockData at the top. One varint per block, indexed (y * length + z) * width + x.
 */
function spongeOf(root, max) {
  const s = compound(root.Schematic) ? root.Schematic : root;
  const v3 = s.Version === 3;
  if (!v3 && s.Version !== 2) throw new Error(DAMAGED);
  const { Palette: pal, Data: data } = v3
    ? compound(s.Blocks)
      ? s.Blocks
      : {}
    : { Palette: s.Palette, Data: s.BlockData };
  // Shorts, which go up to 65,535, so read unsigned.
  const size = [s.Width, s.Height, s.Length].map((v) =>
    Number.isInteger(v) && v >= -32768 && v <= 65535 ? v & 0xffff : 0,
  );
  if (!size.every((v) => v >= 1) || !compound(pal) || !(data instanceof Uint8Array)) throw new Error(DAMAGED);
  const total = size[0] * size[1] * size[2];
  if (total > MAX_BOX) throw new Error(TOO_MANY_BLOCKS);
  const { palette, add, ambiguous } = paletteBuilder();
  // The file's index for each state, which must be a whole number below the palette's length.
  const entries = Object.entries(pal);
  const ids = new Array(entries.length);
  const shortened = new Uint8Array(entries.length);
  for (const [key, i] of entries) {
    // Sponge defaults a missing domain to minecraft. Keep long unknown states within the reader's existing limit.
    const path = /^[a-z0-9_./-]+(?:\[|$)/.test(key);
    const text = path && key.length + 'minecraft:'.length <= MAX_STATE ? `minecraft:${key}` : key;
    const state = parseState(text);
    if (!state || !Number.isInteger(i) || i < 0 || i >= entries.length || ids[i] !== undefined)
      throw new Error(DAMAGED);
    ids[i] = add(state);
    shortened[i] = Number(text !== key);
  }
  // Different file indices can share one state. Only spellings used by placed blocks had a Materials row.
  const bare = new Uint8Array(palette.length);
  const qualified = new Uint8Array(palette.length);
  const blocks = sections(size, max);
  let p = 0;
  for (let n = 0, x = 0, y = 0, z = 0; n < total; n++) {
    let v = 0;
    // An index is below the palette's length, which readNbt caps at 2 million, so 3 bytes (21 bits) always do; a
    // longer one is damaged rather than cut down to some index that happens to exist.
    for (let shift = 0; ; shift += 7) {
      if (p >= data.length || shift > 14) throw new Error(DAMAGED);
      const b = data[p++];
      v |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
    }
    if (ids[v] === undefined) throw new Error(DAMAGED);
    (shortened[v] ? bare : qualified)[ids[v]] = 1;
    set(blocks, x, y, z, ids[v]);
    if (++x === size[0]) {
      x = 0;
      if (++z === size[2]) {
        z = 0;
        y++;
      }
    }
  }
  // Version 2 entities sit at their world position, so take the Offset off as Litematica does.
  const off =
    !v3 && Array.isArray(s.Offset) && s.Offset.length === 3 && s.Offset.every(Number.isInteger) ? s.Offset : [0, 0, 0];
  const entities = entitiesOf(
    s.Entities,
    off.map((v) => -v),
  );
  const blockEntities = blockEntitiesOf(v3 ? s.Blocks?.BlockEntities : s.BlockEntities);
  return {
    ...metadata(s.Metadata, s.DataVersion),
    origin: spongeOrigin(s),
    incomplete: p !== data.length || ambiguous(),
    size,
    palette,
    blocks: packed(blocks),
    entities,
    blockEntities,
    ...(bare.includes(1) && { spongeNames: { bare, qualified } }),
  };
}

/** Any of the three formats, told apart by what's inside rather than the file's name, in at most `max` sections. */
export function parse(nbt, max = MAX_SECTIONS) {
  const be = blockEntityReader();
  const list = structureBlocks(be);
  const root = readNbt(nbt, SKIP, { blocks: list.start }, lists(be));
  if (Array.isArray(root.size)) return structureOf(root, list, max);
  return compound(root.Regions) ? litematicOf(root, max) : spongeOf(root, max);
}

/**
 * A structure file's blocks list, packed as x, y, z, palette index so a Create schematic of millions of blocks fits.
 * Vanilla writes fields in hash order, so the list may come before the size and palette it refers to.
 */
function structureBlocks(blockEntityOf) {
  const list = { raw: null, count: 0, blockEntities: [] };
  list.start = (n, t, left) => {
    // An entry takes at least 24 bytes (pos, three bytes, state, their names and the end), so the 16 bytes each gets
    // here are never more than the file itself.
    if ((n && t !== 10) || n * 24 > left) throw new Error(DAMAGED);
    list.raw = new Int32Array(n * 4);
    list.count = 0;
    list.blockEntities = [];
    return (b) => {
      const { pos, state } = b;
      if (!Array.isArray(pos) || pos.length !== 3 || !pos.every(int32) || !int32(state)) throw new Error(DAMAGED);
      list.raw.set(pos, list.count * 4);
      list.raw[list.count * 4 + 3] = state;
      list.count++;
      const e = compound(b.nbt) && blockEntityOf({ ...b.nbt, x: pos[0], y: pos[1], z: pos[2] });
      if (e) list.blockEntities.push(e);
    };
  };
  return list;
}

/**
 * A vanilla structure as readLitematic returns one, plus `palettes`: how many it has (shipwrecks carry one per variant;
 * the first is drawn). Positions the list leaves out are structure void, which places nothing, so they stay air.
 */
function structureOf(root, { raw, count, blockEntities }, max) {
  const size = root.size;
  if (size.length !== 3 || !size.every((v) => Number.isInteger(v) && v >= 1)) throw new Error(DAMAGED);
  const [sx, sy, sz] = size;
  const total = sx * sy * sz;
  if (total > MAX_BOX) throw new Error(TOO_MANY_BLOCKS);
  const variants = Array.isArray(root.palettes);
  const palettes = variants ? root.palettes : [root.palette];
  const first = palettes[0];
  if (!Array.isArray(first) || !first.every(isState)) throw new Error(DAMAGED);
  // Keep the viewer’s first choice, but a fallback or conflicting declaration cannot prove equality.
  const uncertainPalette = root.palettes !== undefined && (!variants || root.palette !== undefined || !first.length);
  const { palette, add, ambiguous } = paletteBuilder();
  const ids = first.map(add);
  const blocks = sections(size, max);
  for (let i = 0; i < count * 4; i += 4) {
    const [x, y, z, state] = raw.subarray(i, i + 4);
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz || state < 0 || state >= ids.length)
      throw new Error(DAMAGED);
    set(blocks, x, y, z, ids[state]);
  }
  const entities = entitiesOf(root.entities);
  return {
    ...metadata(undefined, root.DataVersion),
    origin: [0, 0, 0],
    incomplete: raw === null || uncertainPalette || ambiguous(),
    size,
    palette,
    blocks: packed(blocks),
    palettes: palettes.length,
    entities,
    blockEntities,
  };
}

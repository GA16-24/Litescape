// What the viewer draws for a schematic file: the file's blocks (schematic.js) with their looks from a block table
// (BlockTable.java). The desktop app and web pages both run this, so it uses nothing of Node's or the DOM's.

import { blockId, stateKey } from './schematic.js';

/** The schematic's bottom goes at Y 64 in the test world, lower if it wouldn't fit under the build limit. */
export const originOf = (size) => [0, Math.max(-64, Math.min(64, 320 - size[1])), 0];

// Blocks renamed since 1.13 (the DataFixer's renames, only those whose old id no longer exists).
const RENAMED = {
  'minecraft:sign': 'minecraft:oak_sign', // 1.14
  'minecraft:wall_sign': 'minecraft:oak_wall_sign', // 1.14
  'minecraft:grass_path': 'minecraft:dirt_path', // 1.17
  'minecraft:grass': 'minecraft:short_grass', // 1.20.3
  'minecraft:chain': 'minecraft:iron_chain', // 1.21.9
};
const WALL_SIDE = { true: 'low', false: 'none' }; // walls before 1.16 had boolean sides

const props = (p) => Object.fromEntries(p ? p.split(',').map((kv) => kv.split('=')) : []);
const byBlock = new WeakMap();

/**
 * The table's state closest to one saved by an older Minecraft: the most properties in common, then the most of the block's
 * defaults, so a property added since takes its default and a value that's gone falls back to it. Null for unknown blocks.
 */
function closest(table, st) {
  if (!byBlock.has(table)) {
    const m = new Map();
    for (const e of Object.values(table.states)) {
      if (!m.has(e.n)) m.set(e.n, []);
      m.get(e.n).push([e, props(e.p)]);
    }
    byBlock.set(table, m);
  }
  const blocks = byBlock.get(table);
  const n = RENAMED[blockId(st)] ?? blockId(st);
  const states = blocks.get(n);
  if (!states) return null;
  const want = { ...(st.properties ?? st.Properties) };
  if (n.endsWith('_wall')) for (const k of ['north', 'east', 'south', 'west']) want[k] = WALL_SIDE[want[k]] ?? want[k];
  const def = props(table.defaults?.[n]);
  let best = null;
  let bestScore = -1;
  for (const [e, p] of states) {
    let score = 0;
    // A table saved before the mod listed defaults has none; false is the usual default (waterlogged, powered, …).
    for (const k in p) score += (p[k] === want[k]) * 100 + (p[k] === (def[k] ?? 'false'));
    if (score > bestScore) [best, bestScore] = [e, score];
  }
  return best;
}

/** A palette entry from the table, its texture indices renumbered by texOf. */
function withTex(e, texOf) {
  if (e.air) return e;
  const out = { ...e, q: e.q.map(([t, ...rest]) => [texOf(t), ...rest]) };
  if (e.f) out.f = { ...e.f, t: texOf(e.f.t) };
  return out;
}

/** Collects the table textures a reply uses: `tex` lists them, and `texOf` gives a table index's place in it. */
function texList(table) {
  const used = new Map();
  const tex = [];
  const texOf = (i) => {
    if (!used.has(i)) {
      used.set(i, tex.length);
      tex.push(table.tex[i]);
    }
    return used.get(i);
  };
  return { tex, texOf };
}

/** The viewer's /api/blocks, as the mod's WebServer.blocks lists them: every block the table draws with a model. */
export function blocksOf(table) {
  const blocks = [];
  for (const [n, p] of Object.entries(table.defaults ?? {})) {
    const key = p ? `${n}[${p}]` : n;
    const e = Object.hasOwn(table.states, key) ? table.states[key] : null;
    if (!e || e.air || e.fallback) continue;
    const icon = table.items?.[e.i ?? n] || table.tex[e.q[0]?.[0]]?.id || '';
    blocks.push([n, icon, p.replace(/=[^,]*/g, ''), e.be ?? '']);
  }
  return { blocks };
}

/** The viewer's /api/block: every state of block `n` as palette entries, or null when the table doesn't have it. */
export function blockOf(table, n) {
  if (!Object.hasOwn(table.defaults ?? {}, n)) return null;
  const { tex, texOf } = texList(table);
  const states = Object.entries(table.states)
    .filter(([k]) => k === n || k.startsWith(`${n}[`))
    .map(([, e]) => withTex(e, texOf));
  return { states, def: table.defaults[n], tex };
}

const AIR = /^minecraft:((cave_|void_)?air|structure_void)$/;
// A whole block's faces (down, up, north, south, west, east), each corner as x, y, z bits from the texture's top left.
const FACES = [
  '001 000 100 101',
  '010 011 111 110',
  '110 100 000 010',
  '011 001 101 111',
  '010 000 001 011',
  '111 101 100 110',
];
const UV = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
];
/** A plain cube for a block no table knows, in a shade of its own so two kinds tell apart. `t` is its tile's index. */
function placeholder(n, t) {
  const h = [...n].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
  const tint = 0xa0a0a0 + (h & 0x3f3f3f);
  return FACES.map((f, side) => [
    ...[t, side, tint, 0, side],
    ...f.split(' ').flatMap((at, k) => [...[...at].map(Number), ...UV[k]]),
  ]);
}

// Group by the displayed block, including the table's renames, after looking up every state.
function spongeTicks(s, palette) {
  const groups = new Map();
  palette.forEach(({ n, air }, i) => {
    if (air || !s.spongeNames.bare[i]) return;
    const tick = `block|${n}`;
    if (!groups.has(tick)) groups.set(tick, new Set());
    groups.get(tick).add(blockId(s.palette[i]).slice('minecraft:'.length));
  });
  palette.forEach(({ n }, i) => {
    if (s.spongeNames.qualified[i]) groups.get(`block|${n}`)?.add(n);
  });
  return Object.fromEntries(Array.from(groups, ([tick, names]) => [tick, [...names]]));
}

/** The viewer's /api/view answer for a schematic, blocks as a Uint16Array, with only the textures it uses. Blocks the table doesn't have at all show as plain cubes. */
export function viewOf(s, table, id, origin = originOf(s.size)) {
  const { tex, texOf } = texList(table);
  const unknown = new Set();
  let tile = -1; // the placeholder's texture, which the viewer paints itself
  const palette = s.palette.map((st) => {
    const key = stateKey(st);
    // hasOwn: an id like "constructor" would otherwise find Object's own properties.
    const e = (Object.hasOwn(table.states, key) ? table.states[key] : null) ?? closest(table, st);
    if (!e) {
      const n = blockId(st);
      if (AIR.test(n)) return { n, p: '', air: true };
      unknown.add(n);
      if (tile < 0) tile = tex.push({ id: 'litescape:unknown', w: 16, h: 16 }) - 1;
      const p = stateKey(st).slice(n.length + 1, -1);
      return {
        n,
        p,
        air: false,
        opaque: true,
        selfCull: false,
        light: 0,
        spawnOn: false,
        spawnIn: false,
        q: placeholder(n, tile),
      };
    }
    return withTex(e, texOf);
  });
  return {
    type: 'file',
    id,
    name: s.name,
    source: 'file',
    dataVersion: s.dataVersion,
    origin,
    size: s.size,
    contents: {},
    entities: s.entities.map(({ variant, kind, ...e }) => {
      const art = variant && table.paintings && Object.hasOwn(table.paintings, variant) && table.paintings[variant];
      const held = heldLook(e, table);
      const look = kindLook(kind, table);
      return {
        ...e,
        ...(art && { art }),
        ...(held && { held }),
        ...(look && { look }),
        ...(e.pos && { pos: e.pos.map((v, k) => v + origin[k]) }),
      };
    }),
    icons: iconsOf(s.entities, table),
    looks: looksOf(s.entities, table),
    ...(table.frames && s.entities.some((e) => e.id.endsWith('item_frame')) && { frames: table.frames }),
    ...blockEntityExtras(s.blockEntities, origin),
    blocks: s.blocks,
    ...(s.spongeNames && { spongeTicks: spongeTicks(s, palette) }),
    palette,
    tex,
    biomes: [],
    unknown: [...unknown],
  };
}

/** The view's "signs" and "layers" from the file's block entities, keyed by world position like the mod's. */
function blockEntityExtras(list = [], origin) {
  const signs = {},
    layers = {};
  for (const { pos, sign, layers: l } of list) {
    const key = pos.map((v, k) => v + origin[k]).join(',');
    if (sign) signs[key] = sign;
    if (l) layers[key] = l;
  }
  return { ...(Object.keys(signs).length && { signs }), ...(Object.keys(layers).length && { layers }) };
}

/** The look of a frame's item from the block table: the plain item's, since a file's item components aren't read. */
function heldLook(e, table) {
  const id = /^minecraft:(glow_)?item_frame$/.test(e.id) && e.items?.[0]?.[0];
  return id && id !== 'minecraft:filled_map' && table.looks && Object.hasOwn(table.looks, id) ? id : undefined;
}

/** The look of the entity's kind from the block table, the same for every armor stand that has the same flags. */
function kindLook(kind, table) {
  return kind && table.entities && Object.hasOwn(table.entities, kind) ? `entity ${kind}` : undefined;
}

/** The block table's looks the entities' frames hold, by item id, and the entities' own, by "entity " and their kind. */
function looksOf(entities, table) {
  const looks = {};
  for (const e of entities) {
    const id = heldLook(e, table);
    if (id) looks[id] = table.looks[id];
    if (kindLook(e.kind, table)) looks[`entity ${e.kind}`] = table.entities[e.kind];
  }
  return looks;
}

/** The icon sprite of each item id the entities name, from the block table's items (older tables have none). */
function iconsOf(entities, table) {
  const icons = {};
  for (const id of entities.flatMap((e) => [e.id, ...(e.items || []).map(([item]) => item)]))
    if (table.items && Object.hasOwn(table.items, id)) icons[id] = table.items[id];
  return icons;
}

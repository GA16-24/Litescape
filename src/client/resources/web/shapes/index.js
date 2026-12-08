// Litescape's own block shapes: how a block looks, worked out from its name and state, without the game's files.
// docs/block-shapes.md says how they were made and describes the block table they come in.

import { BUILDING } from './building.js';
import { DECOR, FRAMES } from './decor.js';
import * as facts from './facts.js';
import { WATER } from './palette.js';
import { PLANTS } from './plants.js';
import { pack } from './quads.js';
import { REDSTONE } from './redstone.js';
import { SPECIAL } from './special.js';

/** "age=0-3 lit facing=north|south" as [['age', ['0', …]], …], sorted by name; the first value is the default. */
function properties(text) {
  return text
    .split(' ')
    .filter(Boolean)
    .map((prop) => {
      const [name, values = 'false|true'] = prop.split('=');
      const [, lo, hi] = /^(\d+)-(\d+)$/.exec(values) ?? [];
      return [name, hi ? Array.from({ length: hi - lo + 1 }, (_, k) => `${+lo + k}`) : values.split('|')];
    })
    .sort(([a], [b]) => (a < b ? -1 : 1));
}

const BLOCKS = new Map();
for (const [names, props, draw, known = {}] of [...BUILDING, ...PLANTS, ...REDSTONE, ...DECOR, ...SPECIAL])
  for (const id of typeof names === 'string' ? names.split(/\s+/) : names) {
    if (BLOCKS.has(id)) throw new Error(`Two shapes for ${id}`);
    BLOCKS.set(id, { props: properties(props), draw, known });
  }

const AIR = new Set(['air', 'cave_air', 'void_air']);
for (const id of AIR) BLOCKS.set(id, { props: [], draw: () => [], known: {} });

/** A flag that holds for the block, or only for some of its states. */
const flag = (v, p) => !!(typeof v === 'function' ? v(p) : v);

/** Whether the block's top is one whole, level face. */
const levelTop = (quads) =>
  quads.some(
    (q) => q[1] === 1 && [0, 2].every((c) => [0, 1].every((edge) => [5, 10, 15, 20].some((k) => q[k + c] === edge))),
  );

/** Textures by name, in the order they were first asked for. */
class Textures {
  list = [];
  #at = new Map();
  of(name) {
    const id = name.includes('/') ? name : `block/${name}`;
    if (!this.#at.has(id)) {
      const [w, h] = facts.size(id);
      this.#at.set(id, this.list.push({ id: `minecraft:${id}`, w, h }) - 1);
    }
    return this.#at.get(id);
  }
}

/** A palette entry: the block in one of its states. `p` has every property the block has. */
function entry(id, p, textures) {
  const { props, draw, known } = BLOCKS.get(id);
  const out = { n: `minecraft:${id}` };
  const item = facts.item(id);
  if (item !== id) out.i = `minecraft:${item}`;
  out.p = keyOf(props.map(([k]) => [k, p[k]]));
  out.air = AIR.has(id);
  if (out.air) return out;
  const be = facts.blockEntity(id);
  if (be) out.be = `minecraft:${be}`;
  const through = flag(known.through, p);
  const fluid = facts.fluid(id, p);
  out.opaque = flag(known.opaque, p);
  out.selfCull = id === fluid?.[0] || flag(known.selfCull, p);
  out.light = facts.light(id, p);
  out.q = draw(id, p).map((q) => pack(q, textures.of(q.t), facts.layer(q.t, out.opaque)));
  out.spawnOn = !through && (levelTop(out.q) || facts.level(id)) && facts.spawns(id, p);
  out.spawnIn = through && !fluid && !facts.keepsClear(id);
  out.open = through && !fluid;
  out.collides = !through;
  Object.assign(out, known.extra?.(id, p));
  if (fluid) {
    const [k, eighths] = fluid;
    const water = k === 'water';
    out.f = { k, t: textures.of(`${k}_still`), c: water ? WATER : -1, l: water ? 2 : 0, h: eighths / 9 };
  }
  return out;
}

// Blocks and states from before Minecraft renamed them.
const RENAMED = {
  sign: 'oak_sign',
  wall_sign: 'oak_wall_sign',
  grass_path: 'dirt_path',
  grass: 'short_grass',
  chain: 'iron_chain',
};

/** The block and its full state for one read from a file, or null for a block there's no shape for. */
function resolve(name, given = {}) {
  let id = /^(?:minecraft:)?([a-z0-9_]+)$/.exec(name)?.[1];
  id = Object.hasOwn(RENAMED, id) ? RENAMED[id] : id;
  const block = BLOCKS.get(id);
  if (!block) return null;
  const p = {};
  for (const [key, values] of block.props) {
    let v = given[key];
    // Walls' sides were true or false before Minecraft 1.16.
    if (id.endsWith('_wall') && values[0] === 'none') v = { true: 'low', false: 'none' }[v] ?? v;
    p[key] = values.includes(v) ? v : values[0];
  }
  return { id, p };
}

const frames = Object.fromEntries(
  Object.entries(FRAMES).map(([id, quads]) => [
    `minecraft:${id}`,
    quads.map((q) => pack(q, `minecraft:block/${q.t}`, 0)),
  ]),
);

const keyOf = (pairs) => pairs.map(([k, v]) => `${k}=${v}`).join(',');

/**
 * A block table for the states of a schematic, [{ id or Name, properties or Properties }, …]: "states" by their key in the
 * file, "defaults", "tex" and "frames", like the mod's table. Blocks there's no shape for (a mod's) aren't in it.
 */
export function tableFor(list) {
  const textures = new Textures();
  const states = {},
    defaults = {};
  for (const s of list) {
    const name = s.id ?? s.Name;
    const given = s.properties ?? s.Properties ?? {};
    const found = resolve(name, given);
    if (!found) continue;
    const props = keyOf(Object.entries(given).sort(([a], [b]) => (a < b ? -1 : 1)));
    states[props ? `${name}[${props}]` : name] ??= entry(found.id, found.p, textures);
    defaults[`minecraft:${found.id}`] = keyOf(BLOCKS.get(found.id).props.map(([k, [v]]) => [k, v]));
  }
  return { states, defaults, tex: textures.list, frames };
}

/** Every state of every block, or of the named ones. */
export function allStates(ids = BLOCKS.keys()) {
  return [...ids].flatMap((id) =>
    BLOCKS.get(id)
      .props.reduce((list, [k, values]) => list.flatMap((p) => values.map((v) => ({ ...p, [k]: v }))), [{}])
      .map((properties) => ({ id: `minecraft:${id}`, properties })),
  );
}

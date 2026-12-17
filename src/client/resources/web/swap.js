// Material swaps: [{ from, to }] block ids that turn every state of one block in a view into another block.

import { blockXYZ } from './sections.js';

/** The inspector can still show the old indices between acceptance and the new copy finishing its download. */
export function currentSwapView({ data, loadingKey }, scope, list) {
  return !!data && data.scope === scope && data.swapList === list && (!loadingKey || loadingKey === data.loadToken);
}

/** The accepted copy already includes this prefix. Appending swaps keeps their objects, resetting creates new ones. */
export function remainingSwaps(list, sent, accepted) {
  if (!list || !accepted || sent?.id !== accepted) return list;
  return sent.list.every((pair, i) => list[i] === pair) ? list.slice(sent.list.length) : list;
}

const props = (p) => Object.fromEntries(p ? p.split(',').map((kv) => kv.split('=')) : []);

/**
 * The entry of `b` (an /api/block reply) that a state with properties `p` becomes: every property both blocks have keeps
 * its value where `b` accepts it, the rest take `b`'s defaults. Volume.swap in the mod picks the same state.
 */
export function carry(p, b) {
  const have = props(p),
    def = props(b.def),
    values = new Map();
  for (const e of b.states)
    for (const [k, v] of Object.entries(props(e.p))) {
      if (!values.has(k)) values.set(k, new Set());
      values.get(k).add(v);
    }
  const want = {};
  for (const [k, vs] of values) want[k] = Object.hasOwn(have, k) && vs.has(have[k]) ? have[k] : def[k];
  const fits = (e) => Object.entries(props(e.p)).every(([k, v]) => want[k] === v);
  return b.states.find(fits) ?? b.states.find((e) => e.p === b.def);
}

// Chests, trapped chests and barrels hold the same 27 slots, so their items carry over between them.
const CHESTS = new Set(['minecraft:chest', 'minecraft:trapped_chest', 'minecraft:barrel']);

/** Whether a block's data (items, sign text, patterns) carries over from block `a` to `b`, each with its block entity type. */
export const keepsData = (a, aBe, b, bBe) => (CHESTS.has(a) && CHESTS.has(b)) || (aBe || '') === (bBe || '');

/** How many blocks `n` in the view hold data it knows about: container items, sign text, banner patterns or sherds. */
export function withData(data, n, palette = data.palette) {
  const [sx, sy, sz] = data.size;
  const keys = new Set([data.contents, data.signs, data.layers].flatMap((o) => Object.keys(o || {})));
  let count = 0;
  for (const key of keys) {
    const [x, y, z] = key.split(',').map((v, k) => v - data.origin[k]);
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
    count += palette[blockXYZ(data.sec, x, y, z)]?.n === n;
  }
  return count;
}

/** Check the final replacements against this revision, even if the picker ran on an earlier copy. */
export function losesData(data, original) {
  for (let i = 0; i < original.length; i++) {
    const from = original[i],
      to = data.palette[i];
    if (!from?.be || from === to || keepsData(from.n, from.be, to.n, to.be)) continue;
    if (!data.contents || withData(data, from.n, original)) return to.n;
  }
  return null;
}

/**
 * Applies `swaps` in order to a view's `palette` and `tex` (replaced, never changed in place) with states from `blocks`
 * (id -> /api/block reply). Surroundings from `terrainFrom` on stay. Returns the palette indices each swap changed.
 */
export function applySwaps(data, swaps, blocks) {
  const tex = data.tex.slice(),
    at = new Map(tex.map((t, i) => [t.id, i]));
  const texOf = (reply) => (i) => {
    const id = reply.tex[i].id;
    if (!at.has(id)) at.set(id, tex.push(reply.tex[i]) - 1);
    return at.get(id);
  };
  const made = new Map(); // the target entry -> its copy in this view's textures
  const palette = data.palette.slice();
  const changed = swaps.map(({ from, to }) => {
    const reply = blocks.get(to),
      idx = [];
    if (!reply) return idx;
    const map = texOf(reply);
    palette.forEach((e, i) => {
      if (!e || e.air || i >= (data.terrainFrom ?? Infinity) || e.n !== from) return;
      const target = carry(e.p, reply);
      if (!target) return;
      if (!made.has(target)) {
        const out = { ...target, q: (target.q || []).map(([t, ...rest]) => [map(t), ...rest]) };
        if (target.f) out.f = { ...target.f, t: map(target.f.t) };
        made.set(target, out);
      }
      palette[i] = made.get(target);
      idx.push(i);
    });
    return idx;
  });
  data.palette = palette;
  data.tex = tex;
  return changed;
}

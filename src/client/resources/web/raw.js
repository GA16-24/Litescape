// Raw materials: block counts broken down through the game's crafting and stonecutter recipes (Recipes.java).

const EPS = 1e-9;

/** need: item id -> count; items: the view's recipes.items, { id: { r: [[made, [alternatives], ...]], u: uses } }.
 * Returns Maps { raw, left }, left being what rounded-up crafts make beyond the need. Each item takes the recipe needing
 * the fewest raw items, then the one making fewer per craft, then the first. An ingredient takes the first item it lists. */
export function rawMaterials(need, items) {
  const recipes = (id) => items[id]?.r || [];
  // Items that craft into each other (iron block, ingot, nugget) form one group; see dist below.
  const comp = new Map(),
    index = new Map(),
    low = new Map(),
    stack = [];
  const visit = (v) => {
    index.set(v, index.size);
    low.set(v, index.get(v));
    stack.push(v);
    for (const [, ...ings] of recipes(v))
      for (const w of ings.flat()) {
        if (!index.has(w)) visit(w);
        if (!comp.has(w)) low.set(v, Math.min(low.get(v), low.get(w)));
      }
    if (low.get(v) !== index.get(v)) return;
    const c = [];
    for (let w; w !== v; ) {
      w = stack.pop();
      comp.set(w, c);
      c.push(w);
    }
  };
  for (const id of need.keys()) if (!index.has(id)) visit(id);

  // A group breaks down to one base, the others only through recipes stepping towards it. The base is what a storage
  // block unpacks to (ingot from block, not nugget from ingot); failing that, the member most recipes use.
  const dist = new Map();
  const unpacksFrom = (v, c) =>
    recipes(v).flatMap(([made, ...ings]) =>
      made > 1 && ings.length === 1 ? ings[0].filter((w) => w !== v && comp.get(w) === c) : [],
    );
  for (const c of new Set(comp.values())) {
    const use = (id) => items[id]?.u || 0;
    const base = (v) => unpacksFrom(v, c).some((w) => !unpacksFrom(w, c).length);
    c.sort((a, b) => base(b) - base(a) || use(b) - use(a) || (a < b ? -1 : 1));
    dist.set(c[0], 0);
    for (let d = 0, grew = true; grew; d++) {
      grew = false;
      for (const v of c)
        if (
          !dist.has(v) &&
          recipes(v).some(([, ...ings]) => ings.flat().some((w) => dist.get(w) === d && comp.get(w) === c))
        ) {
          dist.set(v, d + 1);
          grew = true;
        }
    }
  }
  const allowed = (v, w) => comp.get(w) !== comp.get(v) || dist.get(w) < dist.get(v);

  const cost = new Map(),
    pick = new Map();
  const costOf = (v) => {
    if (cost.has(v)) return cost.get(v);
    let best = 1,
      bestMade = 0;
    for (const [made, ...ings] of recipes(v)) {
      let sum = 0;
      const used = [];
      for (const ing of ings) {
        const w = ing.find((w) => allowed(v, w)); // tag order: oak log before stripped oak log, coal before charcoal
        if (!w) {
          sum = Infinity;
          break;
        }
        sum += costOf(w);
        used.push(w);
      }
      const c = sum / made;
      if (sum < Infinity && (!pick.has(v) || c < best - EPS || (c < best + EPS && made < bestMade))) {
        best = c;
        bestMade = made;
        pick.set(v, [made, used]);
      }
    }
    cost.set(v, best);
    return best;
  };

  // Every use of an item is counted before it's crafted, so each item rounds up once.
  const order = [],
    seen = new Set();
  const walk = (v) => {
    if (seen.has(v)) return;
    seen.add(v);
    costOf(v);
    for (const w of pick.get(v)?.[1] || []) walk(w);
    order.push(v);
  };
  for (const id of need.keys()) walk(id);
  const want = new Map(need),
    raw = new Map(),
    left = new Map();
  for (const v of order.reverse()) {
    const n = want.get(v);
    if (!n) continue;
    const p = pick.get(v);
    if (!p) {
      raw.set(v, n);
      continue;
    }
    const crafts = Math.ceil(n / p[0]);
    if (crafts * p[0] > n) left.set(v, crafts * p[0] - n);
    for (const w of p[1]) want.set(w, (want.get(w) || 0) + crafts);
  }
  return { raw, left };
}

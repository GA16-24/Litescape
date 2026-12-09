// Survival build order, in stages of one kind of block at one height. Bottom-up, every block after something it can
// be placed against, attached blocks after the block they hang on, then parts that can fire when placed, then water
// sources once the blocks under and around them are in, then plants that need water, then lava last: water flowing
// onto a lava source turns it into obsidian.

/** Flags per block, for the card that says what to watch out for. */
export const ACTIVATES = 1; // observers, pistons, redstone: can fire as soon as they're placed
export const FLUID = 2; // a water source
export const FLOATING = 4; // nothing to place it against yet: needs a temporary block
export const FALLS = 8; // sand, gravel...: nothing under it, so it falls
export const LAVA = 16; // a lava source

const ACTIVATE =
  /^(observer|piston|sticky_piston|redstone_wire|repeater|comparator|redstone_torch|redstone_wall_torch|redstone_block|dispenser|dropper|tnt|crafter)$/;
const GRAVITY =
  /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|anvil|chipped_anvil|damaged_anvil|dragon_egg)$|_concrete_powder$/;
// Their state's `facing` points away from the wall they hang on.
const ON_WALL = /wall_torch$|^ladder$|_wall_sign$|_wall_banner$|_wall_head$|_wall_skull$|^tripwire_hook$/;
const ON_FLOOR =
  /torch$|^redstone_wire$|^repeater$|^comparator$|_pressure_plate$|carpet$|rail$|_sign$|_banner$|_door$|sapling$|^(sugar_cane|cactus|bamboo|wheat|carrots|potatoes|beetroots|nether_wart)$/;
// Can only be placed next to or in water, so they come after it.
const NEEDS_WATER = /^(sugar_cane|lily_pad|kelp|kelp_plant|seagrass|tall_seagrass)$/;
// Placed by the game together with another block, or never placed by hand.
const SKIP = /^(air|cave_air|void_air|light|structure_void|bubble_column|piston_head|moving_piston)$/;
const FACING = {
  north: [0, 0, -1],
  south: [0, 0, 1],
  west: [-1, 0, 0],
  east: [1, 0, 0],
  up: [0, 1, 0],
  down: [0, -1, 0],
};
const BELOW = [0, -1, 0],
  ABOVE = [0, 1, 0];

const neg = (d) => d && [-d[0], -d[1], -d[2]];

/** How the build order treats one palette entry: {skip} or {phase, host: [dx,dy,dz] | null, gravity}. */
export function rule(e) {
  if (!e || e.air || e.t) return { skip: true };
  const n = e.n.replace(/^minecraft:/, '');
  const p = Object.fromEntries((e.p || '').split(',').map((kv) => kv.split('=')));
  if (SKIP.test(n) || p.half === 'upper' || (n.endsWith('_bed') && p.part === 'head')) return { skip: true };
  if (n === 'water' || n === 'lava')
    return p.level && p.level !== '0' ? { skip: true } : { phase: n === 'water' ? 2 : 4, host: null };
  let host = null;
  if (p.face) host = p.face === 'floor' ? BELOW : p.face === 'ceiling' ? ABOVE : neg(FACING[p.facing]);
  else if (n === 'cocoa') host = FACING[p.facing];
  else if (ON_WALL.test(n)) host = neg(FACING[p.facing]);
  else if (p.hanging === 'true' || (n.endsWith('_hanging_sign') && !n.includes('wall'))) host = ABOVE;
  else if (ON_FLOOR.test(n) && !n.includes('hanging')) host = BELOW;
  const gravity = GRAVITY.test(n);
  if (gravity) host = BELOW;
  return { phase: NEEDS_WATER.test(n) ? 3 : ACTIVATE.test(n) ? 1 : 0, host: host || null, gravity };
}

/** Orders the blocks of a volume in sections (sections.js), indexed (y * sz + z) * sx + x. Returns
 * {order: cell indices in build order, flags: per entry of order, starts: where each stage begins in order, plus its end,
 *  values: per stage (phase * sy + y) * 2 + 1 when its blocks hang on others, rank: stage per slot of the sections,
 *  0xffff when not placed by hand}. Only the blocks get arrays, so a big box of air costs nothing. */
export function buildOrder({ sx, sy, sz, blocks, palette }) {
  const n = sx * sy * sz;
  const { at: sec, data } = blocks;
  const cx = (sx + 15) >> 4,
    cz = (sz + 15) >> 4;
  const rules = palette.map(rule);
  const solidAt = (e) => e && !e.air && !/^(minecraft:)?(water|lava|bubble_column)$/.test(e.n);
  const solid = palette.map(solidAt);
  /** The slot of the block at x, y, z, or -1 outside the box or in a section of air. */
  const slotAt = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return -1;
    const s = sec[((y >> 4) * cz + (z >> 4)) * cx + (x >> 4)];
    return s < 0 ? -1 : (s << 12) | ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
  };
  const xyz = (i) => {
    const x = i % sx;
    const r = (i - x) / sx;
    const z = r % sz;
    return [x, (r - z) / sz, z];
  };
  const placed = new Uint8Array(data.length); // 1 placed or terrain, 2 queued
  const stage = new Uint16Array(data.length).fill(0xffff);
  // Keys sort lower first; each holds its cell's index, key % n. A typed array: a plain one stops at 2^27 entries.
  const keys = new Float64Array(data.length);
  let nk = 0;
  for (let gy = 0, c = 0; gy < sy; gy += 16)
    for (let gz = 0; gz < sz; gz += 16)
      for (let gx = 0; gx < sx; gx += 16, c++) {
        const s = sec[c];
        if (s < 0) continue;
        for (let y = gy; y < Math.min(gy + 16, sy); y++)
          for (let z = gz; z < Math.min(gz + 16, sz); z++)
            for (let x = gx, k = (s << 12) | ((y & 15) << 8) | ((z & 15) << 4); x < Math.min(gx + 16, sx); x++, k++) {
              const p = data[k];
              if (palette[p]?.t && solid[p]) placed[k] = 1; // captured surroundings are already there to build against
              const r = rules[p];
              if (!r.skip) keys[nk++] = (r.phase * sy + y) * n + (y * sz + z) * sx + x;
            }
      }
  const cells = keys.subarray(0, nk).sort();
  const cellAt = (k) => cells[k] % n;
  /** The cell the block at i hangs on, or -1. */
  const hostOf = (i, x, y, z) => {
    const h = rules[data[slotAt(x, y, z)]].host;
    if (!h) return -1;
    const j = slotAt(x + h[0], y + h[1], z + h[2]);
    return j >= 0 && solid[data[j]] ? i + h[0] + (h[1] * sz + h[2]) * sx : -1;
  };
  const placedAt = (i) => {
    const [x, y, z] = xyz(i);
    return placed[slotAt(x, y, z)];
  };
  const keyOf = (i) => {
    const [x, y, z] = xyz(i);
    return (rules[data[slotAt(x, y, z)]].phase * sy + y) * n + i;
  };

  // Min-heap of placeable cells' keys.
  const heap = [];
  const push = (i, k) => {
    placed[k] = 2;
    const key = keyOf(i);
    let c = heap.push(key) - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p] <= key) break;
      heap[c] = heap[p];
      c = p;
    }
    heap[c] = key;
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      let c = 0;
      for (;;) {
        let m = 2 * c + 1;
        if (m >= heap.length) break;
        if (m + 1 < heap.length && heap[m + 1] < heap[m]) m++;
        if (heap[m] >= last) break;
        heap[c] = heap[m];
        c = m;
      }
      heap[c] = last;
    }
    return top % n;
  };
  const DIRS = [BELOW, ABOVE, [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
  const ready = (i, x, y, z) => {
    const h = hostOf(i, x, y, z);
    if (h >= 0) return placedAt(h) === 1;
    if (y === 0) return true; // the bottom layer sits on the ground
    for (const d of DIRS) {
      const j = slotAt(x + d[0], y + d[1], z + d[2]);
      if (j >= 0 && placed[j] === 1 && solid[data[j]]) return true;
    }
    return false;
  };
  const phaseAt = (i) => {
    const [x, y, z] = xyz(i);
    return rules[data[slotAt(x, y, z)]].phase;
  };
  const restsOnLater = (i) => {
    const [x, y, z] = xyz(i);
    const ph = rules[data[slotAt(x, y, z)]].phase;
    return DIRS.some((d) => {
      const j = slotAt(x + d[0], y + d[1], z + d[2]);
      return j >= 0 && placed[j] !== 1 && !rules[data[j]].skip && rules[data[j]].phase > ph && solid[data[j]];
    });
  };
  for (let c = 0; c < cells.length; c++) {
    const i = cellAt(c);
    const [x, y, z] = xyz(i);
    if (ready(i, x, y, z)) push(i, slotAt(x, y, z));
  }

  const order = new Int32Array(cells.length);
  const flags = new Uint8Array(cells.length);
  let s = 0,
    next = 0; // cursor into cells, for when nothing is placeable
  while (s < cells.length) {
    let i,
      f = 0;
    while (next < cells.length && placedAt(cellAt(next))) next++;
    const c = next < cells.length ? cellAt(next) : undefined; // the lowest block not placed or queued yet: it has nothing to be placed against
    // Wait for a later part only if c might rest on it; otherwise a floating block would wait behind redstone and water.
    if (heap.length && (c === undefined || phaseAt(c) >= phaseAt(heap[0] % n) || restsOnLater(c))) i = pop();
    else {
      i = c;
      // What it hangs on comes first; the guard stops at blocks that hang on each other.
      for (let k = 0; k < 8; k++) {
        const h = hostOf(i, ...xyz(i));
        if (h < 0 || placedAt(h)) break;
        i = h;
      }
      f |= FLOATING;
    }
    const [x, y, z] = xyz(i);
    const k = slotAt(x, y, z);
    const r = rules[data[k]];
    if (r.phase === 1) f |= ACTIVATES;
    if (r.phase === 2) f |= FLUID;
    if (r.phase === 4) f |= LAVA;
    if (r.gravity && hostOf(i, x, y, z) < 0 && i >= sx * sz) f |= FALLS;
    placed[k] = 1;
    order[s] = i;
    flags[s++] = f;
    if (!solid[data[k]]) continue; // nothing is placed against water or lava
    for (const d of DIRS) {
      const j = slotAt(x + d[0], y + d[1], z + d[2]);
      if (
        j >= 0 &&
        !placed[j] &&
        !rules[data[j]].skip &&
        ready(i + d[0] + (d[1] * sz + d[2]) * sx, x + d[0], y + d[1], z + d[2])
      )
        push(i + d[0] + (d[1] * sz + d[2]) * sx, j);
    }
  }

  // Each block's stage: its own kind and height, but never before the stage of the block it hangs on,
  // or of the earliest neighbor it can be placed against.
  const len = order.length;
  const value = new Int32Array(len);
  for (let k = 0; k < len; k++) {
    const i = order[k];
    const [x, y, z] = xyz(i);
    const r = rules[data[slotAt(x, y, z)]];
    let v = (r.phase * sy + y) * 2 + (r.host && !r.gravity ? 1 : 0);
    const h = hostOf(i, x, y, z);
    if (h >= 0) {
      const hs = stage[slotAt(...xyz(h))];
      if (hs !== 0xffff) v = Math.max(v, hs + 1);
    } else if (y > 0 && !(flags[k] & FLOATING)) {
      let m = Infinity;
      for (const d of DIRS) {
        const j = slotAt(x + d[0], y + d[1], z + d[2]);
        if (j < 0 || !solid[data[j]]) continue;
        if (palette[data[j]].t) m = -1;
        else if (stage[j] !== 0xffff) m = Math.min(m, stage[j]);
      }
      if (m !== Infinity) v = Math.max(v, m);
    }
    stage[slotAt(x, y, z)] = value[k] = v;
  }
  // Counting sort by stage, keeping the block order inside each stage.
  const at0 = new Int32Array(10 * sy + 4); // values reach (5 phases * sy) * 2
  for (const v of value) at0[v + 1]++;
  for (let v = 1; v < at0.length; v++) at0[v] += at0[v - 1];
  const sorted = new Int32Array(len);
  const sflags = new Uint8Array(len);
  const svalue = new Int32Array(len);
  for (let k = 0; k < len; k++) {
    const p = at0[value[k]]++;
    sorted[p] = order[k];
    sflags[p] = flags[k];
    svalue[p] = value[k];
  }
  const rank = stage.fill(0xffff); // reused: stages are known now
  const starts = [],
    values = [];
  for (let p = 0; p < len; p++) {
    const v = svalue[p];
    if (v !== values[values.length - 1]) {
      starts.push(p);
      values.push(v);
    }
    rank[slotAt(...xyz(sorted[p]))] = values.length - 1;
  }
  starts.push(len);
  return { order: sorted, flags: sflags, starts: Int32Array.from(starts), values: Int32Array.from(values), rank };
}

// Run as a worker (new Worker('order.js', { type: 'module' })), it orders volumes off the page's thread. An exported
// web page runs it as a classic worker with `export ` taken out, so it can't import anything.
if (typeof WorkerGlobalScope !== 'undefined')
  self.onmessage = (e) => {
    const r = buildOrder(e.data);
    self.postMessage({ id: e.data.id, ...r }, [r.order.buffer, r.rank.buffer, r.flags.buffer, r.starts.buffer]);
  };

// Synthetic builds for measuring big schematics (#401): node web-dev/big-builds.mjs <city|perimeter|megabase> <x> <y> <z> <out>.
// A city (ground, streets, buildings with windows, floors and furniture), a perimeter (stacked spawning floors) or a
// megabase (halls, farms and domes far apart), written as a .litematic. Prints what it made as JSON.
import fs from 'node:fs';
import zlib from 'node:zlib';

const [profile, SX, SY, SZ, out] = process.argv.slice(2);
const sx = +SX,
  sy = +SY,
  sz = +SZ;
const PAL = ['minecraft:air'];
const ids = new Map([['minecraft:air', 0]]);
const id = (s) => {
  if (!ids.has(s)) {
    ids.set(s, PAL.length);
    PAL.push(s);
  }
  return ids.get(s);
};
const V = new Uint8Array(sx * sy * sz);
const at = (x, y, z) => (y * sz + z) * sx + x;
const set = (x, y, z, b) => {
  if (x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz) V[at(x, y, z)] = b;
};
const fill = (x0, y0, z0, x1, y1, z1, b) => {
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  z0 = Math.max(0, z0);
  x1 = Math.min(sx - 1, x1);
  y1 = Math.min(sy - 1, y1);
  z1 = Math.min(sz - 1, z1);
  for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++) {
      const r = at(0, y, z);
      V.fill(b, r + x0, r + x1 + 1);
    }
};
let seed = 12345;
const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));

const B = {
  stone: id('minecraft:stone'),
  dirt: id('minecraft:dirt'),
  grass: id('minecraft:grass_block[snowy=false]'),
  bricks: id('minecraft:stone_bricks'),
  conc: id('minecraft:white_concrete'),
  gconc: id('minecraft:gray_concrete'),
  glass: id('minecraft:glass'),
  pane: id('minecraft:glass_pane[east=true,north=false,south=false,waterlogged=false,west=true]'),
  planks: id('minecraft:oak_planks'),
  spruce: id('minecraft:spruce_planks'),
  log: id('minecraft:oak_log[axis=y]'),
  leaves: id('minecraft:oak_leaves[distance=1,persistent=true,waterlogged=false]'),
  water: id('minecraft:water[level=0]'),
  slab: id('minecraft:smooth_stone_slab[type=bottom,waterlogged=false]'),
  road: id('minecraft:gray_concrete_powder'),
  andesite: id('minecraft:polished_andesite'),
  lantern: id('minecraft:lantern[hanging=false,waterlogged=false]'),
  chest: id('minecraft:chest[facing=north,type=single,waterlogged=false]'),
  hopper: id('minecraft:hopper[enabled=true,facing=down]'),
  hopperE: id('minecraft:hopper[enabled=true,facing=east]'),
  wire: id('minecraft:redstone_wire[east=side,north=none,power=0,south=none,west=side]'),
  repeater: id('minecraft:repeater[delay=1,facing=east,locked=false,powered=false]'),
  trapdoor: id('minecraft:oak_trapdoor[facing=north,half=top,open=true,powered=false,waterlogged=false]'),
  rail: id('minecraft:rail[shape=east_west,waterlogged=false]'),
  ice: id('minecraft:blue_ice'),
  magma: id('minecraft:magma_block'),
  observer: id('minecraft:observer[facing=up,powered=false]'),
  piston: id('minecraft:sticky_piston[extended=false,facing=up]'),
  stairs: id('minecraft:stone_brick_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]'),
  table: id('minecraft:crafting_table'),
  quartz: id('minecraft:smooth_quartz'),
  terracotta: id('minecraft:terracotta'),
  deepslate: id('minecraft:deepslate_tiles'),
  cobble: id('minecraft:cobblestone'),
  torch: id('minecraft:torch'),
};
const WALLS = [B.bricks, B.conc, B.gconc, B.quartz, B.terracotta, B.deepslate, B.spruce, B.andesite];
for (const c of ['red', 'blue', 'green', 'yellow', 'black', 'cyan', 'orange', 'light_gray'])
  WALLS.push(id(`minecraft:${c}_concrete`));

const DECOR = [];
for (const m of [
  'oak',
  'spruce',
  'birch',
  'stone_brick',
  'cobblestone',
  'sandstone',
  'quartz',
  'brick',
  'dark_oak',
  'andesite',
  'granite',
  'diorite',
])
  for (const f of ['north', 'south', 'east', 'west'])
    for (const h of ['top', 'bottom'])
      for (const sh of ['straight', 'inner_left', 'outer_right'])
        DECOR.push(id(`minecraft:${m}_stairs[facing=${f},half=${h},shape=${sh},waterlogged=false]`));
function building(x0, z0, w, d, h, y0) {
  const wall = WALLS[ri(0, WALLS.length - 1)];
  for (let y = y0; y < y0 + h; y++) {
    const floor = (y - y0) % 4 === 0;
    for (let x = x0; x < x0 + w; x++)
      for (let z = z0; z < z0 + d; z++) {
        const edge = x === x0 || z === z0 || x === x0 + w - 1 || z === z0 + d - 1;
        const corner = (x === x0 || x === x0 + w - 1) && (z === z0 || z === z0 + d - 1);
        if (edge) set(x, y, z, corner || floor || (x + z) % 3 === 0 ? wall : B.glass);
        else if (floor) set(x, y, z, B.planks);
      }
    if (!floor && (y - y0) % 4 === 1) {
      // furniture
      for (let k = 0; k < (w * d) / 40; k++)
        set(
          ri(x0 + 1, x0 + w - 2),
          y,
          ri(z0 + 1, z0 + d - 2),
          k % 4 === 3 ? DECOR[ri(0, DECOR.length - 1)] : [B.chest, B.table, B.lantern][k % 4],
        );
    }
  }
  fill(x0, y0 + h, z0, x0 + w - 1, y0 + h, z0 + d - 1, wall);
}
function tree(x, y, z) {
  const h = ri(4, 6);
  fill(x - 2, y + h - 2, z - 2, x + 2, y + h, z + 2, B.leaves);
  fill(x - 1, y + h + 1, z - 1, x + 1, y + h + 1, z + 1, B.leaves);
  fill(x, y, z, x, y + h - 1, z, B.log);
}
function city() {
  const g = Math.min(8, sy - 1);
  fill(0, 0, 0, sx - 1, g - 3, sz - 1, B.stone);
  fill(0, g - 2, 0, sx - 1, g - 1, sz - 1, B.dirt);
  fill(0, g, 0, sx - 1, g, sz - 1, B.grass);
  const block = 48,
    street = 6;
  for (let bx = 0; bx < sx; bx += block)
    for (let bz = 0; bz < sz; bz += block) {
      fill(bx, g, bz, bx + street - 1, g, bz + block - 1, B.road);
      fill(bx, g, bz, bx + block - 1, g, bz + street - 1, B.road);
      for (let k = 0; k < 6; k++) set(bx + 3, g + 1, bz + ri(10, block - 2), B.lantern);
      if (rnd() < 0.15) {
        for (let k = 0; k < 8; k++) tree(bx + ri(street + 3, block - 4), g + 1, bz + ri(street + 3, block - 4));
        continue;
      }
      const inner = block - street;
      const n = ri(2, 3);
      for (let k = 0; k < n; k++) {
        const w = ri(12, inner - 4),
          d = ri(12, Math.floor(inner / n) - 2);
        const x0 = bx + street + ri(1, inner - w - 1),
          z0 = bz + street + k * Math.floor(inner / n) + 1;
        const tall = rnd() < 0.2 ? ri(60, Math.max(61, sy - g - 30)) : ri(12, 50);
        building(x0, z0, w, d, Math.min(tall, sy - g - 3), g + 1);
      }
    }
}
function farm(cx, cz, r, top) {
  // stacked spawning floors with water and trapdoors, glass walls, a drop shaft to a killing floor of hoppers and chests
  const bottom = Math.max(4, top - 70);
  for (let y = bottom + 10; y <= top; y += 3) {
    fill(cx - r, y, cz - r, cx + r, y, cz + r, B.slab);
    fill(cx - r, y + 1, cz - r, cx + r, y + 1, cz - r, B.water);
    fill(cx - 2, y, cz - 2, cx + 2, y, cz + 2, 0);
    for (let x = cx - 3; x <= cx + 3; x++) set(x, y + 1, cz - 3, B.trapdoor);
  }
  for (let y = bottom; y <= top + 2; y++)
    for (let t = -r - 1; t <= r + 1; t++) {
      set(cx + t, y, cz - r - 1, B.glass);
      set(cx + t, y, cz + r + 1, B.glass);
      set(cx - r - 1, y, cz + t, B.glass);
      set(cx + r + 1, y, cz + t, B.glass);
    }
  fill(cx - 2, bottom, cz - 2, cx + 2, bottom, cz + 2, B.magma);
  fill(cx - 2, bottom - 1, cz - 2, cx + 2, bottom - 1, cz + 2, B.hopperE);
  fill(cx - 2, bottom - 2, cz - 2, cx + 2, bottom - 2, cz + 2, B.chest);
  for (let x = cx - 8; x <= cx + 8; x++) {
    set(x, bottom - 3, cz + 4, B.wire);
    set(x, bottom - 3, cz + 5, B.repeater);
    set(x, bottom - 3, cz + 6, B.observer);
  }
}
function perimeter() {
  const top = sy - 6;
  for (let cx = 128; cx < sx; cx += 256)
    for (let cz = 128; cz < sz; cz += 256) {
      farm(cx, cz, 28, top);
      // the edges of the dug-out area: a ring of glass at the bottom, and pillars marking it
      for (let t = cx - 127; t <= cx + 127; t += 16) {
        fill(t, 0, cz - 127, t, 3, cz - 127, B.glass);
        fill(t, 0, cz + 127, t, 3, cz + 127, B.glass);
      }
    }
}
function megabase() {
  // a few storage halls, farms and domes joined by ice roads on rails, far apart
  const g = 40;
  for (let k = 0; k < (sx * sz) / 30000; k++) {
    const x = ri(20, sx - 60),
      z = ri(20, sz - 60),
      kind = k % 4;
    if (kind === 0) {
      building(x, z, 36, 24, 12, g);
      for (let y = g + 1; y < g + 10; y++)
        for (let t = 2; t < 34; t += 2) {
          fill(x + t, y, z + 2, x + t, y, z + 21, B.chest);
          set(x + t, y + 1, z + 3, B.hopperE);
        }
    } else if (kind === 1) farm(x + 20, z + 20, 12, Math.min(sy - 6, g + 80));
    else if (kind === 2) {
      const r = 18;
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = 0; c <= r; c++) {
            const d = Math.hypot(a, b, c);
            if (d > r - 1 && d <= r) set(x + 20 + a, g + c, z + 20 + b, B.glass);
          }
      fill(x + 4, g - 1, z + 4, x + 36, g - 1, z + 36, B.grass);
      for (let t = 0; t < 6; t++) tree(x + ri(10, 30), g, z + ri(10, 30));
    } else {
      fill(x, g - 1, z, x + 30, g + 20, z + 30, B.cobble);
      fill(x + 1, g, z + 1, x + 29, g + 19, z + 29, 0);
    }
  }
  for (let z = 32; z < sz; z += 128) {
    fill(0, g - 1, z, sx - 1, g - 1, z + 2, B.ice);
    fill(0, g, z + 1, sx - 1, g, z + 1, B.rail);
  }
}
({ city, perimeter, megabase })[profile]();

let solid = 0;
for (let i = 0; i < V.length; i++) if (V[i]) solid++;
const bits = Math.max(2, 32 - Math.clz32(PAL.length - 1));
const n = V.length,
  words = new Uint32Array(Math.ceil((n * bits) / 64) * 2);
for (let i = 0, p = 0; i < n; i++, p += bits) {
  const v = V[i];
  if (!v) continue;
  const w = p >>> 5,
    o = p & 31;
  words[w] |= v << o;
  if (o + bits > 32) words[w + 1] |= v >>> (32 - o);
}
// NBT
const parts = [];
const u8 = (v) => parts.push(Buffer.from([v]));
const i32 = (v) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(v);
  parts.push(b);
};
const str = (s) => {
  const b = Buffer.from(s);
  const l = Buffer.alloc(2);
  l.writeUInt16BE(b.length);
  parts.push(l, b);
};
const tag = (t, name) => {
  u8(t);
  str(name);
};
const xyz = (name, x, y, z) => {
  tag(10, name);
  for (const [k, v] of [
    ['x', x],
    ['y', y],
    ['z', z],
  ]) {
    tag(3, k);
    i32(v);
  }
  u8(0);
};
u8(10);
str('');
tag(3, 'MinecraftDataVersion');
i32(4671);
tag(3, 'Version');
i32(7);
tag(10, 'Metadata');
tag(8, 'Name');
str(`${profile} ${sx}x${sy}x${sz}`);
tag(8, 'Author');
str('synthetic');
xyz('EnclosingSize', sx, sy, sz);
tag(3, 'TotalBlocks');
i32(solid);
tag(3, 'TotalVolume');
i32(n);
u8(0);
tag(10, 'Regions');
tag(10, profile);
xyz('Position', 0, 0, 0);
xyz('Size', sx, sy, sz);
tag(9, 'BlockStatePalette');
u8(10);
i32(PAL.length);
for (const s of PAL) {
  const m = /^([^[]+)(?:\[(.*)\])?$/.exec(s);
  tag(8, 'Name');
  str(m[1]);
  if (m[2]) {
    tag(10, 'Properties');
    for (const kv of m[2].split(',')) {
      const [k, v] = kv.split('=');
      tag(8, k);
      str(v);
    }
    u8(0);
  }
  u8(0);
}
for (const k of ['TileEntities', 'Entities', 'PendingBlockTicks', 'PendingFluidTicks']) {
  tag(9, k);
  u8(0);
  i32(0);
}
tag(12, 'BlockStates');
i32(words.length / 2);
const head = Buffer.concat(parts);
const gz = zlib.createGzip({ level: 6 });
const file = fs.createWriteStream(out);
gz.pipe(file);
gz.write(head);
const CH = 1 << 20;
for (let w = 0; w < words.length; w += CH * 2) {
  const end = Math.min(words.length, w + CH * 2);
  const b = Buffer.alloc((end - w) * 4);
  for (let k = w, q = 0; k < end; k += 2, q += 8) {
    b.writeUInt32BE(words[k + 1], q);
    b.writeUInt32BE(words[k], q + 4);
  }
  if (!gz.write(b)) await new Promise((r) => gz.once('drain', r));
}
gz.end(Buffer.from([0, 0, 0]));
await new Promise((r) => file.on('close', r));
console.log(
  JSON.stringify({
    profile,
    size: [sx, sy, sz],
    positions: n,
    solid,
    density: +(solid / n).toFixed(4),
    palette: PAL.length,
    bits,
    bytes: fs.statSync(out).size,
  }),
);

// Compares the open look with the game's own textures, as numbers only: node open-look/check.mjs <client.jar>
// Fails when the game has a texture the look lacks, or one's average color strays or its pattern comes out like the game's.
import { readFileSync } from 'node:fs';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { draw, names } from './look.mjs';

/** The textures in a Minecraft client jar: name -> PNG bytes. */
function textures(jar) {
  const zip = readFileSync(jar);
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const out = new Map();
  let p = zip.readUInt32LE(end + 16);
  for (let k = zip.readUInt16LE(end + 10); k > 0; k--) {
    const nameLength = zip.readUInt16LE(p + 28);
    const file = zip.toString('utf8', p + 46, p + 46 + nameLength);
    const name = file.match(/^assets\/minecraft\/textures\/(.+)\.png$/)?.[1];
    if (name) {
      const local = zip.readUInt32LE(p + 42);
      const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(from, from + zip.readUInt32LE(p + 20));
      out.set(name, zip.readUInt16LE(p + 10) ? inflateRawSync(data) : data);
    }
    p += 46 + nameLength + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
  }
  return out;
}

/** A PNG's size and RGBA bytes. Reads the kinds Minecraft uses: up to 8 bits a channel, not interlaced. */
function readPng(buf) {
  const [w, h, bits, kind] = [buf.readUInt32BE(16), buf.readUInt32BE(20), buf[24], buf[25]];
  const parts = {};
  for (let p = 8; p < buf.length; p += 12 + buf.readUInt32BE(p)) {
    const type = buf.toString('latin1', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + buf.readUInt32BE(p));
    parts[type] = parts[type] ? Buffer.concat([parts[type], data]) : data;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  if (bits > 8 || buf[28])
    throw new Error(`Can't read a PNG with ${bits} bits a channel${buf[28] ? ', interlaced' : ''}`);
  const raw = inflateSync(parts.IDAT);
  const back = Math.max(1, (channels * bits) >> 3);
  const line = Math.ceil((w * channels * bits) / 8);
  const px = Buffer.alloc(line * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (line + 1)];
    for (let x = 0; x < line; x++) {
      const a = x >= back ? px[y * line + x - back] : 0;
      const b = y ? px[(y - 1) * line + x] : 0;
      const c = x >= back && y ? px[(y - 1) * line + x - back] : 0;
      const [da, db, dc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      const guess = [0, a, b, (a + b) >> 1, da <= db && da <= dc ? a : db <= dc ? b : c][filter];
      px[y * line + x] = raw[y * (line + 1) + 1 + x] + guess;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const y = Math.floor(i / w);
    const v = Array.from({ length: channels }, (_, k) => {
      const bit = ((i % w) * channels + k) * bits;
      return (px[y * line + (bit >> 3)] >> (8 - bits - (bit & 7))) & ((1 << bits) - 1);
    });
    if (kind === 3) rgba.set([...parts.PLTE.subarray(v[0] * 3, v[0] * 3 + 3), parts.tRNS?.[v[0]] ?? 255], i * 4);
    else {
      const full = v.map((n) => (n * 255) / ((1 << bits) - 1));
      const clear = parts.tRNS && full.length < 4 && v.every((n, k) => n === parts.tRNS.readUInt16BE(k * 2));
      const grey = channels < 3;
      rgba.set([full[0], full[grey ? 0 : 1], full[grey ? 0 : 2], clear ? 0 : (full[grey ? 1 : 3] ?? 255)], i * 4);
    }
  }
  return { w, h, rgba };
}

/** The average color of the pixels that show, in CIELAB, where a distance of about 2 is just visible. */
function color({ rgba }) {
  let n = 0;
  const sum = [0, 0, 0];
  for (let i = 0; i < rgba.length; i += 4) {
    n += rgba[i + 3];
    for (let k = 0; k < 3; k++) sum[k] += rgba[i + k] * rgba[i + 3];
  }
  if (!n) return null;
  const [r, g, b] = sum.map((s) =>
    s / n / 255 > 0.04045 ? ((s / n / 255 + 0.055) / 1.055) ** 2.4 : s / n / 255 / 12.92,
  );
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How alike two patterns are, whatever their colors: 1 is the same, 0 unrelated. Null when either is nearly even. */
function alike(a, b) {
  const pairs = [];
  const grey = (p, i) => 0.299 * p.rgba[i] + 0.587 * p.rgba[i + 1] + 0.114 * p.rgba[i + 2];
  for (let i = 0; i < Math.min(a.rgba.length, b.rgba.length); i += 4)
    if (a.rgba[i + 3] && b.rgba[i + 3]) pairs.push([grey(a, i), grey(b, i)]);
  if (pairs.length < 20) return null;
  const mean = [0, 1].map((k) => pairs.reduce((s, p) => s + p[k], 0) / pairs.length);
  const spread = [0, 1].map((k) => Math.sqrt(pairs.reduce((s, p) => s + (p[k] - mean[k]) ** 2, 0) / pairs.length));
  if (Math.min(...spread) < 2) return null;
  return pairs.reduce((s, p) => s + (p[0] - mean[0]) * (p[1] - mean[1]), 0) / pairs.length / spread[0] / spread[1];
}

/** What the viewer can ask for. The rest of the game's textures are its menus, its mobs and the cracks of mining. */
const DRAWN = new RegExp(
  `^(${[
    '(block|item|painting|trims|models/armor)/',
    'font/ascii$',
    'entity/(armorstand|banner|bed|bell|boat|chest|chest_boat|decorated_pot|minecart|shield|shulker|signs|trident)/',
    'entity/(banner_base|elytra|minecart|shield_base|shield_base_nopattern|trident)$',
    'entity/equipment/(humanoid|humanoid_leggings|wings)/',
    'entity/copper_golem/(?!.*eyes)',
    'entity/(conduit/base|end_crystal/end_crystal|enderdragon/dragon|skeleton/(wither_)?skeleton)$',
    'entity/(creeper/creeper|piglin/piglin|player/(slim|wide)/steve|zombie/zombie)$',
  ].join('|')})`,
);
const UNDRAWN = /^block\/(destroy_|debug)|^item\/empty_|_riptide$|shulker\/spark$|^trims\/color_palettes\//;
/** A trim's pattern is asked for in each metal's color, so one color stands for it here. */
const asked = (name) => (name.startsWith('trims/') ? `${name}_gold` : name);

/** How alike a pattern may be, and how far off its average color. Trims are colored later; paintings are other pictures. */
const ALIKE = 0.75;
const FAR = { block: 14, item: 25, entity: 14, models: 14, font: 14, trims: Infinity, painting: Infinity };
/** Alike only in where a shape puts its parts, each looked at side by side with the game's. A copy scores 1. */
const LAYOUT = {
  // A cover, pale or dark, above wooden boards.
  'block/bed_head_north': 0.77,
  'block/orange_bed_head_east': 0.76,
  'block/white_bed_foot_east': 0.87,
  'block/white_bed_foot_south': 0.83,
  'block/white_bed_foot_west': 0.87,
  'block/white_bed_head_east': 0.82,
  'block/white_bed_head_west': 0.82,
  'block/yellow_bed_foot_east': 0.84,
  'block/yellow_bed_foot_south': 0.78,
  'block/yellow_bed_foot_west': 0.85,
  'block/yellow_bed_head_east': 0.88,
  'block/yellow_bed_head_west': 0.87,
  // Dark bark around pale wood: the rings inside differ.
  'block/cherry_log_top': 0.96,
  'block/jungle_log_top': 0.79,
  'block/pale_oak_log_top': 0.95,
  'block/poplar_log_top': 0.86,
  // Boards and a post, or a hull and its chest, on a fixed sheet.
  'block/cherry_sign': 0.94,
  'block/pale_oak_sign': 0.88,
  'block/poplar_sign': 0.82,
  'entity/chest_boat/birch': 0.82,
  'entity/chest_boat/cherry': 0.89,
  'entity/chest_boat/pale_oak': 0.9,
  'entity/shield/shield_base': 0.87,
  'entity/shield_base': 0.87,
  'entity/signs/cherry': 0.89,
  'entity/signs/pale_oak': 0.82,
  // A few pixels of light beside a few of metal or wood.
  'block/end_rod': 0.83,
  'block/lantern': 0.89,
  'block/redstone_torch_off': 0.83,
  'block/sea_pickle': 0.81,
  'block/soul_lantern': 0.87,
  'block/torch': 0.8,
  'entity/end_crystal/end_crystal': 0.76,
  // A bright flower on dark leaves.
  'block/pink_tulip': 0.88,
  'block/torchflower': 0.76,
  'block/white_tulip': 0.92,
  // A plain face, lit along two edges.
  'block/cut_red_sandstone': 0.76,
  'block/polished_andesite': 0.81,
  'block/smooth_stone_slab_side': 0.82,
  // Snow over soil, a hole in a rim, a pot's mouth.
  'block/barrel_top_open': 0.89,
  'block/grass_block_snow': 0.83,
  'block/pitcher_crop_top': 0.77,
  // A ball, an egg, a bare stick.
  'item/fishing_rod_cast': 0.77,
  'item/snowball': 0.79,
  'item/spawn_egg': 0.76,
};
/** Colors further off, and why. */
const COLORS = {
  // Mob and player sheets are only painted where the viewer looks, as is the pole.
  'entity/banner/banner_base': 44,
  'entity/banner_base': 44,
  'entity/piglin/piglin': 22,
  'entity/player/slim/steve': 48,
  'entity/player/wide/steve': 48,
  'entity/zombie/zombie': 34,
  // The sides match the game's; the rest of the sheet doesn't.
  'entity/shulker/shulker_blue': 18,
  'entity/shulker/shulker_purple': 16,
  // Pale oak was darker until 1.21.4.
  'entity/signs/hanging/pale_oak': 19,
  // Lit brighter than the game draws them, or bigger in their bright part.
  'block/beetroots_stage3': 16,
  'block/blue_candle_lit': 16,
  'block/redstone_lamp_on': 18,
  'block/respawn_anchor_top': 16,
  'block/torchflower': 15,
  // Icons without the dark outline the game gives them.
  'item/crossbow_arrow': 29,
  'item/crossbow_firework': 27,
  'item/crossbow_pulling_0': 29,
  'item/crossbow_pulling_1': 28,
  'item/crossbow_pulling_2': 29,
  'item/crossbow_standby': 29,
  'item/diamond_axe': 27,
  'item/diamond_pickaxe': 29,
  'item/golden_pickaxe': 29,
  'item/iron_helmet': 30,
  'item/iron_horse_armor': 33,
  'item/light': 30,
  'item/purple_harness': 26,
  'item/yellow_bundle_open_back': 30,
  // Eggs in two of the colors of the mob.
  'item/panda_spawn_egg': 28,
  'item/snow_golem_spawn_egg': 28,
  'item/wandering_trader_spawn_egg': 31,
};

const game = textures(process.argv[2]);
const bad = [];
const rows = [];
for (const [name, file] of game) {
  const dye = name.match(/^(?:trims\/color_palettes|palettes\/trim)\/(?!trim_palette)(.+)/)?.[1];
  if (dye && !names.includes(`trims/entity/humanoid/coast_${dye}`)) bad.push(`${name} is a trim color without paint`);
  if (!DRAWN.test(name) || UNDRAWN.test(name)) continue;
  if (!names.includes(asked(name))) {
    bad.push(`${name} has no painter`);
    continue;
  }
  const [kind] = name.split('/');
  const theirs = readPng(file);
  const ours = draw(asked(name));
  if (theirs.w !== ours.w || theirs.h !== ours.h)
    bad.push(`${name} is ${ours.w}x${ours.h} pixels, the game's is ${theirs.w}x${theirs.h}`);
  // Only an animation's first frame counts.
  for (const p of [ours, theirs]) p.rgba = p.rgba.subarray(0, ours.w * ours.frame * 4);
  const [p, q] = [color(theirs), color(ours)];
  const row = { name, kind, off: p && q ? Math.hypot(...p.map((v, k) => v - q[k])) : 0, like: alike(ours, theirs) };
  rows.push(row);
  if (row.off > (COLORS[name] ?? FAR[kind])) bad.push(`${name} is ${row.off.toFixed(1)} off the game's average color`);
  if (row.like > (LAYOUT[name] ?? ALIKE)) bad.push(`${name}'s pattern is ${row.like.toFixed(3)} like the game's`);
}

const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const say = (line) => process.stdout.write(`${line}\n`);
for (const kind of Object.keys(FAR)) {
  const all = rows.filter((r) => r.kind === kind);
  if (!all.length) continue;
  const patterned = all.filter((r) => r.like !== null);
  const close = patterned.filter((r) => r.like > ALIKE).sort((a, b) => b.like - a.like);
  const far = all.toSorted((a, b) => b.off - a.off).slice(0, 8);
  say(`${kind}: ${all.length} textures`);
  if (FAR[kind] < Infinity) {
    say(`  colors: half within ${middle(all.map((r) => r.off)).toFixed(1)} of the game's average`);
    say(`  furthest: ${far.map((r) => `${r.name.slice(kind.length + 1)} ${r.off.toFixed(0)}`).join(', ')}`);
  }
  if (!patterned.length) continue;
  say(
    `  patterns: half below ${middle(patterned.map((r) => r.like)).toFixed(2)} alike, ${close.length} of ${patterned.length} above ${ALIKE}`,
  );
  if (close.length)
    say(`  closest: ${close.map((r) => `${r.name.slice(kind.length + 1)} ${r.like.toFixed(2)}`).join(', ')}`);
}
for (const line of bad) say(`✗ ${line}`);
process.exitCode = bad.length ? 1 : 0;

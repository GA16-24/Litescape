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
const DRAWN = /^(block|item|painting|entity\/(banner|shield|chest|signs|bed|boat|chest_boat|decorated_pot))\//;
const UNDRAWN = /^block\/(destroy_|debug)|^item\/empty_/;
/** How far an average color may be off. Icons are brighter than the game's on purpose, and paintings are other pictures. */
const FAR = { block: 18, item: 48, entity: 25, painting: Number.POSITIVE_INFINITY };
const ALIKE = 0.75;
/** Alike only in where a block's shape puts its parts, each looked at side by side with the game's. */
const PARTS = [
  /_bed_(head|foot)_(east|west|south)$|bed_head_north$/, // a cover, pale or dark, above wooden boards
  /_log_top$/, // dark bark around pale wood: the rings inside differ
  /_sign$|\/signs\/|\/chest_boat\/|\/shield_base$/, // boards and a post, or a hull and its chest, on a fixed sheet
  /lantern$|torch(_off)?$|end_rod$|sea_pickle$|end_crystal$/, // a few pixels of light beside a few of metal or wood
  /_tulip$|torchflower$/, // a bright flower on dark leaves
  /polished_andesite$|quartz_block_top$|cut_red_sandstone$|smooth_stone_slab_side$/, // a plain face, lit along two edges
  /grass_block_snow$|barrel_top_open$|pitcher_crop_top$/, // snow over soil, a hole in a rim, a pot's mouth
  /snowball$|spawn_egg$|fishing_rod_cast$/, // a ball, an egg, a bare stick
];

const game = textures(process.argv[2]);
const bad = [];
const rows = [];
for (const name of game.keys())
  if (DRAWN.test(name) && !UNDRAWN.test(name) && !names.includes(name)) bad.push(`${name} has no painter`);
for (const name of names) {
  const kind = name.split('/')[0];
  if (!game.has(name) || !(kind in FAR)) continue;
  const theirs = readPng(game.get(name));
  const ours = draw(name);
  if (theirs.w !== ours.w) bad.push(`${name} is ${ours.w} pixels wide, the game's is ${theirs.w}`);
  theirs.rgba = theirs.rgba.subarray(0, ours.rgba.length); // an animation's first frame
  const [p, q] = [color(theirs), color(ours)];
  const row = { name, kind, off: p && q ? Math.hypot(...p.map((v, k) => v - q[k])) : 0, like: alike(ours, theirs) };
  rows.push(row);
  // Mob and player sheets are only painted where the viewer looks: their heads.
  if (row.off > FAR[kind] && !/^entity\/(player|zombie|banner\/banner_base|banner_base)/.test(name))
    bad.push(`${name} is ${row.off.toFixed(0)} off the game's average color`);
  if (row.like > ALIKE && !PARTS.some((part) => part.test(name)))
    bad.push(`${name}'s pattern is ${row.like.toFixed(2)} like the game's`);
}

const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const say = (line) => process.stdout.write(`${line}\n`);
for (const kind of Object.keys(FAR)) {
  const all = rows.filter((r) => r.kind === kind);
  const patterned = all.filter((r) => r.like !== null);
  const close = patterned.filter((r) => r.like > ALIKE).sort((a, b) => b.like - a.like);
  const far = all.toSorted((a, b) => b.off - a.off).slice(0, 8);
  say(
    `${kind}: ${all.length} textures, half within ${middle(all.map((r) => r.off)).toFixed(1)} of the game's average color`,
  );
  say(`  furthest: ${far.map((r) => `${r.name.slice(kind.length + 1)} ${r.off.toFixed(0)}`).join(', ')}`);
  say(
    `  patterns: half below ${middle(patterned.map((r) => r.like)).toFixed(2)} alike, ${close.length} of ${patterned.length} above ${ALIKE}`,
  );
  if (close.length)
    say(`  closest: ${close.map((r) => `${r.name.slice(kind.length + 1)} ${r.like.toFixed(2)}`).join(', ')}`);
}
for (const line of bad) say(`✗ ${line}`);
process.exitCode = bad.length ? 1 : 0;

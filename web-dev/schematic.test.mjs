// node --test web-dev/schematic.test.mjs — schematic files made to break the reader: bombs, lies about lengths, markup,
// and thousands of randomly damaged ones. What the formats hold is tested in desktop/litematic.test.mjs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { blockEntityReader } from '../src/client/resources/web/blockentities.js';
import { viewOf } from '../src/client/resources/web/fileview.js';
import {
  DAMAGED,
  parse,
  TOO_BIG,
  TOO_LARGE,
  TOO_MANY_BLOCKS,
  TOO_MANY_KINDS,
  unpack,
} from '../src/client/resources/web/schematic.js';

const MESSAGES = [DAMAGED, TOO_BIG, TOO_LARGE, TOO_MANY_BLOCKS, TOO_MANY_KINDS];
const LIMIT = 2 ** 30;

// NBT, piece by piece, so a piece can lie about its length.
const i16 = (n) => Buffer.from([n >> 8, n]);
const i32 = (n) => Buffer.from([n >> 24, n >> 16, n >> 8, n]);
const f64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeDoubleBE(n);
  return b;
};
const str = (s) => Buffer.concat([i16(Buffer.byteLength(s)), Buffer.from(s)]);
const tag = (type, name, body) => Buffer.concat([Buffer.from([type]), str(name), body]);
const compound = (...tags) => Buffer.concat([...tags, Buffer.from([0])]);
const list = (type, items, n = items.length) => Buffer.concat([Buffer.from([type]), i32(n), ...items]);
const file = (...tags) => Buffer.concat([Buffer.from([10, 0, 0]), compound(...tags)]);

const sizeTag = (x, y, z) => tag(9, 'size', list(3, [i32(x), i32(y), i32(z)]));
const palette = (...ids) =>
  tag(
    9,
    'palette',
    list(
      10,
      ids.map((id) => compound(tag(8, 'Name', str(id)))),
    ),
  );
const block = (x, y, z, state, ...more) =>
  compound(tag(9, 'pos', list(3, [i32(x), i32(y), i32(z)])), tag(3, 'state', i32(state)), ...more);
const blocks = (...items) => tag(9, 'blocks', list(10, items));
const structure = (...tags) => file(sizeTag(2, 1, 1), palette('minecraft:stone'), blocks(block(0, 0, 0, 0)), ...tags);

const sponge = (...tags) =>
  file(
    tag(3, 'Version', i32(2)),
    ...['Width', 'Height', 'Length'].map((k) => tag(2, k, i16(2))),
    tag(10, 'Palette', compound(tag(3, 'minecraft:stone', i32(0)), tag(3, 'minecraft:oak_stairs[half=top]', i32(1)))),
    tag(7, 'BlockData', Buffer.concat([i32(8), Buffer.from([0, 1, 0, 1, 1, 0, 0, 1])])),
    ...tags,
  );

/** The reader's answer, or which of its messages it threw; any other error fails the test, and so does taking long. */
function read(nbt, ms = 8000) {
  const start = performance.now();
  try {
    return parse(nbt);
  } catch (e) {
    assert.ok(MESSAGES.includes(e.message), `an error nobody wrote for the player: ${e.stack}`);
    return e.message;
  } finally {
    assert.ok(performance.now() - start < ms, `took ${Math.round(performance.now() - start)} ms`);
  }
}

const stream = (bytes) => new Blob([bytes]).stream();

test('unpack gunzips, and stops at the limit instead of filling the memory', async () => {
  const nbt = structure();
  assert.deepEqual(Buffer.from(await unpack(stream(zlib.gzipSync(nbt)))), nbt);
  const bomb = zlib.gzipSync(Buffer.alloc(64 * 2 ** 20)); // 64 KB that unpack to 64 MB
  await assert.rejects(unpack(stream(bomb), 2 ** 20), { message: TOO_LARGE });
  await assert.rejects(unpack(stream(zlib.gzipSync(nbt).subarray(0, 40))), { message: DAMAGED });
  await assert.rejects(unpack(stream(Buffer.from('not a schematic'))), { message: DAMAGED });
  await assert.rejects(unpack(stream(Buffer.alloc(0))), { message: DAMAGED });
});

test('a file cut off anywhere is damaged', () => {
  const nbt = structure(tag(8, 'author', str('Steve')));
  assert.equal(read(nbt).size[0], 2);
  for (let n = 0; n < nbt.length; n++) assert.equal(read(nbt.subarray(0, n)), DAMAGED, `${n} of ${nbt.length} bytes`);
});

test('lengths that lie: lists, arrays and strings longer than the file, and negative ones', () => {
  for (const n of [1_000_000, 2 ** 31 - 1, -1]) {
    for (const [type, body] of [
      [7, i32(n)],
      [9, list(10, [], n)],
      [9, list(1, [], n)],
      [9, list(0, [], n)],
      [11, i32(n)],
      [12, i32(n)],
    ])
      assert.equal(read(structure(tag(type, 'x', body))), DAMAGED);
    for (const name of ['Entities', 'entities', 'BlockEntities', 'Items'])
      assert.equal(read(structure(tag(9, name, list(10, [], n)))), DAMAGED, `${name} ${n}`);
  }
  assert.equal(read(structure(tag(8, 'x', i16(65535)))), DAMAGED);
});

test('nesting deeper than the game allows', () => {
  const deep = (n) => {
    let b = compound();
    for (let i = 0; i < n; i++) b = compound(tag(10, 'a', b));
    return tag(10, 'x', b);
  };
  assert.equal(read(structure(deep(400))).size[0], 2);
  assert.equal(read(structure(deep(600))), DAMAGED);
  assert.equal(read(structure(deep(5000))), DAMAGED);
  const lists = Buffer.concat([...Array.from({ length: 100_000 }, () => list(9, [], 1)), list(0, [])]);
  assert.equal(read(structure(tag(9, 'x', lists))), DAMAGED);
});

test('more blocks, or more kinds of block, than the viewer draws', () => {
  const all = (x, y, z) => file(sizeTag(x, y, z), palette('minecraft:stone'), blocks());
  assert.deepEqual(read(all(1024, 1024, 1024)).size, [1024, 1024, 1024]);
  assert.equal(read(all(1024, 1024, 1025)), TOO_MANY_BLOCKS);
  // The box can be big, but a device sets how many 16³ sections it has room for.
  const nine = file(
    sizeTag(16 * 9, 1, 1),
    palette('minecraft:stone'),
    blocks(...[...Array(9)].map((_, i) => block(i * 16, 0, 0, 0))),
  );
  assert.equal(parse(nine, 9).blocks.used, 9);
  assert.throws(() => parse(nine, 8), { message: TOO_BIG });
  assert.equal(read(all(2 ** 31 - 1, 2 ** 31 - 1, 2 ** 31 - 1)), TOO_MANY_BLOCKS);
  assert.equal(read(all(0, 5, 5)), DAMAGED);
  const kinds = (n) => Array.from({ length: n }, (_, i) => `mod:b${i}`);
  assert.equal(read(file(sizeTag(1, 1, 1), palette(...kinds(32_767)), blocks())).palette.length, 32_768);
  assert.equal(read(file(sizeTag(1, 1, 1), palette(...kinds(32_768)), blocks())), TOO_MANY_KINDS);
  assert.equal(read(file(sizeTag(1, 1, 1), palette(`mod:${'b'.repeat(2000)}`), blocks())), DAMAGED);
});

test('lists of millions of nothing are passed over quickly', () => {
  const empty = Buffer.alloc(5_000_000); // that many empty compounds, 5 KB once gzipped
  for (const name of ['entities', 'BlockEntities', 'Items'])
    assert.equal(read(structure(tag(9, name, list(10, [empty], empty.length)))).size[0], 2);
  assert.equal(read(structure(tag(9, 'x', list(1, [empty], empty.length)))), TOO_LARGE);
  // A block's "nbt" that is an array, not block entity data: copied field by field it would be millions of fields.
  for (const [type, n] of [
    [7, empty.length],
    [12, empty.length / 8],
  ]) {
    const nbt = tag(type, 'nbt', Buffer.concat([i32(n), empty]));
    assert.equal(read(file(sizeTag(1, 1, 1), palette('a:b'), blocks(block(0, 0, 0, 0, nbt)))).size[0], 1);
  }
});

test("blank signs, which aren't kept: a million took ten seconds, and so did fewer with long text", () => {
  const sign = (Text1) => ({ x: 0, y: 0, z: 0, Text1 });
  for (const [blank, most] of [
    ['', 65_536],
    [' '.repeat(65_000), 1100],
  ]) {
    const keep = blockEntityReader();
    assert.ok(keep(sign('hi')).sign);
    for (let i = 0; i < most; i++) assert.equal(keep(sign(blank)), null);
    assert.equal(keep(sign('hi')), null);
  }
});

test('a crowd of entities, and ones a world away', () => {
  const at = (...p) => tag(9, 'pos', list(6, p.map(f64)));
  const painting = tag(10, 'nbt', compound(tag(8, 'id', str('minecraft:painting'))));
  const crowd = Array.from({ length: 30_000 }, () => compound(at(0, 0, 0), painting));
  assert.equal(read(structure(tag(9, 'entities', list(10, crowd)))).entities.length, 20_000);
  const far = [1e308, -Infinity, Number.NaN, 1e8].map((v) => compound(at(v, 0, 0), painting));
  for (const e of read(structure(tag(9, 'entities', list(10, far)))).entities) assert.equal(e.pos, undefined);
});

test('the parser preserves signed origins and distinguishes missing block data from empty space', () => {
  const offset = (...xyz) => tag(11, 'Offset', Buffer.concat([i32(xyz.length), ...xyz.map(i32)]));
  assert.deepEqual(parse(sponge(offset(-12, 7, 2))).origin, [-12, 7, 2]);
  assert.equal(parse(sponge(offset(1))).origin, null);
  assert.deepEqual(parse(sponge()).origin, [0, 0, 0]);
  const empty = file(sizeTag(1, 1, 1), palette('minecraft:air'), blocks());
  assert.deepEqual(parse(empty).origin, [0, 0, 0]);
  assert.equal(parse(empty).incomplete, false);
  assert.equal(parse(file(sizeTag(1, 1, 1), palette('minecraft:air'))).incomplete, true);

  const xyz = (...p) => compound(...p.map((v, k) => tag(3, 'xyz'[k], i32(v))));
  const region = (x, word) =>
    compound(
      tag(10, 'Size', xyz(-2, 1, -3)),
      tag(10, 'Position', xyz(x, -4, 7)),
      tag(9, 'BlockStatePalette', list(10, [compound(tag(8, 'Name', str('minecraft:stone')))])),
      tag(12, 'BlockStates', Buffer.concat([i32(1), i32(0), i32(word)])),
    );
  const lit = (word) =>
    file(tag(10, 'Regions', compound(tag(10, 'first', region(12, 0)), tag(10, 'last', region(-2, word)))));
  const valid = parse(lit(0));
  assert.deepEqual(valid.origin, [-3, -4, 5]);
  assert.deepEqual(valid.storedCounts, [0, 12]);
  assert.equal(valid.incomplete, false);
  const damaged = parse(lit(3));
  assert.deepEqual(damaged.storedCounts, [0, 11]);
  assert.equal(damaged.incomplete, true);
});

test('ambiguous Sponge states cannot silently overwrite another state or property', () => {
  const pal = (key, i) => tag(10, 'Palette', compound(tag(3, 'minecraft:air', i32(0)), tag(3, key, i32(i))));
  assert.equal(read(sponge(pal('minecraft:lever[powered=true,powered=false]', 1))), DAMAGED);
  const data = tag(7, 'BlockData', Buffer.concat([i32(8), Buffer.alloc(8)]));
  assert.equal(read(sponge(pal('minecraft:stone', 0), data)), DAMAGED);
  assert.equal(parse(sponge(tag(7, 'BlockData', Buffer.concat([i32(9), Buffer.alloc(9)])))).incomplete, true);
});

test('WorldEdit v2 aligns to the paste anchor while v3 and generic v2 keep Offset', () => {
  const offset = (...xyz) => tag(11, 'Offset', Buffer.concat([i32(xyz.length), ...xyz.map(i32)]));
  const metadata = (xyz, ...more) =>
    tag(10, 'Metadata', compound(...xyz.map((v, i) => tag(3, `WEOffset${'XYZ'[i]}`, i32(v))), ...more));
  const relative = [-2, 0, 1];
  const copy = tag(10, 'WorldEdit', compound(offset(...relative)));
  for (const min of [
    [101, 64, -22],
    [-49, 70, 38],
  ]) {
    assert.deepEqual(parse(sponge(offset(...min), metadata(relative, copy))).origin, relative);
    assert.deepEqual(parse(sponge(offset(...min))).origin, min);
  }
  assert.deepEqual(parse(sponge(offset(101, 64, -22), metadata([-3, 0, 1]))).origin, [-3, 0, 1]);
  for (const m of [
    metadata([-2, 0]),
    metadata([], copy),
    metadata([-3, 0, 1], copy),
    metadata([], tag(8, 'WEOffsetX', str('x'))),
  ]) {
    assert.equal(parse(sponge(offset(101, 64, -22), m)).origin, null);
  }
  const v3 = file(
    tag(3, 'Version', i32(3)),
    ...['Width', 'Height', 'Length'].map((k) => tag(2, k, i16(1))),
    offset(...relative),
    metadata([12, 13, 14]),
    tag(
      10,
      'Blocks',
      compound(
        tag(10, 'Palette', compound(tag(3, 'minecraft:stone', i32(0)))),
        tag(7, 'Data', Buffer.concat([i32(1), Buffer.from([0])])),
      ),
    ),
  );
  assert.deepEqual(parse(v3).origin, relative);
});

test('numbers and lists of the wrong kind', () => {
  // An int array where the entities belong isn't five entities with no id.
  const ones = Buffer.concat([i32(5), ...Array.from({ length: 5 }, () => i32(1))]);
  assert.deepEqual(read(structure(tag(11, 'entities', ones))).entities, []);
  // Regions so far apart that adding their size changes nothing: the build's size came out as 0 or Infinity.
  const xyz = (...p) => compound(...p.map((v, k) => tag(6, 'xyz'[k], f64(v))));
  const region = (at) =>
    compound(
      tag(10, 'Size', xyz(1, 1, 1)),
      tag(10, 'Position', xyz(...at)),
      tag(9, 'BlockStatePalette', list(10, [compound(tag(8, 'Name', str('minecraft:stone')))])),
      tag(12, 'BlockStates', Buffer.concat([i32(1), Buffer.alloc(8)])),
    );
  const lit = (...at) => file(tag(10, 'Regions', compound(...at.map((p, k) => tag(10, `r${k}`, region(p))))));
  assert.deepEqual(read(lit([0, 0, 0], [1, 0, 0])).size, [2, 1, 1]);
  assert.equal(read(lit([1e20, 0, 0])), DAMAGED);
  assert.equal(read(lit([1e308, 1e308, 0], [-1e308, 1e308, 0])), DAMAGED);
  assert.equal(read(lit([2 ** 31 - 1, 0, 0], [-(2 ** 31), 0, 0])), TOO_MANY_BLOCKS);
});

test('names are cut to a length a page can show', () => {
  const boat = compound(
    tag(8, 'id', str('minecraft:boat')),
    tag(8, 'Type', str('a'.repeat(60_000))),
    tag(9, 'Pos', list(6, [0, 0, 0].map(f64))),
  );
  const s = read(
    sponge(
      tag(10, 'Metadata', compound(tag(8, 'Name', str('n'.repeat(60_000))), tag(8, 'Author', str('a'.repeat(60_000))))),
      tag(9, 'Entities', list(10, [boat])),
    ),
  );
  assert.equal(s.name.length, 256);
  assert.equal(s.author.length, 256);
  assert.equal(s.entities[0].id, 'minecraft:oak_boat');
});

test("patterns can't name other addresses on the site, or thousands of textures", () => {
  const banner = (...patterns) => ({
    x: 0,
    y: 0,
    z: 0,
    patterns: patterns.map((pattern) => ({ pattern, color: 'red' })),
  });
  const keep = blockEntityReader();
  for (const p of [
    'minecraft:../../../api/state',
    'minecraft:a/../b',
    'minecraft:..',
    '..:a',
    '.:a',
    'a:./b',
    'a:b/..',
  ])
    assert.equal(keep(banner(p)), null, p);
  assert.equal(keep(banner('minecraft:stripe_top', 'mod:a.b/c')).layers.length, 2);
  let kinds = 2;
  for (let i = 0; i < 1000; i++) kinds += keep(banner(`mod:p${i}`))?.layers.length ?? 0;
  assert.equal(kinds, 256);
});

// A block table with nothing but stone, like a page that doesn't know most of a file's blocks.
const stone = { n: 'minecraft:stone', p: '', air: false, opaque: true, q: [] };
const table = {
  states: { 'minecraft:stone': stone, 'minecraft:air': { n: 'minecraft:air', p: '', air: true } },
  tex: [],
  frames: {},
};

test('randomly damaged files are read or refused, and never anything else', () => {
  const dir = new URL('../src/gametest/resources/litescape/', import.meta.url);
  const seeds = readdirSync(dir)
    .filter((f) => /\.(litematic|schem|nbt)$/.test(f))
    .map((f) => zlib.gunzipSync(readFileSync(new URL(f, dir))));
  seeds.push(structure(), sponge());
  let seed = 1;
  const random = (n) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % n;
  };
  const refused = new Set();
  for (let round = 0; round < 4000; round++) {
    let b = Buffer.from(seeds[round % seeds.length]);
    for (let k = 0; k <= random(6); k++) {
      const at = random(b.length);
      const how = random(5);
      if (how === 0) b[at] = random(256);
      else if (how === 1) b.writeInt32BE([-1, 0, 65_536, 2 ** 31 - 1][random(4)], Math.min(at, b.length - 4));
      else if (how === 2) b = b.subarray(0, at + 1);
      else if (how === 3) b[at] ^= 1 << random(8);
      else b = Buffer.concat([b.subarray(0, at), b.subarray(random(at + 1), at), b.subarray(at)]); // a piece twice
      if (b.length < 8) break;
    }
    const s = read(b);
    if (typeof s === 'string') {
      refused.add(s);
      continue;
    }
    const [x, y, z] = s.size;
    const { at, data } = s.blocks;
    assert.equal(at.length, Math.ceil(x / 16) * Math.ceil(y / 16) * Math.ceil(z / 16));
    assert.ok(x * y * z <= LIMIT && data.length <= 65_536 * 4096 && s.palette.length <= 32_768);
    assert.ok(data.every((i) => i < s.palette.length));
    const v = viewOf(s, table, 'x');
    assert.equal(v.palette.length, s.palette.length);
    JSON.stringify({ ...v, blocks: 0 }); // the app sends it as JSON, which a BigInt would break
  }
  assert.ok(refused.size > 1);
});

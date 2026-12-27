// Run with: node --test desktop/litematic.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { viewOf } from '../src/client/resources/web/fileview.js';
import { localLists, materialChecked } from '../src/client/resources/web/local-lists.js';
import { materialTickKeys } from '../src/client/resources/web/materials.js';
import { entityItems } from '../src/client/resources/web/names.js';
import { itemAmounts, spongeTicks } from '../src/client/resources/web/quantities.js';
import { toDense } from '../src/client/resources/web/sections.js';
import { applySwaps } from '../src/client/resources/web/swap.js';
import {
  DAMAGED,
  parse,
  readLitematic,
  readNbt,
  readSchematic,
  readSponge,
  stateKey,
  TOO_BIG,
  TOO_LARGE,
  TOO_MANY_BLOCKS,
} from './litematic.js';
import { dbl, nbt, pack, short } from './nbt-fixture.mjs';
import { openTable } from './openlook.js';
import { replaceBlocks } from './replace.js';

test('reads emoji the way Java writes them, and plain UTF-8', () => {
  const read = (bytes) => {
    const name = Buffer.from([10, 0, 0, 8, 0, 4, ...Buffer.from('Name'), 0, bytes.length]);
    return readNbt(zlib.gzipSync(Buffer.concat([name, bytes, Buffer.from([0])]))).Name;
  };
  const java = Buffer.from([0xed, 0xa0, 0xbc, 0xed, 0xbf, 0xa0]); // 🏠 as two surrogates
  assert.equal(read(Buffer.concat([Buffer.from('My é 家 '), java])), 'My é 家 🏠');
  assert.equal(read(Buffer.from('🏠')), '🏠');
});

test('stateKey sorts properties like the game, in both of its formats', () => {
  assert.equal(stateKey({ Name: 'minecraft:dirt' }), 'minecraft:dirt');
  assert.equal(
    stateKey({ id: 'minecraft:hopper', properties: { facing: 'down', enabled: 'true' } }),
    'minecraft:hopper[enabled=true,facing=down]',
  );
  assert.equal(
    stateKey({ Name: 'minecraft:lever', Properties: { powered: 'false', face: 'floor', facing: 'east' } }),
    'minecraft:lever[face=floor,facing=east,powered=false]',
  );
});

test('reads and merges regions, including packed entries that span longs and negative sizes', () => {
  // 5 palette entries need 3 bits, so entry 21 straddles the first and second long.
  const palA = [
    { Name: 'minecraft:air' },
    { Name: 'minecraft:stone' },
    { Name: 'minecraft:dirt' },
    { Name: 'minecraft:lever', Properties: { face: 'floor', facing: 'east', powered: 'false' } },
    { Name: 'minecraft:hopper', Properties: { enabled: 'true', facing: 'down' } },
  ];
  const a = Array.from({ length: 4 * 3 * 2 }, (_, i) => (i === 21 ? 4 : i % 4));
  const palB = [{ Name: 'minecraft:air' }, { Name: 'minecraft:dirt' }, { Name: 'minecraft:glass' }];
  const file = nbt({
    MinecraftDataVersion: 4440,
    Metadata: { Name: 'Pumpkin farm', Author: 'Alex' },
    Regions: {
      a: {
        Position: { x: 0, y: 0, z: 0 },
        Size: { x: 4, y: 3, z: 2 },
        BlockStatePalette: palA,
        BlockStates: pack(a, 3),
      },
      // Size x -2 from x 6: the region covers x 5 and 6.
      b: {
        Position: { x: 6, y: 1, z: 1 },
        Size: { x: -2, y: 1, z: 1 },
        BlockStatePalette: palB,
        BlockStates: pack([1, 2], 2),
      },
    },
  });
  const s = readLitematic(file);
  assert.equal(s.name, 'Pumpkin farm');
  assert.equal(s.dataVersion, 4440);
  assert.deepEqual(s.size, [7, 3, 2]);
  const at = (x, y, z) => stateKey(s.palette[toDense(s.blocks)[(y * 2 + z) * 7 + x]]);
  assert.equal(at(0, 0, 0), 'minecraft:air');
  assert.equal(at(1, 0, 0), 'minecraft:stone');
  assert.equal(at(3, 0, 0), 'minecraft:lever[face=floor,facing=east,powered=false]');
  // index 21 in region a: y 2, z 1, x 1
  assert.equal(at(1, 2, 1), 'minecraft:hopper[enabled=true,facing=down]');
  assert.equal(at(2, 2, 1), 'minecraft:dirt');
  assert.equal(at(5, 1, 1), 'minecraft:dirt');
  assert.equal(at(6, 1, 1), 'minecraft:glass');
  // dirt from both regions is one palette entry, and air is entry 0
  assert.equal(s.palette.filter((p) => p.Name === 'minecraft:dirt').length, 1);
  assert.equal(stateKey(s.palette[0]), 'minecraft:air');
});

test("where regions overlap, a later region's blocks win and its air leaves the earlier blocks alone", () => {
  // Region a fills 20×1×1 with stone, across two sections; b lies over x 15 to 18 with air, dirt, air, dirt.
  const a = { Position: { x: 0, y: 0, z: 0 }, Size: { x: 20, y: 1, z: 1 } };
  const b = { Position: { x: 15, y: 0, z: 0 }, Size: { x: 4, y: 1, z: 1 } };
  const s = readLitematic(
    nbt({
      Regions: {
        a: { ...a, BlockStatePalette: [{ Name: 'minecraft:stone' }], BlockStates: pack(Array(20).fill(0), 2) },
        b: {
          ...b,
          BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: 'minecraft:dirt' }],
          BlockStates: pack([0, 1, 0, 1], 2),
        },
      },
    }),
  );
  const names = [...toDense(s.blocks)].map((i) => stateKey(s.palette[i]).replace('minecraft:', ''));
  assert.deepEqual(names.slice(14), ['stone', 'stone', 'dirt', 'stone', 'dirt', 'stone']);
});

test('rejects files that are not schematics', () => {
  assert.throws(() => readLitematic(nbt({ Data: {} })), { message: DAMAGED });
  assert.throws(() => readLitematic(nbt({ Regions: {} })), { message: DAMAGED });
  assert.throws(() => readLitematic(zlib.gzipSync(Buffer.from('hello'))), { message: DAMAGED });
  assert.throws(() => readLitematic(Buffer.from('PNG and not gzip at all')), { message: DAMAGED });
});

/** A gzipped root compound holding one tag: its type byte, an empty name, then `payload` as given, unchecked. */
const raw = (type, ...payload) => zlib.gzipSync(Buffer.from([10, 0, 0, type, 0, 0, ...payload.flat()]));
const int = (n) => [...new Uint8Array(new Int32Array([n]).buffer)].reverse();

test('NBT that is cut short, lies about its lengths or nests without end is damaged, not allocated', () => {
  const whole = zlib.gunzipSync(nbt({ Regions: { a: { Size: { x: 1, y: 1, z: 1 } } } }));
  for (const n of [1, 3, 10, whole.length - 1])
    assert.throws(() => readNbt(zlib.gzipSync(whole.subarray(0, n))), { message: DAMAGED }, `cut to ${n} bytes`);
  assert.throws(() => readNbt(nbt({ a: 1 }).subarray(0, 20)), { message: DAMAGED }, 'gzip stream cut short');
  // Lengths far past the end of the file: a list of 2³¹-1 ints, a long array of 2³¹-1, a byte array of -1.
  assert.throws(() => readNbt(raw(9, 3, int(0x7fffffff))), { message: DAMAGED });
  assert.throws(() => readNbt(raw(12, int(0x7fffffff))), { message: DAMAGED });
  assert.throws(() => readNbt(raw(7, int(-1))), { message: DAMAGED });
  assert.throws(() => readNbt(raw(99)), { message: DAMAGED }, 'unknown tag type');
  // 600 lists inside each other, past Minecraft's 512.
  const deep = Array.from({ length: 600 }, () => [9, 9, ...int(1)]).flat();
  assert.throws(() => readNbt(raw(9, 9, int(1), deep)), { message: DAMAGED });
});

test('NBT keeps at most 2 million values, so a small file cannot take all memory', () => {
  // A list of n bytes gzips to a few kB; each byte would become a value.
  const bytes = (n) =>
    zlib.gzipSync(Buffer.concat([Buffer.from([10, 0, 0, 9, 0, 0, 1, ...int(n)]), Buffer.alloc(n + 1)]));
  assert.equal(readNbt(bytes(1_999_990))[''].length, 1_999_990);
  assert.throws(() => readNbt(bytes(2_000_001)), { message: TOO_LARGE });
  // A long array's longs share one typed array, so a 256×256×256 build's 4 million don't count.
  const longs = Buffer.concat([Buffer.from([10, 0, 0, 12, 0, 0, ...int(4_194_304)]), Buffer.alloc(4_194_304 * 8 + 1)]);
  assert.equal(readNbt(zlib.gzipSync(longs))[''].length, 4_194_304);
});

test('fields the reader skips are checked but not kept, so a storage build with millions of item tags opens', () => {
  // A list of 8 million empty compounds named TileEntities, beside the root's other fields.
  const list = (name, n) =>
    Buffer.concat([Buffer.from([10, 0, 0, 9, 0, name.length, ...Buffer.from(name), 10, ...int(n)]), Buffer.alloc(n)]);
  const file = (name, n) => zlib.gzipSync(Buffer.concat([list(name, n), Buffer.from([8, 0, 1, 0x61, 0, 1, 0x62, 0])]));
  const skip = new Set(['TileEntities']);
  assert.deepEqual({ ...readNbt(file('TileEntities', 8_000_000), skip) }, { a: 'b' });
  assert.throws(() => readNbt(file('Other', 8_000_000), skip), { message: TOO_LARGE });
  // Skipped data must still be whole, and walking it is capped too.
  assert.throws(() => readNbt(zlib.gzipSync(list('TileEntities', 5).subarray(0, -2)), skip), { message: DAMAGED });
  assert.throws(() => readNbt(file('TileEntities', 65_000_000), skip), { message: TOO_LARGE });
});

test('a region with sizes that are not whole numbers or too few packed longs is damaged', () => {
  const region = (r) => nbt({ Regions: { a: region.data(r) } });
  region.data = (r) => ({
    Position: { x: 0, y: 0, z: 0 },
    Size: { x: 2, y: 2, z: 2 },
    BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: 'minecraft:stone' }],
    BlockStates: pack([1, 1, 1, 1, 1, 1, 1, 1], 2),
    ...r,
  });
  assert.equal(toDense(readLitematic(region({})).blocks).filter(Boolean).length, 8);
  // A region, or a block property, named like a field the reader skips is still read.
  const prop = readLitematic(
    region({ BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: 'mod:thing', Properties: { Entities: '3' } }] }),
  );
  assert.equal(stateKey(prop.palette[1]), 'mod:thing[Entities=3]');
  const named = readLitematic(nbt({ Regions: { Entities: region.data({ Entities: [{ id: 'minecraft:pig' }] }) } }));
  assert.equal(toDense(named.blocks).filter(Boolean).length, 8);
  assert.throws(() => readLitematic(region({ Size: { x: 2, y: 2 } })), { message: DAMAGED });
  assert.throws(() => readLitematic(region({ Size: { x: 2, y: 2, z: 'two' } })), { message: DAMAGED });
  assert.throws(() => readLitematic(region({ Size: { x: 2, y: 2, z: 1000 } })), { message: DAMAGED });
  // A side of 0 makes the region hold nothing, but walking its other two sides would take forever.
  assert.throws(() => readLitematic(region({ Size: { x: 0, y: 2147483647, z: 2147483647 } })), { message: DAMAGED });
  // A corner stored as a long instead of an int.
  const raw = zlib.gunzipSync(region({}));
  const at = raw.indexOf(Buffer.from([3, 0, 1, 0x78, 0, 0, 0, 0])); // Position's int tag x = 0
  assert.ok(at > 0);
  const asLong = Buffer.concat([raw.subarray(0, at), Buffer.from([4, 0, 1, 0x78, 0, 0, 0, 0]), raw.subarray(at + 4)]);
  assert.throws(() => readLitematic(zlib.gzipSync(asLong)), { message: DAMAGED });
  assert.throws(() => readLitematic(region({ BlockStatePalette: [] })), { message: DAMAGED });
  assert.throws(() => readLitematic(region({ BlockStatePalette: [{ Name: 7 }] })), { message: DAMAGED });
  assert.throws(() => readLitematic(region({ BlockStates: 'none' })), { message: DAMAGED });
  // A byte array where a compound belongs would otherwise be read as one field per byte.
  const bytes = Buffer.alloc(1000);
  assert.throws(() => readLitematic(region({ BlockStatePalette: [{ Name: 'minecraft:stone', Properties: bytes }] })), {
    message: DAMAGED,
  });
  assert.throws(
    () => readLitematic(region({ BlockStatePalette: [{ Name: 'minecraft:lever', Properties: { face: 1 } }] })),
    { message: DAMAGED },
  );
  assert.throws(() => readLitematic(nbt({ Regions: bytes })), { message: DAMAGED });
  assert.throws(() => readLitematic(region({ Size: bytes })), { message: DAMAGED });
  // Metadata of the wrong type is left out, so the view's JSON never meets a BigInt.
  const odd = readLitematic(nbt({ MinecraftDataVersion: 5n, Metadata: { Name: 1n }, Regions: { a: region.data({}) } }));
  assert.deepEqual([odd.name, odd.dataVersion], ['', 0]);
  // Only the id and properties of each palette entry go on, so the test server's JSON never meets a long.
  const extra = readLitematic(
    region({ BlockStatePalette: [{ Name: 'minecraft:stone', Properties: { lit: 'false' }, Extra: 5n }] }),
  );
  assert.equal(JSON.stringify(extra.palette[1]), '{"Name":"minecraft:stone","Properties":{"lit":"false"}}');
  // "__proto__" is an ordinary field, not the object's prototype.
  assert.equal(readNbt(nbt({ ['__proto__']: { Regions: 1 } })).Regions, undefined);
  // Two small regions 2,000 blocks apart span more than the viewer can draw.
  const far = (x) => ({
    Position: { x, y: x, z: x },
    Size: { x: 1, y: 1, z: 1 },
    BlockStatePalette: [{ Name: 'minecraft:stone' }],
    BlockStates: pack([0], 2),
  });
  assert.throws(() => readLitematic(nbt({ Regions: { a: far(0), b: far(2000) } })), { message: TOO_MANY_BLOCKS });
  // Overlapping regions can't add up past the limit either.
  const big = { ...far(0), Size: { x: 1024, y: 1024, z: 1024 } };
  assert.throws(() => readLitematic(nbt({ Regions: { a: far(0), b: big } })), { message: TOO_MANY_BLOCKS });
});

test('readSchematic checks the size before reading and reads only regular files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  try {
    const big = path.join(dir, 'big.litematic');
    fs.writeFileSync(big, '');
    fs.truncateSync(big, 300 * 2 ** 20); // sparse, so the test writes nothing
    assert.throws(() => readSchematic(big), { message: TOO_LARGE });
    assert.throws(() => readSchematic(dir), { message: DAMAGED });
    if (process.platform !== 'win32') {
      // Opening a named pipe would wait for a writer forever.
      const pipe = path.join(dir, 'pipe.litematic');
      execFileSync('mkfifo', [pipe]);
      assert.throws(() => readSchematic(pipe), { message: DAMAGED });
    }
    assert.throws(() => readSchematic(path.join(dir, 'gone.litematic')), { code: 'ENOENT' });
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

/** Sponge's block data: one varint per block. */
const varints = (values) => {
  const out = [];
  for (let v of values) {
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v);
  }
  return Buffer.from(out);
};

test('reads Sponge schematics version 3, with the version-3 wrapper and Blocks compound', () => {
  // 3 wide, 2 high, 2 long: x fastest, then z, then y, like the viewer.
  const data = [0, 1, 2, 1, 1, 1, 2, 2, 2, 0, 0, 1];
  const file = nbt({
    Schematic: {
      Version: 3,
      DataVersion: 3953,
      Width: short(3),
      Height: short(2),
      Length: short(2),
      Offset: [0, 0, 0],
      Metadata: { Name: 'Lever test', Author: 'Steve' },
      Blocks: {
        Palette: {
          'minecraft:air': 0,
          'minecraft:stone': 1,
          'minecraft:lever[face=floor,facing=east,powered=false]': 2,
        },
        Data: varints(data),
        BlockEntities: [{ Id: 'minecraft:chest', Pos: [0, 0, 0] }],
      },
    },
  });
  const s = readSponge(file);
  assert.deepEqual([s.name, s.author, s.dataVersion, s.size], ['Lever test', 'Steve', 3953, [3, 2, 2]]);
  const at = (x, y, z) => stateKey(s.palette[toDense(s.blocks)[(y * 2 + z) * 3 + x]]);
  assert.equal(at(0, 0, 0), 'minecraft:air');
  assert.equal(at(1, 0, 0), 'minecraft:stone');
  assert.equal(at(2, 0, 0), 'minecraft:lever[face=floor,facing=east,powered=false]');
  assert.equal(at(2, 1, 1), 'minecraft:stone');
  assert.equal(toDense(s.blocks).filter((b) => b === 0).length, 3); // the file's air is the palette's entry 0
  // The farm test's server upgrades entries named like the game's own NBT.
  assert.equal(
    JSON.stringify(s.palette[2]),
    '{"Name":"minecraft:lever","Properties":{"face":"floor","facing":"east","powered":"false"}}',
  );
});

test('Sponge v2 and v3 count bare stone but not air with either the game table or the open look', () => {
  const states = {
    'minecraft:air': { n: 'minecraft:air', air: true },
    'minecraft:stone': { n: 'minecraft:stone', p: '', q: [] },
  };
  const size = { Width: short(2), Height: short(1), Length: short(1), DataVersion: 5023 };
  const Palette = { air: 0, stone: 1 };
  const Data = varints([1, 0]);
  for (const root of [
    { Version: 2, ...size, Palette, BlockData: Data },
    { Schematic: { Version: 3, ...size, Blocks: { Palette, Data } } },
  ]) {
    const s = parse(nbt(root));
    for (const table of [{ states }, openTable(s.palette)]) {
      const view = viewOf(s, table, 'test');
      const amount = itemAmounts({ palette: view.palette, sec: view.blocks });
      const [stone, air] = toDense(view.blocks);
      assert.deepEqual(view.unknown, []);
      assert.equal(view.palette[stone].n, 'minecraft:stone');
      assert.equal(amount(stone), 1);
      assert.equal(air, 0);
    }
  }
});

test('only bare Sponge paths share a palette index with their explicit Minecraft state', () => {
  const Palette = {
    'oak_slab[type=double]': 0,
    'minecraft:oak_slab[type=double]': 1,
    'sample:oak_slab[type=double]': 2,
    'Bad Name': 3,
  };
  const s = readSponge(
    nbt({ Version: 2, Width: short(4), Height: short(1), Length: short(1), Palette, BlockData: varints([0, 1, 2, 3]) }),
  );
  assert.deepEqual([...toDense(s.blocks)], [1, 1, 2, 3]);
  assert.deepEqual(s.palette.map(stateKey), [
    'minecraft:air',
    'minecraft:oak_slab[type=double]',
    'sample:oak_slab[type=double]',
    'Bad Name',
  ]);
});

function spongeFiles(Palette, cells, frame) {
  const size = { Width: short(cells.length), Height: short(1), Length: short(1), DataVersion: 5023 };
  const Data = varints(cells);
  return [
    { Version: 2, ...size, Palette, BlockData: Data, Entities: frame ? [frame] : [] },
    {
      Schematic: {
        Version: 3,
        ...size,
        Blocks: { Palette, Data },
        Entities: frame ? [{ Id: frame.Id, Data: frame }] : [],
      },
    },
  ].map((root) => parse(nbt(root)));
}

// Reopen storage after each action, as when the same file is opened again after an upgrade.
function progress(view, marks, web = false, groups = spongeTicks(view, web)) {
  const amount = itemAmounts({ palette: view.palette, sec: view.blocks });
  const counts = new Map();
  for (const i of toDense(view.blocks)) {
    const { n, air } = view.palette[i];
    if (!air) counts.set(n, (counts.get(n) ?? 0) + amount(i));
  }
  const mats = [...counts].map(([n, total]) => ({ n, total }));
  const emats = entityItems(view.entities).map(([id, total]) => ({ id, total }));
  const legacy = materialTickKeys({ mats, emats, cmats: [], spongeTicks: groups });
  const file = 'file:test';
  const disk = new Map([['litweb.gathered', JSON.stringify({ [file]: marks })]]);
  const open = () =>
    localLists(assert.fail, () => ({ getItem: (k) => disk.get(k), setItem: (k, v) => disk.set(k, v) }));
  return {
    counts,
    saved: () => [...open().gathered(file)],
    checked: (tick) => materialChecked(open().gathered(file), tick, legacy.get(tick), groups?.[tick]),
    mark: (tick, on) => open().setGathered(file, tick, on, legacy.get(tick), groups?.[tick]),
  };
}

test('Sponge needs both gathered marks before hiding a merged row, then remembers a fresh check', () => {
  const log = 'minecraft:oak_log';
  const Palette = {
    'minecraft:oak_log[axis=y]': 0,
    'oak_log[axis=x]': 1,
    'minecraft:dirt': 2,
    'sample:stone': 3,
    air: 4,
  };
  const states = {
    'minecraft:air': { n: 'minecraft:air', air: true },
    'minecraft:dirt': { n: 'minecraft:dirt', p: '', q: [] },
    'minecraft:oak_log[axis=y]': { n: log, p: 'axis=y', q: [] },
    'minecraft:oak_log[axis=x]': { n: log, p: 'axis=x', q: [] },
  };
  const kept = ['block|minecraft:dirt', 'entity|minecraft:oak_log', 'pin:0,0,0'];
  const full = 'block|minecraft:oak_log';
  const bare = 'block|oak_log';
  for (const s of spongeFiles(Palette, [0, 1, 1, 2, 3, 4])) {
    for (const table of [{ states }, openTable(s.palette)]) {
      const view = viewOf(s, table, 'test');
      for (const marks of [[], [full], [bare], [full, bare], [log], [log, 'oak_log']]) {
        const list = progress(view, [...kept, ...marks]);
        assert.equal(list.counts.get(log), 3);
        assert.equal(list.checked(full), marks.length === 2);
        list.mark(full, true);
        assert.ok(list.checked(full));
        list.mark(full, false);
        assert.ok(!list.checked(full));
        assert.deepEqual(list.saved(), kept);
      }
    }
    assert.ok(progress(viewOf(s, openTable(s.palette), 'test'), [full], true).checked(full));
  }
});

test('Sponge keeps Web frame checks separate and asks again for ambiguous Desktop ID-only checks', () => {
  const id = 'minecraft:stone';
  const block = `block|${id}`;
  const item = `entity|${id}`;
  const frame = { Id: 'minecraft:item_frame', Item: { id, count: 1 } };
  for (const s of spongeFiles({ stone: 0 }, [0], frame)) {
    const fallback = viewOf(s, openTable(s.palette), 'test');
    const cached = viewOf(s, { states: { [id]: { n: id, q: [] } } }, 'test');
    const web = progress(fallback, [id, item], true);
    assert.ok(web.checked(block) && web.checked(item));
    web.mark(item, false);
    assert.ok(web.checked(block) && !web.checked(item));
    assert.deepEqual(web.saved(), [id]);
    for (const view of [fallback, cached]) {
      const list = progress(view, [id]);
      assert.ok(!list.checked(block) && !list.checked(item));
      assert.deepEqual(list.saved(), [id]);
      list.mark(item, true);
      list.mark(block, true);
      const reopened = progress(cached, list.saved());
      assert.ok(reopened.checked(block) && reopened.checked(item));
      reopened.mark(block, false);
      assert.ok(!reopened.checked(block) && reopened.checked(item));
      reopened.mark(item, false);
      assert.ok(!reopened.checked(block) && !reopened.checked(item));
    }
  }
});

for (const version of [2, 3]) {
  test(`Sponge v${version} keeps a cleared frame item unchecked through a block swap and undo`, () => {
    const id = 'minecraft:stone';
    const item = `entity|${id}`;
    const block = `block|${id}`;
    const frame = { Id: 'minecraft:item_frame', Item: { id, count: 1 } };
    const s = spongeFiles({ stone: 0 }, [0], frame)[version - 2];
    const dirt = 'minecraft:dirt';
    const targets = new Map([[dirt, { states: [{ n: dirt, p: '', q: [] }], def: '', tex: [] }]]);
    for (const table of [{ states: { [id]: { n: id, q: [] } } }, openTable(s.palette)]) {
      const view = viewOf(s, table, 'test');
      // show() groups the original file before applying this window's swaps.
      const groups = spongeTicks(view, false);
      const swapped = { ...view };
      assert.deepEqual(applySwaps(swapped, [{ from: id, to: dirt }], targets), [[1]]);
      for (const marks of [[], [id]]) {
        const list = progress(view, marks);
        list.mark(block, true);
        list.mark(item, true);
        assert.ok(progress(swapped, list.saved(), false, groups).checked(item));
        list.mark(item, false);
        assert.ok(!list.checked(item));
        const reopened = progress(swapped, list.saved(), false, groups);
        assert.ok(!reopened.checked(item));
        const undo = progress(view, reopened.saved());
        assert.ok(undo.checked(block) && !undo.checked(item));
        undo.mark(block, false);
        const again = progress(swapped, undo.saved(), false, groups);
        assert.ok(!again.checked(item));
        again.mark(item, true);
        assert.ok(progress(view, again.saved()).checked(item));
        again.mark(item, false);
        assert.ok(!progress(view, again.saved()).checked(item));
      }
    }
  });

  test(`Sponge v${version} only confirms the slabs counted by the current table`, () => {
    const id = 'minecraft:oak_slab';
    const tick = `block|${id}`;
    const long = `oak_slab[type=double,x=${'a'.repeat(992)}]`;
    const palette = { 'minecraft:oak_slab[type=bottom]': 0, 'oak_slab[type=double]': 1, [long]: 2 };
    const s = spongeFiles(palette, [0, 1, 2])[version - 2];
    const cached = viewOf(s, openTable(s.palette.slice(0, 3)), 'test');
    const fallback = viewOf(s, openTable(s.palette), 'test');
    const three = progress(cached, []);
    assert.equal(three.counts.get(id), 3);
    assert.equal(three.counts.get('oak_slab'), 1);
    three.mark(tick, true);
    assert.ok(progress(cached, three.saved()).checked(tick));
    assert.ok(!three.checked('block|oak_slab'));
    const five = progress(fallback, three.saved());
    assert.equal(five.counts.get(id), 5);
    assert.ok(!five.checked(tick));
    assert.ok(progress(cached, five.saved()).checked(tick));
    // A separate mark for one unknown block cannot cover a second double slab.
    three.mark('block|oak_slab', true);
    assert.ok(!progress(fallback, three.saved()).checked(tick));
    five.mark(tick, true);
    assert.ok(progress(fallback, five.saved()).checked(tick));
    const back = progress(cached, five.saved());
    assert.ok(back.checked(tick));
    back.mark('block|oak_slab', false);
    assert.ok(!progress(fallback, back.saved()).checked(tick));
    five.mark(tick, false);
    assert.ok(!progress(cached, five.saved()).checked(tick));
    assert.ok(!progress(fallback, five.saved()).checked(tick));
    const fresh = progress(cached, five.saved());
    fresh.mark(tick, true);
    assert.ok(!progress(fallback, fresh.saved()).checked(tick));
    assert.ok(progress(fallback, [tick], true).checked(tick));
  });
}

test('old checks for bare cells cannot cover extra items even when both old rows were checked', () => {
  const states = {
    'minecraft:oak_slab[type=double]': { n: 'minecraft:oak_slab', p: 'type=double', q: [] },
    'minecraft:candle[candles=4]': { n: 'minecraft:candle', p: 'candles=4', q: [] },
    'minecraft:candle[candles=1]': { n: 'minecraft:candle', p: 'candles=1', q: [] },
  };
  const palette = { 'oak_slab[type=double]': 0, 'candle[candles=4]': 1, 'minecraft:candle[candles=1]': 2 };
  for (const s of spongeFiles(palette, [0, 1, 2])) {
    const view = viewOf(s, { states }, 'test');
    for (const prefix of ['', 'block|']) {
      const list = progress(
        view,
        ['oak_slab', 'candle', 'minecraft:candle'].map((n) => prefix + n),
      );
      for (const [id, amount] of [
        ['minecraft:oak_slab', 2],
        ['minecraft:candle', 5],
      ]) {
        const key = `block|${id}`;
        assert.equal(list.counts.get(id), amount);
        assert.ok(!list.checked(key));
        list.mark(key, true);
        assert.ok(list.checked(key));
        list.mark(key, false);
        assert.ok(!list.checked(key));
      }
      assert.deepEqual(list.saved(), []);
    }
  }
});

test('a bare state at the length limit keeps its own check independently of the short form', () => {
  const palette = { stone: 0, [`stone[x=${'a'.repeat(1006)}]`]: 1 };
  for (const s of spongeFiles(palette, [0, 1])) {
    const list = progress(viewOf(s, { states: {} }, 'test'), ['block|stone']);
    assert.ok(!list.checked('block|minecraft:stone'));
    list.mark('block|minecraft:stone', true);
    assert.ok(list.checked('block|minecraft:stone'));
    list.mark('block|minecraft:stone', false);
    assert.deepEqual(list.saved(), ['block|stone']);
  }
});

test('Sponge tracks both spellings of the same state only when both are placed', () => {
  const Palette = { stone: 0, 'minecraft:stone': 1 };
  const checked = (cells, mark) => {
    const [s] = spongeFiles(Palette, cells);
    return progress(viewOf(s, openTable(s.palette), 'test'), [mark]).checked('block|minecraft:stone');
  };
  assert.ok(!checked([0, 1], 'block|minecraft:stone'));
  assert.ok(!checked([1, 1], 'block|stone'));
  for (const mark of ['block|stone', 'block|minecraft:stone']) assert.ok(checked([0, 0], mark));
});

test('all three schematic formats preserve placement quantities', () => {
  const palette = [
    { Name: 'minecraft:air' },
    { Name: 'minecraft:candle', Properties: { candles: '4' } },
    { Name: 'minecraft:oak_slab', Properties: { type: 'double' } },
  ];
  const region = {
    Position: { x: 0, y: 0, z: 0 },
    Size: { x: 2, y: 1, z: 1 },
    BlockStatePalette: palette,
    BlockStates: pack([1, 2], 2),
  };
  const Blocks = {
    Palette: Object.fromEntries(palette.map((entry, index) => [stateKey(entry), index])),
    Data: varints([1, 2]),
  };
  const sponge = { Version: 3, Width: short(2), Height: short(1), Length: short(1), Blocks };
  const blocks = [
    { state: 1, pos: [0, 0, 0] },
    { state: 2, pos: [1, 0, 0] },
  ];
  for (const root of [{ Regions: { room: region } }, { Schematic: sponge }, { size: [2, 1, 1], palette, blocks }]) {
    const view = viewOf(parse(nbt(root)), { states: {}, tex: [] }, 'test');
    const amount = itemAmounts({ palette: view.palette, sec: view.blocks });
    assert.deepEqual(
      Array.from(toDense(view.blocks), (index) => amount(index)),
      [4, 2],
    );
  }
});

test('reads the entities to count from all three formats, as ids only', () => {
  const frame = {
    id: 'minecraft:item_frame',
    Item: { id: 'minecraft:diamond', count: 1 },
    CustomName: 'Alex',
    UUID: [1, 2, 3, 4],
  };
  // Before 1.21.5 an armor stand kept its gear in two lists of four and two; 1.20.5 renamed Count to count.
  const oldStand = {
    id: 'minecraft:armor_stand',
    Health: 20,
    ArmorItems: [{}, {}, {}, { id: 'iron_helmet', Count: 1 }],
    HandItems: [{ id: 'minecraft:torch', Count: 3 }, {}],
  };
  const stand = {
    id: 'minecraft:armor_stand',
    Health: 20,
    equipment: { head: { id: 'minecraft:iron_helmet', count: 1 } },
  };
  const junk = Object.fromEntries(
    Array.from({ length: 1000 }, (_, i) => [`x${i}`, { id: 'minecraft:stone', count: 1 }]),
  );
  const skipped = [
    { id: 'minecraft:pig', Health: 10, CustomName: 'Alex' },
    { id: 'minecraft:item', Item: { id: 'minecraft:stone', count: 1 } },
    { id: 7 },
  ];
  const want = [
    { id: 'minecraft:item_frame', items: [['minecraft:diamond', 1]] },
    {
      id: 'minecraft:armor_stand',
      items: [
        ['minecraft:iron_helmet', 1],
        ['minecraft:torch', 3],
      ],
    },
    { id: 'minecraft:armor_stand', items: [['minecraft:iron_helmet', 1]] },
    { id: 'minecraft:bamboo_chest_raft' },
    { id: 'minecraft:spruce_boat' },
    { id: 'minecraft:oak_boat' },
    {
      id: 'minecraft:armor_stand',
      items: [
        ['minecraft:stick', 1],
        ['minecraft:stick', 1],
      ],
    },
  ];
  const list = [
    frame,
    oldStand,
    stand,
    ...skipped,
    { id: 'minecraft:chest_boat', Type: 'bamboo' },
    { id: 'minecraft:boat', Type: 'spruce' },
    { id: 'minecraft:boat' },
    // Only the real slots count, so a crafted entity can't keep thousands of items past readNbt's cap.
    {
      id: 'minecraft:armor_stand',
      Health: 20,
      equipment: junk,
      HandItems: Array(5).fill({ id: 'minecraft:stick', count: 1 }),
    },
  ];
  const region = {
    Position: { x: 0, y: 0, z: 0 },
    Size: { x: 1, y: 1, z: 1 },
    BlockStatePalette: [{ Name: 'minecraft:air' }],
  };
  const litematic = readLitematic(nbt({ Regions: { a: { ...region, BlockStates: pack([0], 2), Entities: list } } }));
  const counted = (list) => list.map(({ id, items }) => ({ id, ...(items && { items }) }));
  assert.deepEqual(counted(litematic.entities), want);
  const blocks = { Palette: { 'minecraft:air': 0 }, Data: varints([0]) };
  const v3 = { Version: 3, Width: short(1), Height: short(1), Length: short(1), Blocks: blocks };
  const sponge = readSponge(
    nbt({ Schematic: { ...v3, Entities: list.map((e) => ({ Id: e.id, Pos: [0, 0, 0], Data: e })) } }),
  );
  assert.deepEqual(counted(sponge.entities), want);
  assert.deepEqual(
    counted(parse(structure({ entities: list.map((nbt) => ({ pos: [0, 0, 0], nbt })) })).entities),
    want,
  );
});

test("an entity's kind names the block table's look for it, with the flags that change it", () => {
  const region = {
    Position: { x: 0, y: 0, z: 0 },
    Size: { x: 1, y: 1, z: 1 },
    BlockStatePalette: [{ Name: 'minecraft:air' }],
    BlockStates: pack([0], 2),
    Entities: [
      { id: 'minecraft:armor_stand', Health: 20, Small: 1, ShowArms: 1, NoBasePlate: 0, CustomName: '"Kestrel"' },
      { id: 'minecraft:end_crystal', ShowBottom: 0 },
      { id: 'minecraft:end_crystal' },
      { id: 'minecraft:chest_boat', Type: 'spruce' },
      { id: 'minecraft:hopper_minecart' },
      { id: 'minecraft:item_frame' },
    ],
  };
  assert.deepEqual(
    readLitematic(nbt({ Regions: { a: region } })).entities.map((e) => e.kind),
    [
      'minecraft:armor_stand small arms',
      'minecraft:end_crystal nobase',
      'minecraft:end_crystal',
      'minecraft:spruce_chest_boat',
      'minecraft:hopper_minecart',
      undefined,
    ],
  );
});

test('entities keep where they stand, from the block data corner, and which way they face', () => {
  const frame = { id: 'minecraft:item_frame', Pos: dbl(0.5, 0.5, 0.25), Facing: 3, ItemRotation: 3 };
  const painting = {
    id: 'minecraft:painting',
    Pos: dbl(0.5, 0.5, 0.5),
    facing: 1,
    variant: 'minecraft:kebab',
    Rotation: [90, 0],
  };
  const stand = { id: 'minecraft:armor_stand', Health: 20, Pos: dbl(0.5, 0, 0.5), Rotation: [90, 0] };
  const region = (x, Entities) => ({
    Position: { x, y: 0, z: 0 },
    Size: { x: 1, y: 1, z: 1 },
    BlockStatePalette: [{ Name: 'minecraft:air' }],
    BlockStates: pack([0], 2),
    Entities,
  });
  // Region b starts 3 blocks east of a, which starts at x -2: the merged blocks start at -2.
  const s = readLitematic(nbt({ Regions: { a: region(-2, []), b: region(1, [frame, painting, stand]) } }));
  assert.deepEqual(s.entities, [
    { id: 'minecraft:item_frame', pos: [3.5, 0.5, 0.25], face: 3, rot: 3 },
    {
      id: 'minecraft:painting',
      pos: [3.5, 0.5, 0.5],
      face: 4,
      variant: 'minecraft:kebab',
      kind: 'minecraft:painting minecraft:kebab',
    },
    { id: 'minecraft:armor_stand', pos: [3.5, 0, 0.5], yaw: 90, kind: 'minecraft:armor_stand' },
  ]);
  const blocks = { Palette: { 'minecraft:air': 0 }, Data: varints([0]) };
  const v3 = { Version: 3, Width: short(1), Height: short(1), Length: short(1), Blocks: blocks };
  const sponge = readSponge(
    nbt({ Schematic: { ...v3, Entities: [{ Id: frame.id, Pos: dbl(0.5, 0.5, 0.25), Data: frame }] } }),
  );
  assert.deepEqual(sponge.entities[0].pos, [0.5, 0.5, 0.25]);
  // Version 2 keeps entities at their world position; its Offset is where the block data's corner was.
  const v2 = {
    Version: 2,
    Width: short(1),
    Height: short(1),
    Length: short(1),
    Palette: blocks.Palette,
    BlockData: blocks.Data,
  };
  const old = readSponge(
    nbt({ ...v2, Offset: [100, 64, -20], Entities: [{ Id: frame.id, Pos: dbl(100.5, 64.5, -19.75), Facing: 3 }] }),
  );
  assert.deepEqual(old.entities[0].pos, [0.5, 0.5, 0.25]);
  const nbtFile = parse(structure({ entities: [{ pos: dbl(2.5, 1, 0.5), nbt: stand }] }));
  assert.deepEqual(nbtFile.entities, [
    { id: 'minecraft:armor_stand', pos: [2.5, 1, 0.5], yaw: 90, kind: 'minecraft:armor_stand' },
  ]);
});

test('block entities keep their place in all three formats, and a chest keeps none of its items', () => {
  const sign = (text) => ({ front_text: { messages: [text, '', '', ''] } });
  const at = (s) => s.blockEntities.map((e) => [e.pos, e.sign[0][2][0][0]]);
  const region = (x, size, TileEntities) => ({
    Position: { x, y: 0, z: 0 },
    Size: { x: size, y: 1, z: 1 },
    BlockStatePalette: [{ Name: 'minecraft:air' }],
    BlockStates: pack([0, 0], 2),
    TileEntities,
  });
  // Region b's negative size puts its corner at x 1, 2 east of a's at -1; its block entities count from that corner.
  const lit = readLitematic(
    nbt({
      Regions: {
        a: region(-1, 1, [{ x: 0, y: 0, z: 0, ...sign('a') }]),
        b: region(2, -2, [{ x: 1, y: 0, z: 0, ...sign('b') }]),
      },
    }),
  );
  assert.deepEqual(at(lit), [
    [[0, 0, 0], 'a'],
    [[3, 0, 0], 'b'],
  ]);
  const blocks = { Palette: { 'minecraft:air': 0 }, Data: varints([0]) };
  const size = { Width: short(1), Height: short(1), Length: short(1) };
  const chest = { Id: 'minecraft:chest', Pos: [0, 0, 0], Items: [{ id: 'minecraft:stone', Count: 1 }] };
  const v3 = readSponge(
    nbt({
      Schematic: {
        Version: 3,
        ...size,
        Blocks: { ...blocks, BlockEntities: [chest, { Pos: [0, 0, 0], Data: sign('v3') }] },
      },
    }),
  );
  assert.deepEqual(at(v3), [[[0, 0, 0], 'v3']]);
  // A list of something else where block entities go draws none of them, rather than failing to open.
  assert.deepEqual(
    readSponge(nbt({ Schematic: { Version: 3, ...size, Blocks: { ...blocks, BlockEntities: [1, 2] } } })).blockEntities,
    [],
  );
  const v2 = readSponge(
    nbt({
      Version: 2,
      ...size,
      Offset: [100, 64, -20],
      Palette: blocks.Palette,
      BlockData: blocks.Data,
      BlockEntities: [{ Pos: [0, 0, 0], ...sign('v2') }],
    }),
  );
  assert.deepEqual(at(v2), [[[0, 0, 0], 'v2']]); // Pos counts from the block data's corner, whatever the Offset
  const blocksList = [{ pos: [2, 0, 0], state: 1, nbt: { id: 'minecraft:oak_sign', ...sign('nbt') } }];
  assert.deepEqual(at(parse(structure({ blocks: blocksList }))), [[[2, 0, 0], 'nbt']]);
  assert.deepEqual(parse(structure({})).blockEntities, []); // the chest
});

test('reads Sponge schematics version 2, with palette indexes past 127 taking two varint bytes', () => {
  const Palette = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`minecraft:block_${i}`, i]));
  // Width 40,000 is stored as a negative short; Sponge reads it unsigned.
  const data = Array.from({ length: 40_000 }, (_, i) => i % 200);
  const s = readSponge(
    nbt({
      Version: 2,
      DataVersion: 2586,
      Width: short(-25_536),
      Height: short(1),
      Length: short(1),
      Palette,
      BlockData: varints(data),
    }),
  );
  assert.deepEqual(s.size, [40_000, 1, 1]);
  assert.equal(stateKey(s.palette[toDense(s.blocks)[199]]), 'minecraft:block_199');
  assert.equal(stateKey(s.palette[toDense(s.blocks)[328]]), 'minecraft:block_128');
  assert.equal(s.name, '');
});

test('a Sponge schematic with a bad version, size, palette or block data is damaged, not guessed at', () => {
  const v2 = (over) =>
    nbt({
      Version: 2,
      DataVersion: 2586,
      Width: short(2),
      Height: short(1),
      Length: short(1),
      Palette: { 'minecraft:air': 0, 'minecraft:stone': 1 },
      BlockData: varints([1, 0]),
      ...over,
    });
  assert.equal(toDense(readSponge(v2({})).blocks)[0], 1);
  for (const [why, over] of [
    ['version 1', { Version: 1 }],
    ['no version', { Version: 'two' }],
    ['a side of 0', { Width: short(0) }],
    ['data cut short', { BlockData: varints([1]) }],
    ['an index the palette lacks', { BlockData: varints([1, 2]) }],
    ['a varint past 3 bytes', { BlockData: Buffer.from([0x81, 0x80, 0x80, 0x80, 0x10, 0]) }],
    ['data as a string', { BlockData: 'nope' }],
    ['an index past the palette', { Palette: { 'minecraft:air': 0, 'minecraft:stone': 7 } }],
    ['a negative index', { Palette: { 'minecraft:air': 0, 'minecraft:stone': -1 } }],
    ['a long index', { Palette: { 'minecraft:air': 0, 'minecraft:stone': 1n } }],
    ['a property without a value', { Palette: { 'minecraft:air': 0, 'minecraft:lever[powered]': 1 } }],
    ['an unclosed bracket', { Palette: { 'minecraft:air': 0, 'minecraft:lever[powered=true': 1 } }],
  ])
    assert.throws(() => readSponge(v2(over)), { message: DAMAGED }, why);
  assert.throws(() => readSponge(v2({ Width: short(2048), Height: short(1024), Length: short(1024) })), {
    message: TOO_MANY_BLOCKS,
  });
});

test('readSchematic tells a Sponge file from a Litematica one by what is inside, not its name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  try {
    const file = path.join(dir, 'tower.schem');
    fs.writeFileSync(
      file,
      nbt({
        Schematic: {
          Version: 3,
          DataVersion: 3953,
          Width: short(1),
          Height: short(2),
          Length: short(1),
          Blocks: { Palette: { 'minecraft:stone': 0 }, Data: varints([0, 0]) },
        },
      }),
    );
    assert.deepEqual(readSchematic(file).size, [1, 2, 1]);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

/** A vanilla structure: blocks listed first, as the game's hash order often writes them. */
const structure = (over) => {
  const root = {
    blocks: [
      { pos: [0, 0, 0], state: 1 },
      { pos: [2, 0, 0], state: 2, nbt: { id: 'minecraft:chest', Items: [] } },
      { pos: [1, 1, 0], state: 1 },
    ],
    entities: [{ pos: [0, 1, 0], nbt: { id: 'minecraft:pig' } }],
    size: [3, 2, 1],
    palette: [
      { Name: 'minecraft:air' },
      { Name: 'minecraft:stone' },
      { Name: 'minecraft:chest', Properties: { facing: 'north', type: 'single', waterlogged: 'false' } },
    ],
    DataVersion: 3953,
    ...over,
  };
  for (const k in root) if (root[k] === undefined) delete root[k]; // a field the test leaves out
  return nbt(root);
};

test('reads vanilla structure files; positions the list leaves out are structure void and stay empty', () => {
  const s = parse(structure({}));
  assert.deepEqual([s.size, s.dataVersion, s.palettes, s.name], [[3, 2, 1], 3953, 1, '']);
  const at = (x, y, z) => stateKey(s.palette[toDense(s.blocks)[(y * 1 + z) * 3 + x]]);
  assert.equal(at(0, 0, 0), 'minecraft:stone');
  assert.equal(at(1, 0, 0), 'minecraft:air'); // not listed: structure void
  assert.equal(at(2, 0, 0), 'minecraft:chest[facing=north,type=single,waterlogged=false]');
  assert.equal(at(1, 1, 0), 'minecraft:stone');
});

test('a structure with several palettes draws the first and says how many there are', () => {
  const variants = [
    [{ Name: 'minecraft:air' }, { Name: 'minecraft:oak_planks' }, { Name: 'minecraft:chest' }],
    [{ Name: 'minecraft:air' }, { Name: 'minecraft:spruce_planks' }, { Name: 'minecraft:chest' }],
  ];
  const s = parse(structure({ palette: undefined, palettes: variants }));
  assert.equal(s.palettes, 2);
  assert.equal(stateKey(s.palette[toDense(s.blocks)[0]]), 'minecraft:oak_planks');
});

test('a structure with Create-sized block lists reads without keeping an object per block', () => {
  // 400,000 blocks would be over 2 million values kept as objects; streamed, each counts alone.
  const [sx, sy, sz] = [100, 40, 100];
  const blocks = [];
  for (let y = 0; y < sy; y++)
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) blocks.push({ pos: [x, y, z], state: (x + y + z) % 2 });
  const s = parse(
    nbt({ size: [sx, sy, sz], palette: [{ Name: 'minecraft:air' }, { Name: 'minecraft:stone' }], blocks }),
  );
  assert.equal(toDense(s.blocks).filter(Boolean).length, 200_000);
});

test('a structure with a bad size, palette, position or index is damaged, not guessed at', () => {
  assert.equal(toDense(parse(structure({})).blocks).length, 6);
  const bad = (blocks) => ({ blocks });
  for (const [why, over] of [
    ['a size of two', { size: [3, 2] }],
    ['a side of 0', { size: [3, 0, 1] }],
    ['a long size', { size: [3n, 2n, 1n] }],
    ['no palette', { palette: undefined }],
    ['an empty palettes list', { palette: undefined, palettes: [] }],
    ['a palette entry without a name', { palette: [{ Properties: {} }] }],
    ['a position outside the size', bad([{ pos: [3, 0, 0], state: 0 }])],
    ['a negative position', bad([{ pos: [-1, 0, 0], state: 0 }])],
    ['a position of two', bad([{ pos: [0, 0], state: 0 }])],
    ['an index past the palette', bad([{ pos: [0, 0, 0], state: 3 }])],
    ['a long index', bad([{ pos: [0, 0, 0], state: 1n }])],
    ['blocks that are numbers', bad([1, 2, 3])],
  ])
    assert.throws(() => parse(structure(over)), { message: DAMAGED }, why);
  assert.throws(() => parse(structure({ size: [2048, 1024, 1024] })), { message: TOO_MANY_BLOCKS });
  // A list longer than the file could hold is refused before anything is set aside for it.
  const many = Buffer.concat([
    Buffer.from([10, 0, 0, 9, 0, 6, ...Buffer.from('blocks'), 10]),
    Buffer.from(new Uint8Array(new Int32Array([2 ** 25 + 1]).buffer).reverse()),
    Buffer.alloc(2 ** 25 + 2),
  ]);
  assert.throws(() => parse(zlib.gzipSync(many)), { message: DAMAGED });
  // A thin box of nothing would still need an entry for each of its 16³ sections.
  assert.throws(() => parse(structure({ size: [1, 1, 2 ** 30] })), { message: TOO_BIG });
  // A flat build of 4,096×4,096 opened before, with a block in each of its 65,536 sections, and still does.
  const flat = Array.from({ length: 65_536 }, (_, i) => ({ pos: [(i & 255) * 16, 0, (i >> 8) * 16], state: 1 }));
  assert.equal(parse(structure({ size: [4096, 1, 4096], blocks: flat })).blocks.used, 65_536);
  // A list of a million empty compounds is too short to hold a million blocks, so nothing is set aside for them.
  const empty = Buffer.concat([
    Buffer.from([10, 0, 0, 9, 0, 6, ...Buffer.from('blocks'), 10]),
    Buffer.from(new Uint8Array(new Int32Array([1_000_000]).buffer).reverse()),
    Buffer.alloc(1_000_000 + 1),
  ]);
  assert.throws(() => parse(zlib.gzipSync(empty)), { message: DAMAGED });
});

test('readSchematic reads a structure file too', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  try {
    const file = path.join(dir, 'hut.nbt');
    fs.writeFileSync(file, structure({}));
    assert.deepEqual(readSchematic(file).size, [3, 2, 1]);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('a copy with replaced blocks numbers the palette as the viewer does, regions in Object.values order', () => {
  const region = (palette) => ({
    Position: { x: 0, y: 0, z: 0 },
    Size: { x: 2, y: 1, z: 1 },
    BlockStatePalette: palette,
    BlockStates: pack([0, 1], 2),
  });
  const file = nbt({
    // A Map keeps "b" before "1" in the file, where Object.values puts "1" first.
    Regions: new Map([
      [
        'b',
        region([
          { Name: 'minecraft:dirt' },
          { Name: 'minecraft:lever', Properties: { face: 'floor', powered: 'false' } },
        ]),
      ],
      ['1', region([{ Name: 'minecraft:air' }, { Name: 'minecraft:glass' }, { Name: 'minecraft:dirt' }])],
      // a field like any other in readNbt, and an entry whose properties are spelled the newer way
      [
        '__proto__',
        region([
          { Name: 'minecraft:stone' },
          { Name: 'minecraft:lever', properties: { face: 'wall', powered: 'false' } },
        ]),
      ],
    ]),
  });
  let seen;
  assert.equal(
    replaceBlocks(file, (palette) => {
      seen = palette.map(stateKey);
      return null;
    }),
    null,
  );
  assert.deepEqual(seen, parse(file).palette.map(stateKey));
  assert.deepEqual(seen, [
    'minecraft:air',
    'minecraft:glass',
    'minecraft:dirt',
    'minecraft:lever[face=floor,powered=false]',
    'minecraft:stone',
    'minecraft:lever[face=wall,powered=false]',
  ]);
});

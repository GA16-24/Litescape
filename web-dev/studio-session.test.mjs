import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf, replacements, viewOf } from '../desktop/farm.js';
import { gunzip, parse, readLitematic, stateKey } from '../desktop/litematic.js';
import { nbt, overlap, pack } from '../desktop/nbt-fixture.mjs';
import { openTable } from '../desktop/openlook.js';
import { replaceBlocks } from '../desktop/replace.js';
import { readLitematic as decode } from '../src/client/resources/web/schematic.js';
import { blockXYZ, counts, fromDense } from '../src/client/resources/web/sections.js';
import { allStates } from '../src/client/resources/web/shapes/index.js';
import { studioSession } from '../src/client/resources/web/studio-session.js';

const red = 'minecraft:red_concrete';
const blue = 'minecraft:blue_concrete';
const white = 'minecraft:white_concrete';
const colors = [red, blue, white];
const table = openTable(colors.map((Name) => ({ Name })));

function gate() {
  const layer = (y, cells) => ({
    Position: { x: 12, y, z: 0 },
    Size: { x: -13, y: 1, z: 7 },
    BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: red }, { Name: blue }],
    BlockStates: pack(cells, 2),
  });
  return nbt({
    Regions: {
      base: layer(0, [2, ...Array(90).fill(0)]),
      lower: layer(7, Array(91).fill(1)),
      upper: layer(8, [...Array(86).fill(1), ...Array(5).fill(0)]),
    },
  });
}

function open(bytes) {
  const s = readLitematic(bytes);
  return { ...viewOf(s, table, 'gate', 42), sec: s.blocks };
}

const blocks = new Map(colors.map((n) => [n, blockOf(table, n)]));
const whole = (s, from, to, targets) => s.apply(s.plan(from, to, targets, { kind: 'all' }));
const at = (data, y) => data.palette[blockXYZ(data.sec, 0, y, 0)].n;

test('hidden roof edits round-trip through Desktop across regions without changing the source', () => {
  const bytes = gate();
  const raw = open(bytes);
  assert.deepEqual(raw.size, [13, 9, 7]);
  const session = studioSession(raw);
  assert.ok(whole(session, red, blue, blocks));
  assert.equal(session.total, 177);
  assert.equal(session.stored, 177);
  assert.deepEqual(session.changes, [{ from: red, to: blue, count: 177, stored: 177 }]);
  assert.deepEqual(session.states, [[1, blue, '']]);
  const written = replaceBlocks(bytes, (palette) => replacements({ palette }, table, session.states));
  const copy = open(written);
  assert.equal(at(copy, 7), blue);
  assert.equal(at(copy, 8), blue);
  assert.equal(counts(copy.sec, copy.palette.length)[1], 178);
  assert.equal(studioSession(copy).total, 0);
  assert.equal(at(studioSession(open(bytes)).view(), 7), red);
  assert.equal(at(raw, 7), red);
});

test('comparison retains draft changes and protects both palettes from viewer annotations', () => {
  const raw = { ...open(gate()), revision: 'source' };
  const s = studioSession(raw);
  assert.ok(whole(s, red, white, blocks));
  const draft = s.view();
  assert.equal(draft.sec, raw.sec);
  assert.equal(draft.revision, raw.revision);
  assert.equal(draft.tex[draft.palette[1].q[0][0]].id, 'minecraft:block/white_concrete');
  draft.palette[1].mid = 5;
  draft.palette[2].mid = 7;
  draft.tex.push({ id: 'signs' });
  assert.ok(s.compare());
  const original = s.view();
  assert.equal(original.sec, raw.sec);
  assert.equal(at(original, 7), red);
  assert.equal(original.swapped, 0);
  original.palette[1].mid = 8;
  assert.equal(s.comparing, true);
  assert.equal(s.canUndo, false);
  assert.equal(s.undo(), false);
  assert.equal(whole(s, red, blue, blocks), false);
  assert.deepEqual(s.states, []);
  assert.equal(s.total, 177);
  assert.ok(s.compare());
  assert.equal(at(s.view(), 7), white);
  assert.equal(s.view().swapped, 177);
  assert.equal(s.view().tex.length, raw.tex.length + 1);
  assert.equal(s.view().palette[1].mid, undefined);
  assert.equal(raw.palette[1].mid, undefined);
  assert.equal(raw.palette[2].mid, undefined);
});

test('merges and cascades count each position once and undo invalidates earlier save revisions', () => {
  const s = studioSession(open(gate()));
  assert.ok(whole(s, red, blue, blocks));
  const saved = s.revision;
  assert.ok(whole(s, blue, white, blocks));
  assert.equal(s.total, 178);
  assert.deepEqual(s.changes, [
    { from: red, to: white, count: 177, stored: 177 },
    { from: blue, to: white, count: 1, stored: 1 },
  ]);
  assert.deepEqual(s.states, [
    [1, white, ''],
    [2, white, ''],
  ]);
  assert.ok(whole(s, white, red, blocks));
  assert.equal(s.total, 1);
  assert.deepEqual(s.states, [[2, red, '']]);
  assert.ok(s.undo());
  assert.ok(s.undo());
  assert.notEqual(s.revision, saved);
  assert.equal(at(s.view(), 7), blue);
  assert.equal(s.total, 177);
  assert.ok(s.undo());
  assert.equal(s.canUndo, false);
  assert.equal(s.total, 0);
  assert.deepEqual(s.states, []);
  assert.equal(s.compare(), false);
  assert.ok(s.redo());
  assert.equal(s.total, 177);
  assert.ok(s.canRedo);
  assert.equal(whole(s, blue, blue, blocks), false);
  assert.ok(s.canRedo);
  assert.ok(whole(s, blue, red, blocks));
  assert.equal(s.canRedo, false);
});

test('no-op, missing target and full reversal leave nothing to export', () => {
  const s = studioSession(open(gate()));
  assert.equal(whole(s, red, red, blocks), false);
  assert.equal(whole(s, white, red, blocks), false);
  assert.equal(whole(s, red, blue, new Map()), false);
  assert.equal(s.canUndo, false);
  assert.ok(whole(s, red, white, blocks));
  assert.ok(whole(s, white, red, blocks));
  assert.equal(s.total, 0);
  assert.deepEqual(s.changes, []);
  assert.deepEqual(s.states, []);
  assert.ok(s.undo());
  assert.equal(s.total, 177);
  assert.ok(s.redo());
  assert.equal(s.total, 0);
});

test('a round trip to the same material still counts lost properties, but skips unused states', () => {
  const log = 'minecraft:oak_log';
  const logs = openTable(allStates(['oak_log']));
  const reply = blockOf(logs, log);
  const sec = fromDense([3, 1, 1], [1, 1, 2]);
  const s = studioSession({
    sec,
    tex: reply.tex,
    palette: [{ air: true }, ...['x', 'z', 'y'].map((axis) => logs.states[`${log}[axis=${axis}]`])],
  });
  assert.ok(whole(s, log, white, blocks));
  assert.deepEqual(s.changes, [{ from: log, to: white, count: 3, stored: 3 }]);
  assert.equal(s.states.length, 2);
  assert.ok(whole(s, white, log, new Map([[log, reply]])));
  assert.equal(s.total, 3);
  assert.deepEqual(s.changes, [
    { from: log, to: log, before: 'axis=x', after: 'axis=y', count: 2, stored: 2 },
    { from: log, to: log, before: 'axis=z', after: 'axis=y', count: 1, stored: 1 },
  ]);
  assert.deepEqual(s.states, [
    [1, log, 'axis=y'],
    [2, log, 'axis=y'],
  ]);
  assert.ok(s.undo());
  assert.ok(s.undo());
  assert.equal(s.view().palette[1].p, 'axis=x');
  assert.equal(s.view().palette[2].p, 'axis=z');
});

test('a replacement that could drop container data does not enter history', () => {
  const chest = 'minecraft:chest';
  const reply = blockOf(openTable(allStates(['chest'])), chest);
  const s = studioSession({
    sec: fromDense([1, 1, 1], [1]),
    tex: reply.tex,
    palette: [{ air: true }, reply.states[0]],
  });
  assert.throws(() => whole(s, chest, white, blocks), /could lose block data/);
  assert.equal(s.canUndo, false);
  assert.deepEqual(s.states, []);
});

const oak = 'minecraft:oak_log';
const spruce = 'minecraft:spruce_log';
const logs = openTable(allStates(['oak_log', 'spruce_log', 'stone']));
const targets = new Map([oak, spruce].map((n) => [n, blockOf(logs, n)]));

for (const [title, options, positions, stored] of [
  ['same state under stone', { axis: 'x' }, 1, 2],
  ['different axis under stone', {}, 1, 2],
  ['another oak on top', { cap: oak }, 2, 3],
  ['air on top', { cap: 'minecraft:air' }, 2, 2],
  ['disjoint regions', { x: 2 }, 2, 2],
]) {
  test(`Studio edits every stored log and counts each merged position once: ${title}`, () => {
    const bytes = overlap(options);
    const src = parse(bytes);
    assert.equal(src.regions, undefined);
    const raw = { ...viewOf(src, logs, 'logs', 42), sec: src.blocks };
    const s = studioSession(raw);
    assert.ok(whole(s, oak, spruce, targets));
    const axis = options.axis || 'z';
    const expected = [[1, spruce, 'axis=x']];
    if (axis !== 'x') expected.push([2, spruce, 'axis=z']);
    assert.deepEqual(s.states, expected);
    assert.equal(s.total, positions);
    assert.equal(s.stored, stored);
    assert.equal(s.view().swapped, positions);
    assert.deepEqual(s.changes, [{ from: oak, to: spruce, count: positions, stored }]);
    const out = replaceBlocks(bytes, (palette) => replacements({ palette }, logs, s.states));
    const { base, cap } = decode(gunzip(out), undefined, true).regions;
    assert.deepEqual(base.BlockStatePalette.map(stateKey), [`${spruce}[axis=x]`, `${spruce}[axis=${axis}]`]);
    assert.equal(
      stateKey(cap.BlockStatePalette[0]),
      options.cap === oak ? `${spruce}[axis=x]` : options.cap || 'minecraft:stone',
    );
    assert.ok(s.undo());
    assert.deepEqual([s.total, s.stored, s.states], [0, 0, []]);
    assert.deepEqual(s.view().palette, raw.palette);
    assert.ok(s.redo());
    assert.deepEqual(s.states, expected);
    assert.deepEqual([s.total, s.stored], [positions, stored]);
    assert.ok(whole(s, spruce, oak, targets));
    assert.deepEqual([s.total, s.stored, s.states], [0, 0, []]);
  });
}

test('only stored occurrences are eligible, even when an unused log shares the source name', () => {
  const { base, cap } = decode(gunzip(overlap()), undefined, true).regions;
  base.BlockStatePalette.push({ Name: oak, Properties: { axis: 'y' } });
  for (const Regions of [{ base }, { base, cap }]) {
    const src = parse(nbt({ Regions }));
    if (!Regions.cap) assert.equal(src.storedCounts, undefined);
    const s = studioSession({ ...viewOf(src, logs, 'logs', 42), sec: src.blocks });
    assert.ok(whole(s, oak, spruce, targets));
    assert.equal(s.stored, 2);
    assert.deepEqual(s.states, [
      [1, spruce, 'axis=x'],
      [2, spruce, 'axis=z'],
    ]);
  }
});

test('a round trip can leave a property edit only in a covered region', () => {
  const { regions } = decode(gunzip(overlap()), undefined, true);
  regions.base.BlockStatePalette[0].Properties.axis = 'y';
  const src = parse(nbt({ Regions: regions }));
  const s = studioSession({ ...viewOf(src, logs, 'logs', 42), sec: src.blocks });
  assert.ok(whole(s, oak, white, blocks));
  assert.ok(whole(s, white, oak, targets));
  assert.equal(s.total, 0);
  assert.equal(s.stored, 1);
  assert.deepEqual(s.states, [[2, oak, 'axis=y']]);
  assert.deepEqual(s.changes, [{ from: oak, to: oak, before: 'axis=z', after: 'axis=y', count: 0, stored: 1 }]);
  assert.equal(s.compare(), false);
  assert.ok(s.undo());
  assert.equal(s.stored, 2);
});

test('selection tracks a used log across swaps, original comparison and history', () => {
  const session = studioSession({
    sec: fromDense([4, 1, 1], [2, 3, 3, 3]),
    tex: blockOf(logs, oak).tex,
    palette: [
      { air: true },
      logs.states[`${oak}[axis=x]`],
      logs.states[`${oak}[axis=z]`],
      logs.states['minecraft:stone'],
    ],
  });
  const selected = session.occupiedIndex({ pal: [1, 2] });
  const name = () => session.view().palette[selected].n;
  assert.equal(selected, 2);
  assert.ok(whole(session, oak, spruce, targets));
  assert.equal(name(), spruce);
  assert.ok(session.compare());
  assert.equal(name(), oak);
  assert.ok(session.compare());
  assert.equal(name(), spruce);
  assert.ok(session.undo());
  assert.equal(name(), oak);
  assert.ok(session.redo());
  assert.equal(name(), spruce);
});

test('a rejected preview preserves the draft, comparison, undo and the previous redo branch', async () => {
  const s = studioSession(open(gate()));
  const fail = async () => {
    throw Error('atlas');
  };
  const draw = async (view) => assert.equal(at(view, 7), blue);
  const replace = () => whole(s, red, blue, blocks);
  await assert.rejects(s.preview(replace, fail), /atlas/);
  assert.deepEqual([s.revision, s.canUndo, s.canRedo, s.states], [0, false, false, []]);
  await s.preview(replace, draw);
  const edits = s.states;
  await assert.rejects(s.preview(s.undo, fail), /atlas/);
  assert.equal(s.states, edits);
  assert.equal(s.revision, 1);
  assert.equal(at(s.view(), 7), blue);
  await assert.rejects(s.preview(s.compare, fail), /atlas/);
  assert.equal(s.comparing, false);
  assert.ok(s.undo());
  await assert.rejects(
    s.preview(() => whole(s, red, white, blocks), fail),
    /atlas/,
  );
  assert.ok(await s.preview(s.redo, draw));
  assert.deepEqual(s.states, edits);
});

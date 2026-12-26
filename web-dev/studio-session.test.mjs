import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf, replacements, viewOf } from '../desktop/farm.js';
import { readLitematic } from '../desktop/litematic.js';
import { nbt, pack } from '../desktop/nbt-fixture.mjs';
import { openTable } from '../desktop/openlook.js';
import { replaceBlocks } from '../desktop/replace.js';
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
const at = (data, y) => data.palette[blockXYZ(data.sec, 0, y, 0)].n;

test('hidden roof edits round-trip through Desktop across regions without changing the source', () => {
  const bytes = gate();
  const raw = open(bytes);
  assert.deepEqual(raw.size, [13, 9, 7]);
  const session = studioSession(raw);
  assert.ok(session.replace(red, blue, blocks));
  assert.equal(session.total, 177);
  assert.deepEqual(session.changes, [{ from: red, to: blue, count: 177 }]);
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
  assert.ok(s.replace(red, white, blocks));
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
  assert.equal(s.replace(red, blue, blocks), false);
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
  assert.ok(s.replace(red, blue, blocks));
  const saved = s.revision;
  assert.ok(s.replace(blue, white, blocks));
  assert.equal(s.total, 178);
  assert.deepEqual(s.changes, [
    { from: red, to: white, count: 177 },
    { from: blue, to: white, count: 1 },
  ]);
  assert.deepEqual(s.states, [
    [1, white, ''],
    [2, white, ''],
  ]);
  assert.ok(s.replace(white, red, blocks));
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
  assert.equal(s.replace(blue, blue, blocks), false);
  assert.ok(s.canRedo);
  assert.ok(s.replace(blue, red, blocks));
  assert.equal(s.canRedo, false);
});

test('no-op, missing target and full reversal leave nothing to export', () => {
  const s = studioSession(open(gate()));
  assert.equal(s.replace(red, red, blocks), false);
  assert.equal(s.replace(white, red, blocks), false);
  assert.equal(s.replace(red, blue, new Map()), false);
  assert.equal(s.canUndo, false);
  assert.ok(s.replace(red, white, blocks));
  assert.ok(s.replace(white, red, blocks));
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
  assert.ok(s.replace(log, white, blocks));
  assert.deepEqual(s.changes, [{ from: log, to: white, count: 3 }]);
  assert.equal(s.states.length, 2);
  assert.ok(s.replace(white, log, new Map([[log, reply]])));
  assert.equal(s.total, 3);
  assert.deepEqual(s.changes, [
    { from: log, to: log, before: 'axis=x', after: 'axis=y', count: 2 },
    { from: log, to: log, before: 'axis=z', after: 'axis=y', count: 1 },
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
  assert.equal(s.replace(chest, white, blocks), false);
  assert.equal(s.canUndo, false);
  assert.deepEqual(s.states, []);
});

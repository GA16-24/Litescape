import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf, viewOf } from '../desktop/farm.js';
import { readLitematic } from '../desktop/litematic.js';
import { overlap } from '../desktop/nbt-fixture.mjs';
import { openTable } from '../desktop/openlook.js';
import { plankHouse } from '../desktop/studio-spatial-fixture.mjs';
import { blockAt, sections, set, slot } from '../src/client/resources/web/sections.js';
import { allStates } from '../src/client/resources/web/shapes/index.js';
import { canErase, selectionBox } from '../src/client/resources/web/studio-selection.js';
import { studioSession } from '../src/client/resources/web/studio-session.js';

const oak = 'minecraft:oak_planks';
const spruce = 'minecraft:spruce_planks';
const stone = 'minecraft:stone';
const table = openTable([oak, spruce, stone].map((Name) => ({ Name })));
const blocks = new Map([oak, spruce, stone].map((n) => [n, blockOf(table, n)]));
const size = [3, 4, 2];
const roof = selectionBox([2, 3, 1], [0, 3, 0], size);
const all = { kind: 'all' };

function house() {
  const source = readLitematic(plankHouse());
  return { ...viewOf(source, table, 'house', 42), sec: source.blocks };
}

const material = (view, i) => view.palette[blockAt(view.sec, i)].n;

test('select the six roof planks, preview across hidden layers, then apply once', () => {
  const raw = house();
  const s = studioSession(raw);
  const vis = new Uint8Array(raw.sec.data.length);
  vis[slot(raw.sec, 21)] = 1;
  assert.deepEqual(s.count(oak, all), { count: 12, hidden: 0 });
  assert.deepEqual(s.count(oak, roof, vis), { count: 6, hidden: 5 });
  const plan = s.plan(oak, spruce, blocks, roof);
  assert.equal(plan.count, 6);
  const preview = plan.view();
  for (let i = 0; i < 6; i++) {
    assert.equal(material(preview, i), oak);
    assert.equal(material(preview, i + 18), spruce);
    assert.equal(material(raw, i + 18), oak);
  }
  assert.equal(material(s.view(), 21), oak);
  assert.deepEqual([s.revision, s.total, s.canSave, s.canUndo], [0, 0, false, false]);
  assert.ok(s.apply(plan));
  assert.equal(s.apply(plan), false);
  assert.deepEqual([s.revision, s.total, s.canSave], [1, 6, true]);
  assert.deepEqual(s.cells, [[1, spruce, '', [18, 19, 20, 21, 22, 23]]]);
  assert.deepEqual(s.states, []);
  assert.ok(s.compare());
  assert.equal(s.view().sec, raw.sec);
  assert.equal(s.cells, undefined);
  assert.ok(s.compare());
  assert.equal(material(s.view(), 21), spruce);
  assert.ok(s.undo());
  assert.equal(s.view().sec, raw.sec);
  assert.equal(s.canSave, false);
  assert.ok(s.redo());
  assert.equal(material(s.view(), 21), spruce);
  assert.equal(material(raw, 21), oak);
});

const single = selectionBox([0, 3, 1], [0, 3, 1], size);

test('Erase waits for both the requested layer range and the rendered selection', () => {
  const s = studioSession(house());
  const vis = new Uint8Array(s.view().sec.data.length);
  vis[slot(s.view().sec, 21)] = 1;
  const shown = s.count(oak, single, vis);
  const hidden = s.count(oak, single, new Uint8Array(vis.length));
  assert.ok(canErase(single, shown, [0, 3]));
  assert.ok(!canErase(single, shown, [0, 0]));
  assert.ok(!canErase(single, shown, [0, 2]));
  assert.ok(!canErase(single, hidden, [0, 0]));
  assert.ok(!canErase(single, hidden, [3, 3]));
  assert.ok(canErase(single, shown, [3, 3]));
  assert.ok(!canErase(roof, shown, [0, 3]));
  assert.equal(s.canUndo, false);
});

test('only explicit whole scope or two in-bounds integer corners can replace', () => {
  const s = studioSession(house());
  assert.deepEqual(roof, { kind: 'box', min: [0, 3, 0], max: [2, 3, 1] });
  for (const bad of [undefined, [], Array(3), [-1, 0, 0], [3, 0, 0], [1.5, 0, 0], [0, NaN, 0], [0, 1, 0, 0]]) {
    assert.equal(selectionBox(bad, roof.max, size), null);
    assert.equal(selectionBox(roof.min, bad, size), null);
    const scope = { kind: 'box', min: bad, max: roof.max };
    assert.equal(s.plan(oak, spruce, blocks, scope), null);
    assert.deepEqual(s.count(oak, scope), { count: 0, hidden: 0 });
  }
  for (const scope of [null, undefined, {}, { kind: 'whole' }, selectionBox([0, 1, 0], [2, 2, 1], size)]) {
    assert.equal(s.plan(oak, spruce, blocks, scope), null);
  }
  assert.equal(s.plan(oak, oak, blocks, single), null);
  assert.deepEqual([s.revision, s.canSave, s.canUndo], [0, false, false]);
});

test('stale confirmations cannot edit a new file, selection, comparison or history branch', () => {
  const s = studioSession(house());
  const plan = () => s.plan(oak, spruce, blocks, single);
  const old = plan();
  assert.equal(studioSession(house()).apply(old), false);
  const current = plan();
  assert.equal(s.apply(old), false);
  s.cancelPlan();
  assert.equal(s.apply(current), false);
  assert.ok(s.apply(plan()));
  assert.deepEqual(s.cells, [[1, spruce, '', [21]]]);
  const staged = () => s.plan(oak, stone, blocks, roof);
  const comparing = staged();
  assert.equal(comparing.count, 5);
  assert.equal(s.canSave, false);
  assert.equal(s.cells, undefined);
  assert.ok(s.compare());
  assert.equal(s.apply(comparing), false);
  assert.equal(staged(), null);
  assert.ok(s.compare());
  const undoing = staged();
  assert.ok(s.undo());
  assert.equal(s.apply(undoing), false);
  const redoing = plan();
  assert.ok(s.redo());
  assert.equal(s.apply(redoing), false);
  const noop = staged();
  assert.equal(plan(), null);
  assert.equal(s.apply(noop), false);
  assert.equal(s.canSave, true);
  assert.ok(s.undo());
  assert.ok(s.apply(staged()));
  assert.equal(s.canRedo, false);
  assert.equal(material(s.view(), 21), stone);
});

test('overlapping selections and whole swaps count each original cell once, including reversals', () => {
  const s = studioSession(house());
  assert.ok(s.apply(s.plan(oak, spruce, blocks, all)));
  assert.ok(s.apply(s.plan(spruce, stone, blocks, roof)));
  assert.ok(s.apply(s.plan(stone, oak, blocks, single)));
  assert.equal(s.total, 11);
  assert.deepEqual(s.cells, [
    [1, spruce, '', [0, 1, 2, 3, 4, 5]],
    [1, stone, '', [18, 19, 20, 22, 23]],
  ]);
  assert.ok(s.apply(s.plan(stone, spruce, blocks, roof)));
  assert.deepEqual(s.changes, [{ from: oak, to: spruce, count: 11, stored: 11 }]);
  assert.deepEqual(s.cells, [[1, spruce, '', [0, 1, 2, 3, 4, 5, 18, 19, 20, 22, 23]]]);
  assert.ok(s.apply(s.plan(spruce, oak, blocks, all)));
  assert.deepEqual([s.total, s.canSave, s.cells, s.states], [0, false, undefined, []]);
  assert.ok(s.undo());
  assert.equal(s.total, 11);
  assert.ok(s.redo());
  assert.equal(s.total, 0);
  assert.ok(s.apply(s.plan(oak, spruce, blocks, all)));
  assert.deepEqual(s.states, [[1, spruce, '']]);
  assert.equal(s.cells, undefined);
  assert.ok(s.undo());
  assert.ok(s.undo());
  assert.equal(material(s.view(), 21), oak);
  assert.equal(material(s.view(), 18), spruce);
});

test('a scoped edit in signed disjoint regions can feed a whole swap and preserve log axes', () => {
  const logs = openTable(allStates(['oak_log', 'spruce_log', 'stone']));
  const from = 'minecraft:oak_log',
    to = 'minecraft:spruce_log';
  const targets = new Map([from, to].map((n) => [n, blockOf(logs, n)]));
  function open(opts) {
    const source = readLitematic(overlap(opts));
    return studioSession({ ...viewOf(source, logs, 'logs', 1), sec: source.blocks });
  }
  const first = selectionBox([0, 0, 0], [0, 0, 0], [3, 1, 1]);
  const s = open({ axis: 'x', x: 2 });
  assert.ok(s.apply(s.plan(from, to, targets, first)));
  assert.deepEqual(s.cells, [[1, to, 'axis=x', [0]]]);
  assert.ok(s.apply(s.plan(to, stone, blocks, all)));
  assert.deepEqual(s.cells, [[1, stone, '', [0]]]);
  assert.equal(material(s.view(), 1), from);
  assert.equal(material(s.view(), 2), stone);
  const conflict = open({});
  assert.throws(() => conflict.plan(from, to, targets, first), /overlapping regions/);
  assert.equal(conflict.canUndo, false);
  const whole = conflict.plan(from, to, targets, all);
  assert.equal(whole.count, conflict.count(from, all).count);
  assert.ok(conflict.apply(whole));
  assert.equal(conflict.stored, 2);
  const empty = open({ cap: 'minecraft:cave_air' });
  assert.ok(empty.apply(empty.plan(from, to, targets, first)));
});

test('a late draw error cannot roll back a newly applied selection', async () => {
  const s = studioSession(house());
  assert.ok(s.apply(s.plan(oak, spruce, blocks, single)));
  let reject;
  const draw = s.preview(
    s.undo,
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  assert.ok(s.apply(s.plan(oak, stone, blocks, roof)));
  reject(Error('old draw'));
  await assert.rejects(draw, /old draw/);
  assert.equal(material(s.view(), 21), stone);
  assert.equal(s.total, 6);
  assert.equal(s.canRedo, false);
});

test('partial section rows skip air and emit scene indices even across empty sections', () => {
  const size = [49, 18, 18];
  const sec = sections(size);
  const inside = [
    [15, 15, 15],
    [16, 15, 15],
    [16, 16, 16],
    [48, 16, 16],
  ];
  for (const point of [...inside, [14, 15, 15], [16, 17, 15], [16, 16, 17]]) set(sec, ...point, 1);
  const s = studioSession({ ...house(), sec, size });
  const scope = selectionBox([15, 15, 15], [48, 16, 16], size);
  assert.deepEqual(s.count(oak, scope), { count: 4, hidden: 0 });
  const plan = s.plan(oak, spruce, blocks, scope);
  assert.equal(plan.count, 4);
  assert.ok(s.apply(plan));
  const indices = inside.map(([x, y, z]) => (y * size[2] + z) * size[0] + x);
  assert.deepEqual(s.cells, [[1, spruce, '', indices]]);
  assert.equal(s.count(oak, all).count, 3);
  for (const i of indices) assert.equal(blockAt(sec, i), 1);
});

test('the cell limit applies to the net spatial edit and leaves whole swaps available', () => {
  const size = [128, 128, 65];
  const sec = sections(size);
  sec.used = sec.at.length;
  for (let i = 0; i < sec.used; i++) sec.at[i] = i;
  sec.data = new Uint16Array(sec.used * 4096).fill(1);
  const s = studioSession({ ...house(), sec, size });
  const box = (z) => selectionBox([0, 0, 0], [127, 127, z], size);
  const tooMany = /This selection would change too many blocks/;
  assert.throws(() => s.plan(oak, spruce, blocks, box(64)), tooMany);
  assert.equal(s.canUndo, false);
  assert.ok(s.apply(s.plan(oak, spruce, blocks, box(63))));
  assert.equal(s.total, 1_048_576);
  assert.throws(() => s.plan(oak, spruce, blocks, all), tooMany);
  assert.equal(s.revision, 1);
  assert.ok(s.undo());
  assert.ok(s.apply(s.plan(oak, spruce, blocks, all)));
  assert.deepEqual(s.states, [[1, spruce, '']]);
  assert.equal(s.cells, undefined);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf, viewOf } from '../desktop/farm.js';
import { readLitematic } from '../desktop/litematic.js';
import { openTable } from '../desktop/openlook.js';
import { plankHouse } from '../desktop/studio-spatial-fixture.mjs';
import { blockAt, slot } from '../src/client/resources/web/sections.js';
import { selectionBox } from '../src/client/resources/web/studio-selection.js';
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

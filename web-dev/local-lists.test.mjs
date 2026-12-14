import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localLists, pinIndex } from '../src/client/resources/web/local-lists.js';

const ticks = 'litweb.gathered';
const pins = 'litweb.pins';
const note = { at: [1, -2, 3], text: 'Private note' };

function browser() {
  const disk = new Map();
  const full = new Set();
  const events = [];
  const storage = {
    getItem: (key) => disk.get(key) ?? null,
    setItem(key, value) {
      if (full.has(key)) throw new DOMException('Full', 'QuotaExceededError');
      disk.set(key, value);
    },
  };
  const open = () =>
    localLists(
      (...args) => {
        assert.deepEqual(args, []);
        events.push('warn');
        return { remove: () => events.push('clear') };
      },
      () => {
        if (storage.blocked) throw new DOMException('Blocked', 'SecurityError');
        return storage;
      },
    );
  return { disk, full, events, storage, open };
}

test('failed writes win over older JSON without hiding ticks from another window', () => {
  const { disk, full, events, open } = browser();
  const view = open();
  const other = open();
  view.setGathered('house', 'stone', true);
  full.add(ticks);
  view.setGathered('house', 'dirt', true);
  view.setGathered('house', 'stone', false);
  assert.deepEqual([...view.gathered('house')], ['dirt']);
  assert.deepEqual([...other.gathered('house')], ['stone']);
  assert.deepEqual(events, ['warn']);
  full.clear();
  other.setGathered('house', 'glass', true);
  other.setGathered('farm', 'hopper', true);
  assert.deepEqual(view.gathered('house'), new Set(['glass', 'dirt']));
  view.setGathered('house', 'oak', true);
  assert.deepEqual(JSON.parse(disk.get(ticks)), { house: ['glass', 'dirt', 'oak'], farm: ['hopper'] });
  assert.deepEqual(events, ['warn', 'clear']);
  other.setGathered('house', 'dirt', false);
  assert.equal(view.gathered('house').has('dirt'), false);
});

test('blocked storage stays local and later edits retry each list independently', () => {
  const { storage, full, events, open, disk } = browser();
  storage.blocked = true;
  const view = open();
  assert.deepEqual(view.pins('house'), []);
  view.changePin('house', null, note);
  view.setGathered('house', 'pin:1,-2,3', true);
  assert.deepEqual(view.pins('house'), [note]);
  assert.ok(view.gathered('house').has('pin:1,-2,3'));
  assert.deepEqual(open().pins('house'), []);
  assert.equal(disk.size, 0);
  storage.blocked = false;
  full.add(pins);
  view.setGathered('house', 'dirt', true);
  assert.deepEqual(events, ['warn']);
  assert.deepEqual([...open().gathered('house')], ['pin:1,-2,3', 'dirt']);
  full.clear();
  view.setGathered('house', 'dirt', false);
  assert.deepEqual(open().pins('house'), [note]);
  assert.deepEqual(events, ['warn', 'clear']);
  full.add(pins);
  view.changePin('house', note, null);
  assert.deepEqual(view.pins('house'), []);
  assert.deepEqual(open().pins('house'), [note]);
  assert.deepEqual(events, ['warn', 'clear', 'warn']);
  full.clear();
  open().changePin('farm', null, note);
  view.setGathered('house', 'pin:1,-2,3', false);
  assert.deepEqual(JSON.parse(disk.get(pins)), { farm: [note] });
  assert.deepEqual(JSON.parse(disk.get(ticks)), {});
});

test('replaying note edits preserves another window’s changes to the same schematic', () => {
  const { full, open } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Another note on this block' };
  const edited = { ...note, text: 'Edited' };
  view.changePin('house', null, note);
  full.add(pins);
  view.changePin('house', note, edited);
  assert.deepEqual(view.pins('house'), [edited]);
  full.clear();
  other.changePin('house', null, neighbor);
  assert.deepEqual(view.pins('house'), [edited, neighbor]);
  view.changePin('house', edited, null);
  assert.deepEqual(other.pins('house'), [neighbor]);
});

test('a stale row still targets the pending note after another window adds one first', () => {
  const { full, open } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Different note at the same block' };
  full.add(pins);
  view.changePin('house', null, note);
  const [rendered] = view.pins('house');
  full.clear();
  other.changePin('house', null, neighbor);
  const current = view.pins('house');
  const index = pinIndex(current, rendered, 0);
  assert.equal(index, 1);
  view.changePin('house', current[index], null, index);
  assert.deepEqual(other.pins('house'), [neighbor]);
  assert.equal(pinIndex(view.pins('house'), rendered), -1);
});

test('identical notes keep their displayed order when editing and replaying a deletion', () => {
  const { disk, full, open } = browser();
  const view = open();
  const middle = { ...note, text: 'Middle' };
  const edited = { ...note, text: 'Last' };
  disk.set(pins, JSON.stringify({ house: [note, middle, note] }));
  const index = pinIndex(view.pins('house'), note, 2);
  assert.equal(index, 2);
  view.changePin('house', note, edited, index);
  assert.deepEqual(view.pins('house'), [note, middle, edited]);
  view.changePin('house', edited, note, index);
  full.add(pins);
  view.changePin('house', note, null, index);
  assert.deepEqual(view.pins('house'), [note, middle]);
  full.clear();
  view.setGathered('house', 'stone', true);
  assert.deepEqual(open().pins('house'), [note, middle]);
});

test('two windows adding the 50th note keep the overflow pending until a note is removed', () => {
  const { disk, full, events, open } = browser();
  const view = open();
  const other = open();
  const existing = Array.from({ length: 49 }, (_, index) => ({ ...note, text: String(index) }));
  const neighbor = { ...note, text: 'Other window' };
  disk.set(pins, JSON.stringify({ house: existing }));
  full.add(pins);
  view.changePin('house', null, note);
  full.clear();
  other.changePin('house', null, neighbor);
  view.setGathered('house', 'stone', true);
  view.changePin('farm', null, note);
  assert.deepEqual(other.pins('house'), [...existing, neighbor]);
  assert.deepEqual(view.pins('house'), [...existing, neighbor, note]);
  assert.deepEqual(other.pins('farm'), [note]);
  assert.ok(other.gathered('house').has('stone'));
  assert.deepEqual(events, ['warn']);
  view.changePin('house', existing[0], null);
  assert.deepEqual(other.pins('house'), [...existing.slice(1), neighbor, note]);
  assert.deepEqual(events, ['warn', 'clear']);
});

test('a failed read during sharing never transfers a cached note deleted in another window', () => {
  const { storage, open } = browser();
  const view = open();
  const other = open();
  other.changePin('house', null, note);
  assert.deepEqual(view.pinsForTransfer('house'), [note]);
  other.changePin('house', note, null);
  storage.blocked = true;
  assert.deepEqual(view.pinsForTransfer('house'), []);
  assert.deepEqual(view.pins('house'), [note]);
  const pending = { ...note, text: 'Added in this window' };
  view.changePin('house', null, pending);
  assert.deepEqual(view.pinsForTransfer('house'), [pending]);
  storage.blocked = false;
  assert.deepEqual(view.pins('house'), [pending]);
  assert.deepEqual(view.pinsForTransfer('house'), [pending]);
});

test('a read failure uses the last good list and never writes over unread changes', () => {
  const { storage, open } = browser();
  const view = open();
  view.setGathered('house', 'stone', true);
  open().setGathered('house', 'wood', true);
  const read = storage.getItem;
  storage.getItem = () => {
    throw new Error('Denied');
  };
  view.setGathered('house', 'glass', true);
  assert.deepEqual([...view.gathered('house')], ['stone', 'glass']);
  storage.getItem = read;
  assert.deepEqual([...open().gathered('house')], ['stone', 'wood']);
  assert.deepEqual([...view.gathered('house')], ['stone', 'wood', 'glass']);
});

test('malformed records cannot break rendering or subsequent saves', () => {
  const { disk, events, open } = browser();
  const view = open();
  for (const raw of ['{', 'null', 'false', '42', '[]', '"x"', '{"house":{}}', '{"house":"bad"}']) {
    disk.set(ticks, raw);
    disk.set(pins, raw);
    assert.deepEqual(view.pins('house'), []);
    assert.equal(view.gathered('house').size, 0);
    view.setGathered('house', 'stone', true);
    view.changePin('house', null, note);
    assert.deepEqual(open().pins('house'), [note]);
    assert.deepEqual([...open().gathered('house')], ['stone']);
  }
  disk.set(pins, JSON.stringify({ house: [null, {}, { at: [1], text: 'x' }, { ...note, text: 7 }, note] }));
  disk.set(ticks, JSON.stringify({ house: [null, 2, {}, 'stone'] }));
  assert.deepEqual(view.pins('house'), [note]);
  assert.deepEqual([...view.gathered('house')], ['stone']);
  assert.deepEqual(events, []);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localLists } from '../src/client/resources/web/local-lists.js';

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

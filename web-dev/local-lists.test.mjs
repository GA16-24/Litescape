import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localLists, pinIndex, pinTarget, shiftPins } from '../src/client/resources/web/local-lists.js';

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

test('an edit whose target another window changed stays local and out of transfers', () => {
  const { disk, full, events, open } = browser();
  const view = open();
  const other = open();
  const local = { ...note, text: 'Local' };
  const remote = { ...note, text: 'Remote' };
  disk.set(pins, JSON.stringify({ house: [note] }));
  full.add(pins);
  view.changePin('house', pinTarget(view.pins('house'), 0), local);
  full.clear();
  other.changePin('house', pinTarget(other.pins('house'), 0), remote);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(view.pins('house'), [local]);
  assert.deepEqual(view.pinsForTransfer('house'), []);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [remote] });
  assert.deepEqual(events, ['warn']);
});

test('a stale row still targets the pending note after another window adds one first', () => {
  const { full, open } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Different note at the same block' };
  full.add(pins);
  view.changePin('house', null, note);
  const rendered = pinTarget(view.pins('house'), 0);
  full.clear();
  other.changePin('house', null, neighbor);
  const current = view.pins('house');
  const index = pinIndex(current, rendered);
  assert.equal(index, 1);
  view.changePin('house', pinTarget(current, index), null);
  assert.deepEqual(other.pins('house'), [neighbor]);
  assert.equal(pinIndex(view.pins('house'), rendered), -1);
});

test('identical notes keep their displayed order when editing and replaying a deletion', () => {
  const { disk, full, open } = browser();
  const view = open();
  const middle = { ...note, text: 'Middle' };
  const edited = { ...note, text: 'Last' };
  disk.set(pins, JSON.stringify({ house: [note, middle, note] }));
  const last = pinTarget(view.pins('house'), 2);
  assert.equal(pinIndex(view.pins('house'), last), 2);
  view.changePin('house', last, edited);
  assert.deepEqual(view.pins('house'), [note, middle, edited]);
  view.changePin('house', edited, note);
  full.add(pins);
  const restored = view.pins('house');
  assert.equal(pinIndex(restored, last), -1);
  view.changePin('house', pinTarget(restored, 2), null);
  assert.deepEqual(view.pins('house'), [note, middle]);
  full.clear();
  view.setGathered('house', 'stone', true);
  assert.deepEqual(open().pins('house'), [note, middle]);
});

test('a repeated deletion or stale draft never retargets a surviving duplicate', () => {
  const { disk, full, open } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  const edited = { ...note, text: 'New draft' };
  for (const row of [0, 2]) {
    const initial = [note, middle, note];
    const remaining = initial.toSpliced(row, 1);
    disk.set(pins, JSON.stringify({ house: initial }));
    const target = pinTarget(view.pins('house'), row);
    full.add(pins);
    view.changePin('house', target, null);
    full.clear();
    other.changePin('house', pinTarget(other.pins('house'), row), null);
    view.setGathered('house', 'stone', true);
    assert.deepEqual(other.pins('house'), remaining);
    const current = view.pins('house');
    const index = pinIndex(current, target);
    assert.equal(index, -1);
    view.changePin('house', pinTarget(current, index), edited);
    assert.deepEqual(other.pins('house'), [...remaining, edited]);
  }
});

for (const source of ['house', 'legacy']) {
  test(`deleting every copy from ${source} survives another window deleting either duplicate`, () => {
    const middle = { ...note, text: 'Middle' };
    for (const first of [0, 2]) {
      for (const concurrent of [0, 2]) {
        const { disk, full, open, events } = browser();
        const view = open();
        const other = open();
        disk.set(pins, JSON.stringify({ [source]: [note, middle, note] }));
        full.add(pins);
        if (source === 'legacy') view.move(source, 'house');
        view.changePin('house', pinTarget(view.pins('house'), first), null);
        view.changePin('house', pinTarget(view.pins('house'), first === 0 ? 1 : 0), null);
        assert.deepEqual(view.pins('house'), [middle]);
        full.clear();
        if (source === 'legacy') other.move(source, 'house');
        other.changePin('house', pinTarget(other.pins('house'), concurrent), null);
        assert.deepEqual(view.pinsForTransfer('house'), [middle]);
        view.setGathered('house', 'stone', true);
        assert.deepEqual(JSON.parse(disk.get(pins)), { house: [middle] });
        assert.deepEqual(events, ['warn', 'clear']);
      }
    }
  });
}

test('deletions from two older records survive both moves completing in another window', () => {
  const middle = { ...note, text: 'Middle' };
  for (const order of [
    ['first', 'second'],
    ['second', 'first'],
  ]) {
    for (const remove of [null, 'first', 'last']) {
      const { disk, full, open, events } = browser();
      const view = open();
      const other = open();
      disk.set(pins, JSON.stringify({ first: [note, middle], second: [note] }));
      full.add(pins);
      view.move('first', 'house');
      view.move('second', 'house');
      view.changePin('house', pinTarget(view.pins('house'), 2), null);
      view.changePin('house', pinTarget(view.pins('house'), 0), null);
      full.clear();
      for (const from of order) other.move(from, 'house');
      if (remove) {
        const notes = other.pins('house');
        const row = remove === 'first' ? 0 : notes.findLastIndex((pin) => pin.text === note.text);
        other.changePin('house', pinTarget(notes, row), null);
      }
      assert.deepEqual(view.pinsForTransfer('house'), [middle]);
      view.setGathered('house', 'stone', true);
      assert.deepEqual(JSON.parse(disk.get(pins)), { house: [middle] });
      assert.deepEqual(events, ['warn', 'clear']);
    }
  }
});

test('deleting just one moved copy in both windows leaves the other copy alone', () => {
  const { disk, full, open } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  disk.set(pins, JSON.stringify({ legacy: [note, middle, note] }));
  full.add(pins);
  view.move('legacy', 'house');
  view.changePin('house', pinTarget(view.pins('house'), 0), null);
  full.clear();
  other.move('legacy', 'house');
  other.changePin('house', pinTarget(other.pins('house'), 0), null);
  assert.deepEqual(view.pinsForTransfer('house'), [middle, note]);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [middle, note] });
});

test('duplicates split across a move stay on their own side of a distinct note', () => {
  const middle = { ...note, text: 'Middle' };
  const last = { ...note, text: 'Last' };
  for (const legacy of [
    [note, last],
    [last, note],
  ]) {
    const combined = [note, middle, ...legacy];
    const copies = [0, combined.lastIndexOf(note)];
    for (const local of copies) {
      for (const remote of copies) {
        const { disk, full, open, events } = browser();
        const view = open();
        const other = open();
        disk.set(pins, JSON.stringify({ house: [note, middle], legacy }));
        full.add(pins);
        view.move('legacy', 'house');
        view.changePin('house', pinTarget(view.pins('house'), local), null);
        full.clear();
        other.move('legacy', 'house');
        other.changePin('house', pinTarget(other.pins('house'), remote), null);
        const expected = combined.filter((_, i) => i !== local && i !== remote);
        assert.deepEqual(view.pinsForTransfer('house'), expected);
        view.setGathered('house', 'stone', true);
        assert.deepEqual(JSON.parse(disk.get(pins)), { house: expected });
        assert.deepEqual(events, ['warn', 'clear']);
      }
    }
  }
});

test('editing one copy and deleting the other keeps the edited note in place across a move', () => {
  const { disk, full, open } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  const last = { ...note, text: 'Last' };
  const edited = { ...note, text: 'Edited' };
  disk.set(pins, JSON.stringify({ house: [note, middle], legacy: [note, last] }));
  full.add(pins);
  view.move('legacy', 'house');
  view.changePin('house', pinTarget(view.pins('house'), 2), edited);
  view.changePin('house', pinTarget(view.pins('house'), 0), null);
  full.clear();
  other.move('legacy', 'house');
  other.changePin('house', pinTarget(other.pins('house'), 0), null);
  assert.deepEqual(view.pinsForTransfer('house'), [middle, edited, last]);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [middle, edited, last] });
});

test('an ambiguous deletion across two adjacent copies never consumes the survivor', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const last = { ...note, text: 'Last' };
  disk.set(pins, JSON.stringify({ house: [note], legacy: [note, last] }));
  full.add(pins);
  view.move('legacy', 'house');
  view.changePin('house', pinTarget(view.pins('house'), 0), null);
  full.clear();
  other.move('legacy', 'house');
  other.changePin('house', pinTarget(other.pins('house'), 0), null);
  assert.deepEqual(view.pins('house'), [note, last]);
  assert.deepEqual(view.pinsForTransfer('house'), []);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [note, last] });
  assert.deepEqual(events, ['warn']);
});

test('duplicate edits keep their occurrence when another window removes an unrelated earlier row', () => {
  const { disk, full, open } = browser();
  const view = open();
  const other = open();
  const first = { ...note, text: 'First' };
  const middle = { ...note, text: 'Middle' };
  const edited = { ...note, text: 'Last' };
  disk.set(pins, JSON.stringify({ house: [first, note, middle, note] }));
  const target = pinTarget(view.pins('house'), 3);
  const otherTarget = pinTarget(other.pins('house'), 3);
  full.add(pins);
  view.changePin('house', target, edited);
  full.clear();
  other.changePin('house', first, null);
  assert.equal(pinIndex(other.pins('house'), otherTarget), 2);
  assert.deepEqual(view.pinsForTransfer('house'), [note, middle, edited]);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [note, middle, edited] });
});

test('blocked transfers exclude both saved duplicates and a pending duplicate deleted locally', () => {
  const { storage, open } = browser();
  const view = open();
  view.changePin('house', null, note);
  storage.blocked = true;
  view.changePin('house', null, { ...note });
  view.changePin('house', pinTarget(view.pins('house'), 1), null);
  assert.deepEqual(view.pins('house'), [note]);
  assert.deepEqual(view.pinsForTransfer('house'), []);
  storage.blocked = false;
  open().changePin('house', note, null);
  assert.deepEqual(view.pinsForTransfer('house'), []);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(open().pins('house'), []);
});

test('editing a selection note after the selection moves keeps the original world position', () => {
  const { full, open } = browser();
  const view = open();
  const saved = { at: [105, 2, 3], text: 'Before' };
  view.changePin('selection:', null, saved);
  const draft = pinTarget(shiftPins(view.pins('selection:'), [-100, 0, 0]), 0);
  full.add(pins);
  for (const text of ['Before', 'After']) {
    const notes = view.pins('selection:');
    const index = pinIndex(shiftPins(notes, [-102, 0, 0]), draft);
    assert.equal(index, 0);
    view.changePin('selection:', pinTarget(notes, index), { at: [draft.at[0] + 102, 2, 3], text });
    assert.deepEqual(view.pinsForTransfer('selection:'), [{ ...saved, text }]);
  }
  full.clear();
  view.setGathered('selection:', 'stone', true);
  assert.deepEqual(open().pins('selection:'), [{ ...saved, text: 'After' }]);
});

test('a shifted pending row keeps its identity when another window saves an identical note first', () => {
  const { full, storage, open } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Other' };
  const offset = [3, 4, 5];
  full.add(pins);
  view.changePin('house', null, note);
  const displayed = shiftPins(view.pins('house'), offset);
  assert.deepEqual(JSON.parse(JSON.stringify(displayed)), [{ at: [4, 2, 8], text: note.text }]);
  const row = pinTarget(displayed, 0);
  full.clear();
  other.changePin('house', null, note);
  other.changePin('house', null, neighbor);
  full.add(pins);
  const local = view.pins('house');
  const index = pinIndex(shiftPins(local, offset), row);
  assert.equal(index, 2);
  view.changePin('house', pinTarget(local, index), null);
  assert.deepEqual(view.pins('house'), [note, neighbor]);
  storage.blocked = true;
  assert.deepEqual(view.pinsForTransfer('house'), []);
  storage.blocked = false;
  full.clear();
  view.setGathered('house', 'stone', true);
  assert.deepEqual(other.pins('house'), [note, neighbor]);
});

for (const action of ['added', 'moved']) {
  test(`a draft on a newly ${action} duplicate keeps its position after a tick flushes the notes`, () => {
    const { disk, full, open } = browser();
    const view = open();
    const other = open();
    const neighbor = { ...note, text: 'Other' };
    const edited = { ...note, text: 'Edited' };
    const display = () => shiftPins(view.pins('house'), [3, 4, 5]);
    full.add(pins);
    if (action === 'moved') {
      disk.set(pins, JSON.stringify({ legacy: [note] }));
      view.move('legacy', 'house');
    } else view.changePin('house', null, { ...note });
    const draft = pinTarget(display(), 0);
    full.clear();
    other.changePin('house', null, { ...note });
    other.changePin('house', null, neighbor);
    assert.equal(pinIndex(display(), draft), 2);
    view.setGathered('house', 'stone', true);
    const index = pinIndex(display(), draft);
    assert.equal(index, 2);
    view.changePin('house', pinTarget(view.pins('house'), index), edited);
    assert.deepEqual(other.pins('house'), [note, neighbor, edited]);
    assert.equal(pinIndex(display(), draft), -1);
  });
}

test('a second move into the same build keeps edits with their original record in either order', () => {
  const first = [note, { ...note, text: 'Unique A' }];
  const second = [note, { ...note, text: 'Unique B' }];
  for (const reverse of [false, true]) {
    for (const after of [null, { ...note, text: 'Edited' }]) {
      const { disk, full, open, events } = browser();
      const view = open();
      const other = open();
      disk.set(pins, JSON.stringify({ first, second }));
      full.add(pins);
      view.move('first', 'tower');
      view.changePin('tower', pinTarget(view.pins('tower'), 0), after);
      full.clear();
      other.move(reverse ? 'second' : 'first', 'tower');
      other.move(reverse ? 'first' : 'second', 'tower');
      const updated = after ? [after, first[1]] : [first[1]];
      const tower = reverse ? [...second, ...updated] : [...updated, ...second];
      assert.deepEqual(view.pinsForTransfer('tower'), tower);
      view.setGathered('tower', 'stone', true);
      assert.deepEqual(JSON.parse(disk.get(pins)), { tower });
      assert.deepEqual(events, ['warn', 'clear']);
    }
  }
});

test('unresolved edits across competing moves stay local without blocking ticks or other builds', () => {
  const first = [{ ...note, text: 'Left' }, note, { ...note, text: 'Right' }];
  const second = [note];
  const added = { ...note, text: 'Added later' };
  for (const reverse of [false, true]) {
    for (const moveBoth of [false, true]) {
      for (const after of [null, { ...note, text: 'Edited' }]) {
        const { disk, full, open, events, storage } = browser();
        const view = open();
        const other = open();
        disk.set(pins, JSON.stringify({ first, second }));
        full.add(pins);
        view.move('first', 'tower');
        if (moveBoth) view.move('second', 'tower');
        view.changePin('tower', pinTarget(view.pins('tower'), 1), after);
        const local = first.toSpliced(1, 1, ...(after ? [after] : []));
        if (moveBoth) local.push(...second);
        assert.deepEqual(view.pins('tower'), local);
        full.clear();
        other.move(reverse ? 'second' : 'first', 'tower');
        other.move(reverse ? 'first' : 'second', 'tower');
        const tower = reverse ? [...second, ...first] : [...first, ...second];
        assert.deepEqual(view.pinsForTransfer('tower'), []);
        view.setGathered('tower', 'stone', true);
        assert.deepEqual(JSON.parse(disk.get(pins)), { tower });
        assert.deepEqual(other.gathered('tower'), new Set(['stone']));
        view.changePin('tower', null, added);
        view.changePin('farm', null, added);
        assert.deepEqual(JSON.parse(disk.get(pins)), { tower, farm: [added] });
        assert.deepEqual(view.pins('tower'), [...local, added]);
        assert.deepEqual(view.pinsForTransfer('farm'), [added]);
        storage.blocked = true;
        assert.deepEqual(view.pinsForTransfer('tower'), []);
        assert.deepEqual(events, ['warn']);
      }
    }
  }
});

test('a pending rename of a singleton stays local when a second record contains the same note', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const second = [note, { ...note, text: 'Unique B' }];
  const edited = { ...note, text: 'Edited A' };
  disk.set(pins, JSON.stringify({ first: [note], second }));
  full.add(pins);
  view.move('first', 'tower');
  view.changePin('tower', pinTarget(view.pins('tower'), 0), edited);
  full.clear();
  other.move('second', 'tower');
  other.move('first', 'tower');
  view.setGathered('tower', 'stone', true);
  assert.deepEqual(view.pins('tower'), [edited]);
  assert.deepEqual(view.pinsForTransfer('tower'), []);
  assert.deepEqual(JSON.parse(disk.get(pins)), { tower: [...second, note] });
  assert.deepEqual(events, ['warn']);
});

test('a deletion cannot consume the replacement from a move made only in the other window', () => {
  const saved = { ...note, text: 'Unique A' };
  for (const identifiable of [false, true]) {
    const legacy = identifiable ? [note, { ...note, text: 'Unique B' }] : [note];
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    disk.set(pins, JSON.stringify({ tower: [note, saved], legacy }));
    full.add(pins);
    view.changePin('tower', pinTarget(view.pins('tower'), 0), null);
    full.clear();
    other.move('legacy', 'tower');
    other.changePin('tower', pinTarget(other.pins('tower'), 0), null);
    const tower = [saved, ...legacy];
    assert.deepEqual(view.pinsForTransfer('tower'), identifiable ? tower : []);
    view.setGathered('tower', 'stone', true);
    assert.deepEqual(view.pins('tower'), identifiable ? tower : [saved]);
    assert.deepEqual(JSON.parse(disk.get(pins)), { tower });
    assert.deepEqual(events, identifiable ? ['warn', 'clear'] : ['warn']);
  }
});

test('a matching note in another build cannot undo edits to a uniquely moved note', () => {
  const start = { ...note, text: 'Start' };
  const unique = { ...note, text: 'Unique A' };
  const farm = [start, { ...note, text: 'Unique B' }];
  for (const removeStart of [false, true]) {
    for (const after of [null, { ...note, text: 'Edited' }]) {
      const { disk, full, events, open } = browser();
      const view = open();
      const other = open();
      disk.set(pins, JSON.stringify({ first: [start, unique], second: farm }));
      full.add(pins);
      view.move('first', 'tower');
      view.changePin('tower', pinTarget(view.pins('tower'), 1), after);
      full.clear();
      other.move('first', 'tower');
      other.move('second', 'farm');
      if (removeStart) other.changePin('tower', pinTarget(other.pins('tower'), 0), null);
      const tower = removeStart ? [] : [start];
      if (after) tower.push(after);
      assert.deepEqual(view.pinsForTransfer('tower'), tower);
      view.setGathered('tower', 'stone', true);
      assert.deepEqual(JSON.parse(disk.get(pins)), tower.length ? { tower, farm } : { farm });
      assert.deepEqual(events, ['warn', 'clear']);
    }
  }
});

test('a second move with the same text cannot retarget a deletion to the surviving copy', () => {
  const { disk, full, open } = browser();
  const view = open();
  const other = open();
  const saved = { ...note, text: 'Saved' };
  const first = [note, { ...note, text: 'Unique A' }];
  const second = [note, { ...note, text: 'Unique B' }];
  disk.set(pins, JSON.stringify({ tower: [note, saved], first, second }));
  full.add(pins);
  view.move('first', 'tower');
  view.changePin('tower', pinTarget(view.pins('tower'), 0), null);
  full.clear();
  other.move('first', 'tower');
  other.move('second', 'farm');
  other.changePin('tower', pinTarget(other.pins('tower'), 0), null);
  assert.deepEqual(view.pinsForTransfer('tower'), [saved, ...first]);
  view.setGathered('tower', 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(pins)), { tower: [saved, ...first], farm: second });
});

test('a deletion from a pending move cannot consume a duplicate when another window moves the source elsewhere', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Other' };
  disk.set(pins, JSON.stringify({ legacy: [note] }));
  full.add(pins);
  view.move('legacy', 'house');
  const moved = pinTarget(view.pins('house'), 0);
  view.changePin('house', moved, null);
  full.clear();
  other.changePin('house', null, { ...note });
  other.changePin('house', null, neighbor);
  other.move('legacy', 'farm');
  assert.deepEqual(view.pinsForTransfer('house'), []);
  view.setGathered('house', 'stone', true);
  assert.equal(pinIndex(view.pins('house'), moved), -1);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [note, neighbor], farm: [note] });
  assert.deepEqual(events, ['warn']);
});

test('deleting a moved duplicate during blocked reads survives the same move in another window', () => {
  const { disk, full, storage, open, events } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  disk.set(pins, JSON.stringify({ house: [note, middle], legacy: [note] }));
  full.add(pins);
  view.move('legacy', 'house');
  const moved = pinTarget(view.pins('house'), 2);
  full.clear();
  other.move('legacy', 'house');
  storage.blocked = true;
  view.changePin('house', moved, null);
  assert.deepEqual(view.pins('house'), [note, middle]);
  assert.deepEqual(view.pinsForTransfer('house'), []);
  storage.blocked = false;
  assert.deepEqual(view.pinsForTransfer('house'), [note, middle]);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [note, middle] });
  assert.deepEqual(events, ['warn', 'clear']);
});

test('deleting both copies in either order stays deleted when the legacy note moves elsewhere', () => {
  for (const first of [0, 1]) {
    const { disk, full, open } = browser();
    const view = open();
    const other = open();
    disk.set(pins, JSON.stringify({ house: [note], legacy: [note] }));
    full.add(pins);
    view.move('legacy', 'house');
    view.changePin('house', pinTarget(view.pins('house'), first), null);
    view.changePin('house', pinTarget(view.pins('house'), 0), null);
    full.clear();
    other.move('legacy', 'farm');
    assert.deepEqual(view.pinsForTransfer('house'), []);
    view.setGathered('house', 'stone', true);
    assert.deepEqual(JSON.parse(disk.get(pins)), { farm: [note] });
  }
});

test('a saved duplicate stays editable when another window takes the pending move elsewhere', () => {
  for (const after of [null, { ...note, text: 'Edited' }]) {
    const { disk, full, open } = browser();
    const view = open();
    const other = open();
    const middle = { ...note, text: 'Middle' };
    disk.set(pins, JSON.stringify({ house: [note, middle], legacy: [note] }));
    full.add(pins);
    view.move('legacy', 'house');
    const saved = pinTarget(view.pins('house'), 0);
    view.changePin('house', saved, after);
    full.clear();
    other.move('legacy', 'farm');
    const house = after ? [after, middle] : [middle];
    assert.deepEqual(view.pinsForTransfer('house'), house);
    view.setGathered('house', 'stone', true);
    assert.deepEqual(JSON.parse(disk.get(pins)), { house, farm: [note] });
  }
});

test('saving unchanged text keeps a pending marker usable before and after recovery', () => {
  const { full, open } = browser();
  const view = open();
  const display = () => shiftPins(view.pins('house'), [3, 4, 5]);
  full.add(pins);
  view.changePin('house', null, note);
  const marker = pinTarget(display(), 0);
  view.changePin('house', pinTarget(view.pins('house'), 0), { ...note });
  assert.equal(pinIndex(display(), marker), 0);
  full.clear();
  view.setGathered('house', 'stone', true);
  assert.equal(pinIndex(display(), marker), 0);
});

test('moving older notes and ticks respects edits before and after the move, even during quota failures', () => {
  for (const blocked of [false, true]) {
    const { disk, full, open } = browser();
    const view = open();
    const local = { ...note, text: 'Before move' };
    disk.set(pins, JSON.stringify({ legacy: [note] }));
    disk.set(ticks, JSON.stringify({ legacy: ['oak', 'glass'] }));
    if (blocked) {
      full.add(pins);
      full.add(ticks);
    }
    view.setGathered('house', 'oak', true);
    view.setGathered('house', 'oak', false);
    view.changePin('house', null, local);
    view.move('legacy', 'house');
    assert.deepEqual(view.pins('house'), [local, note]);
    assert.deepEqual([...view.gathered('house')], ['oak', 'glass']);
    view.setGathered('house', 'glass', false);
    full.clear();
    view.setGathered('house', 'stone', true);
    assert.deepEqual(JSON.parse(disk.get(ticks)), { house: ['oak', 'stone'] });
    assert.deepEqual(JSON.parse(disk.get(pins)), { house: [local, note] });
  }
});

test('ticks keep their edit order when another window completes a pending move', () => {
  for (const destination of ['house', 'farm']) {
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    disk.set(ticks, JSON.stringify({ house: ['oak'], legacy: ['oak', 'ash'] }));
    full.add(ticks);
    view.setGathered('house', 'oak', false);
    view.move('legacy', 'house');
    assert.deepEqual(view.gathered('house'), new Set(['oak', 'ash']));
    full.clear();
    other.move('legacy', destination);
    const expected = destination === 'house' ? ['oak', 'ash'] : [];
    assert.deepEqual(view.gathered('house'), new Set(expected));
    view.setGathered('house', 'ash', false);
    assert.deepEqual([...other.gathered('house')], expected.slice(0, 1));
    if (destination === 'farm') assert.deepEqual([...other.gathered('farm')], ['oak', 'ash']);
    assert.deepEqual(events, ['warn', 'clear']);
  }
});

test('moving older records retries only failed writes and preserves later edits in both windows', () => {
  const { disk, full, events, storage, open } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Other' };
  const edited = { ...note, text: 'Edited' };
  disk.set(pins, JSON.stringify({ legacy: [note] }));
  disk.set(ticks, JSON.stringify({ legacy: ['wood'], house: ['stone'] }));
  full.add(pins);
  view.move('legacy', 'house');
  assert.deepEqual(view.pins('legacy'), []);
  assert.deepEqual(view.pins('house'), [note]);
  assert.deepEqual(other.pins('legacy'), [note]);
  assert.deepEqual(JSON.parse(disk.get(ticks)), { house: ['stone', 'wood'] });
  storage.blocked = true;
  assert.deepEqual(view.pinsForTransfer('house'), []);
  view.changePin('house', pinTarget(view.pins('house'), 0), edited);
  storage.blocked = false;
  full.clear();
  other.changePin('house', null, neighbor);
  view.setGathered('house', 'wood', false);
  assert.deepEqual(JSON.parse(disk.get(pins)), { house: [neighbor, edited] });
  assert.deepEqual(JSON.parse(disk.get(ticks)), { house: ['stone'] });
  assert.deepEqual(events, ['warn', 'clear']);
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

test('deleting both duplicates immediately after writes stays deleted when reads recover', () => {
  const { storage, disk, events, open } = browser();
  const view = open();
  view.changePin('house', null, { ...note });
  view.changePin('house', null, { ...note });
  storage.blocked = true;
  view.changePin('house', pinTarget(view.pins('house'), 0), null);
  view.changePin('house', pinTarget(view.pins('house'), 0), null);
  assert.deepEqual(view.pins('house'), []);
  assert.deepEqual(view.pinsForTransfer('house'), []);
  storage.blocked = false;
  assert.deepEqual(view.pinsForTransfer('house'), []);
  assert.deepEqual(view.pins('house'), []);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(pins)), {});
  assert.deepEqual(events, ['warn', 'clear']);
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

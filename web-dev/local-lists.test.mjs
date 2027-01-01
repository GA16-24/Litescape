import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localLists, pinIndex, pinTarget, shiftPins } from '../src/client/resources/web/local-lists.js';

const ticks = 'litweb.gathered';
const pins = 'litweb.pins';
const note = { at: [1, -2, 3], text: 'Private note' };

function storedNotes(disk) {
  const ids = new Set();
  return JSON.parse(disk.get(pins), (key, value) => {
    if (key !== 'localId') return value;
    assert.match(value, /^[a-f0-9]{32}$/);
    assert.ok(!ids.has(value));
    ids.add(value);
    return undefined;
  });
}

let nextId = 0;
function identified(records) {
  return JSON.stringify(records, (_, value) =>
    value?.at && value.text ? { ...value, localId: (++nextId).toString(16).padStart(32, '0') } : value,
  );
}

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
  assert.equal(view.hasPending(), true);
  assert.equal(other.hasPending(), false);
  assert.deepEqual(events, ['warn']);
  full.clear();
  other.setGathered('house', 'glass', true);
  other.setGathered('farm', 'hopper', true);
  assert.deepEqual(view.gathered('house'), new Set(['glass', 'dirt']));
  view.setGathered('house', 'oak', true);
  assert.equal(view.hasPending(), false);
  assert.deepEqual(JSON.parse(disk.get(ticks)), { house: ['glass', 'dirt', 'oak'], farm: ['hopper'] });
  assert.deepEqual(events, ['warn', 'clear']);
  other.setGathered('house', 'dirt', false);
  assert.equal(view.gathered('house').has('dirt'), false);
});

test('retry clears both forms of a material tick without clearing matching items or completed notes', () => {
  const { disk, full, open } = browser();
  const id = 'minecraft:oak_planks';
  const pin = 'pin:1,-2,3';
  const block = `block|${id}`;
  const entity = `entity|${id}`;
  const container = `container|${id}`;
  disk.set(ticks, JSON.stringify({ house: [id, block, pin] }));
  const view = open();
  full.add(ticks);
  view.setGathered('house', block, false, id);
  view.setGathered('house', entity, true);
  assert.deepEqual(view.gathered('house'), new Set([pin, entity]));
  assert.deepEqual(open().gathered('house'), new Set([id, block, pin]));
  full.clear();
  open().setGathered('house', container, true);
  view.setGathered('house', entity, false);
  assert.equal(view.hasPending(), false);
  assert.deepEqual(open().gathered('house'), new Set([pin, container]));
});

test('the first successful checklist read counts even when the store is empty', () => {
  const { storage, open, disk, events } = browser();
  const view = open();
  storage.blocked = true;
  assert.deepEqual(view.gathered('house'), new Set());
  assert.equal(view.hasReadTicks(), false);
  storage.blocked = false;
  assert.deepEqual(view.gathered('house'), new Set());
  assert.equal(view.hasReadTicks(), true);
  assert.equal(disk.size, 0);
  assert.deepEqual(events, []);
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
  assert.equal(view.hasPending(), true);
  full.clear();
  view.setGathered('house', 'dirt', false);
  assert.deepEqual(open().pins('house'), [note]);
  assert.equal(view.hasPending(), false);
  assert.deepEqual(events, ['warn', 'clear']);
  full.add(pins);
  view.changePin('house', note, null);
  assert.deepEqual(view.pins('house'), []);
  assert.deepEqual(open().pins('house'), [note]);
  assert.deepEqual(events, ['warn', 'clear', 'warn']);
  full.clear();
  open().changePin('farm', null, note);
  view.setGathered('house', 'pin:1,-2,3', false);
  assert.deepEqual(storedNotes(disk), { farm: [note] });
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
  assert.deepEqual(storedNotes(disk), { house: [remote] });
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
    disk.set(pins, identified({ house: initial }));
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
    view.holdDraft('house', edited);
    assert.deepEqual(view.pinsForTransfer('house'), []);
    view.holdDraft('house', null);
    view.changePin('house', null, edited);
    assert.deepEqual(other.pins('house'), [...remaining, edited]);
  }
});

const towerId = `file:tower.nbt:${'a'.repeat(64)}`;
const farmId = `file:tower.nbt:${'b'.repeat(64)}`;
const firstId = 'file:tower.nbt:3:123';
const secondId = 'file:tower.nbt:3:456';

test('a disputed draft blocks just its build until the editor is dismissed', () => {
  const { open, disk, events, full } = browser();
  const view = open();
  disk.set(pins, JSON.stringify({ [towerId]: [note, note] }));
  const draft = { ...note, text: 'Edited' };
  view.holdDraft(towerId, draft);
  view.holdDraft(towerId, draft);
  full.add(pins);
  view.changePin(farmId, null, note);
  full.clear();
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  assert.deepEqual(view.pinsForTransfer(farmId), [note]);
  assert.deepEqual(open().pins(farmId), [note]);
  assert.deepEqual(events, ['warn']);
  assert.equal(view.heldDraft(farmId), undefined);
  assert.equal(view.heldDraft(towerId), draft);
  assert.equal(view.hasPending(), true);
  view.holdDraft(towerId, null);
  assert.equal(view.hasPending(), false);
  assert.deepEqual(view.pinsForTransfer(towerId), [note, note]);
  assert.deepEqual(events, ['warn', 'clear']);
});

test('a pending move never takes a replacement source into a different build', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const replacement = { ...note, text: 'Another file' };
  disk.set(pins, JSON.stringify({ [firstId]: [note] }));
  full.add(pins);
  view.move(firstId, towerId);
  full.clear();
  disk.set(pins, JSON.stringify({ [firstId]: [replacement] }));
  view.changePin(farmId, null, note);
  assert.deepEqual(view.pins(towerId), [note]);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  assert.deepEqual(storedNotes(disk), { [firstId]: [replacement], [farmId]: [note] });
  assert.deepEqual(events, ['warn']);
});

test('a confirmed deletion stays resolved after an unrelated storage update', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  disk.set(pins, identified({ [towerId]: [note, middle, note] }));
  full.add(pins);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
  full.clear();
  other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
  assert.deepEqual(view.pinsForTransfer(towerId), [middle, note]);
  other.changePin(farmId, null, middle);
  view.setGathered(towerId, 'oak', true);
  assert.deepEqual(view.pinsForTransfer(towerId), [middle, note]);
  assert.deepEqual(events, ['warn', 'clear']);
});

test('a stale delete cannot target an identical note moved in before the click', () => {
  const { disk, open } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  const last = { ...note, text: 'Last' };
  disk.set(pins, JSON.stringify({ [towerId]: [note, middle], [firstId]: [note, last] }));
  const rendered = pinTarget(view.pins(towerId), 0);
  other.move(firstId, towerId);
  other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
  assert.equal(pinIndex(view.pins(towerId), rendered), -1);
  assert.deepEqual(view.pinsForTransfer(towerId), [middle, note, last]);
});

test('a tick on another filename cannot undo a completed move on retry', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const cabin = towerId.replace('tower.nbt', 'cabin.nbt');
  disk.set(ticks, JSON.stringify({ [towerId]: ['oak'], [firstId]: ['oak'] }));
  full.add(ticks);
  view.setGathered(towerId, 'oak', false);
  view.move(firstId, towerId);
  assert.deepEqual([...view.gathered(towerId)], ['oak']);
  full.clear();
  other.move(firstId, towerId);
  other.setGathered(cabin, 'oak', true);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(JSON.parse(disk.get(ticks)), { [towerId]: ['oak', 'stone'], [cabin]: ['oak'] });
  assert.deepEqual(events, ['warn', 'clear']);
});

for (const after of [null, { ...note, text: 'Renamed' }]) {
  const action = after ? 'rename' : 'deletion';

  test(`a moved note cannot supply a ${action} target in two changed builds`, () => {
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    const added = { ...note, text: 'Added after moving' };
    disk.set(pins, JSON.stringify({ [firstId]: [note] }));
    full.add(pins);
    view.move(firstId, towerId);
    view.changePin(towerId, pinTarget(view.pins(towerId), 0), after);
    full.clear();
    other.move(firstId, farmId);
    other.changePin(farmId, null, added);
    other.changePin(towerId, null, note);
    assert.deepEqual(view.pinsForTransfer(towerId), []);
    view.setGathered(towerId, 'stone', true);
    assert.deepEqual(storedNotes(disk), { [farmId]: [note, added], [towerId]: [note] });
    assert.deepEqual(view.pins(towerId), after ? [after] : []);
    assert.deepEqual(events, ['warn']);
  });

  test(`a pending ${action} cannot target a replacement from competing legacy sources`, () => {
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    const middle = { ...note, text: 'Middle' };
    disk.set(pins, JSON.stringify({ [towerId]: [note, middle], [firstId]: [note], [secondId]: [note] }));
    full.add(pins);
    view.move(firstId, towerId);
    view.move(secondId, towerId);
    view.changePin(towerId, pinTarget(view.pins(towerId), 0), after);
    const local = [...(after ? [after] : []), middle, note, note];
    assert.deepEqual(view.pins(towerId), local);
    full.clear();
    other.move(firstId, towerId);
    other.move(secondId, farmId);
    other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
    assert.deepEqual(view.pinsForTransfer(towerId), []);
    view.setGathered(towerId, 'stone', true);
    assert.deepEqual(storedNotes(disk), { [towerId]: [middle, note], [farmId]: [note] });
    assert.deepEqual(view.pins(towerId), local);
    assert.deepEqual(view.pinsForTransfer(farmId), [note]);
    assert.deepEqual(events, ['warn']);
  });

  test(`a repeated gain cannot determine move order for a pending ${action}`, () => {
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    const a = { ...note, text: 'A' };
    const b = { ...note, text: 'B' };
    disk.set(pins, JSON.stringify({ [firstId]: [note, a], [secondId]: [note, b] }));
    full.add(pins);
    view.move(firstId, towerId);
    view.changePin(towerId, pinTarget(view.pins(towerId), 0), after);
    full.clear();
    other.changePin(towerId, null, b);
    other.move(firstId, towerId);
    other.move(secondId, towerId);
    assert.deepEqual(view.pinsForTransfer(towerId), []);
    view.setGathered(towerId, 'stone', true);
    assert.deepEqual(storedNotes(disk), { [towerId]: [b, note, a, note, b] });
    assert.deepEqual(view.pins(towerId), after ? [after, a] : [a]);
    assert.deepEqual(events, ['warn']);
  });
}

test('an unrelated disappearing record cannot prevent a placement or file retry', () => {
  for (const [tower, source] of [
    ['placement:tower', 'placement:farm'],
    ['placement:tower', firstId],
    [towerId, 'placement:farm'],
    [towerId, 'file:other.nbt:3:123'],
  ]) {
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    const renamed = { ...note, text: 'Local' };
    const added = { ...note, text: 'Added' };
    disk.set(pins, JSON.stringify({ [tower]: [note], [source]: [note] }));
    full.add(pins);
    view.changePin(tower, pinTarget(view.pins(tower), 0), renamed);
    full.clear();
    other.changePin(source, pinTarget(other.pins(source), 0), null);
    view.setGathered(tower, 'stone', true);
    view.changePin(tower, null, added);
    assert.deepEqual(view.pins(tower), [renamed, added]);
    assert.deepEqual(view.pinsForTransfer(tower), [renamed, added]);
    assert.deepEqual(storedNotes(disk), { [tower]: [renamed, added] });
    assert.deepEqual(events, ['warn', 'clear']);
  }
});

test('a later move into a conflicted build survives the other window completing it', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const local = { ...note, text: 'Local' };
  const remote = { ...note, text: 'Remote' };
  const moved = { ...note, text: 'Other' };
  disk.set(pins, JSON.stringify({ [towerId]: [note], [firstId]: [moved] }));
  full.add(pins);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), local);
  full.clear();
  other.changePin(towerId, pinTarget(other.pins(towerId), 0), remote);
  assert.deepEqual(view.pins(towerId), [local]);
  view.move(firstId, towerId);
  assert.deepEqual(view.pins(towerId), [local, moved]);
  other.move(firstId, towerId);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(view.pins(towerId), [local, moved]);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  assert.deepEqual(storedNotes(disk), { [towerId]: [remote, moved] });
  assert.deepEqual(events, ['warn']);
});

for (const source of [towerId, firstId]) {
  test(`deleting every copy from ${source === firstId ? 'legacy' : 'house'} survives another window deleting either duplicate`, () => {
    const middle = { ...note, text: 'Middle' };
    for (const first of [0, 2]) {
      for (const concurrent of [0, 2]) {
        const { disk, full, open, events } = browser();
        const view = open();
        const other = open();
        disk.set(pins, identified({ [source]: [note, middle, note] }));
        full.add(pins);
        if (source === firstId) view.move(source, towerId);
        view.changePin(towerId, pinTarget(view.pins(towerId), first), null);
        view.changePin(towerId, pinTarget(view.pins(towerId), first === 0 ? 1 : 0), null);
        assert.deepEqual(view.pins(towerId), [middle]);
        full.clear();
        if (source === firstId) other.move(source, towerId);
        other.changePin(towerId, pinTarget(other.pins(towerId), concurrent), null);
        assert.deepEqual(view.pinsForTransfer(towerId), [middle]);
        view.setGathered(towerId, 'stone', true);
        assert.deepEqual(storedNotes(disk), { [towerId]: [middle] });
        assert.deepEqual(events, ['warn', 'clear']);
      }
    }
  });
}

test('deletions from two older records survive both moves completing in another window', () => {
  const middle = { ...note, text: 'Middle' };
  for (const order of [
    [firstId, secondId],
    [secondId, firstId],
  ]) {
    for (const remove of [null, 'first', 'last']) {
      const { disk, full, open, events } = browser();
      const view = open();
      const other = open();
      disk.set(pins, identified({ [firstId]: [note, middle], [secondId]: [note] }));
      full.add(pins);
      view.move(firstId, towerId);
      view.move(secondId, towerId);
      view.changePin(towerId, pinTarget(view.pins(towerId), 2), null);
      view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
      full.clear();
      for (const from of order) other.move(from, towerId);
      if (remove) {
        const notes = other.pins(towerId);
        const row = remove === 'first' ? 0 : notes.findLastIndex((pin) => pin.text === note.text);
        other.changePin(towerId, pinTarget(notes, row), null);
      }
      assert.deepEqual(view.pinsForTransfer(towerId), [middle]);
      view.setGathered(towerId, 'stone', true);
      assert.deepEqual(storedNotes(disk), { [towerId]: [middle] });
      assert.deepEqual(events, ['warn', 'clear']);
    }
  }
});

test('deleting just one moved copy in both windows leaves the other copy alone', () => {
  const { disk, full, open } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  disk.set(pins, identified({ [firstId]: [note, middle, note] }));
  full.add(pins);
  view.move(firstId, towerId);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
  full.clear();
  other.move(firstId, towerId);
  other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
  assert.deepEqual(view.pinsForTransfer(towerId), [middle, note]);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(storedNotes(disk), { [towerId]: [middle, note] });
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
        disk.set(pins, identified({ [towerId]: [note, middle], [firstId]: legacy }));
        full.add(pins);
        view.move(firstId, towerId);
        view.changePin(towerId, pinTarget(view.pins(towerId), local), null);
        full.clear();
        other.move(firstId, towerId);
        other.changePin(towerId, pinTarget(other.pins(towerId), remote), null);
        const expected = combined.filter((_, i) => i !== local && i !== remote);
        assert.deepEqual(view.pinsForTransfer(towerId), expected);
        view.setGathered(towerId, 'stone', true);
        assert.deepEqual(storedNotes(disk), { [towerId]: expected });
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
  disk.set(pins, identified({ [towerId]: [note, middle], [firstId]: [note, last] }));
  full.add(pins);
  view.move(firstId, towerId);
  view.changePin(towerId, pinTarget(view.pins(towerId), 2), edited);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
  full.clear();
  other.move(firstId, towerId);
  other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
  assert.deepEqual(view.pinsForTransfer(towerId), [middle, edited, last]);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(storedNotes(disk), { [towerId]: [middle, edited, last] });
});

test('an ambiguous deletion across two adjacent copies never consumes the survivor', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const last = { ...note, text: 'Last' };
  disk.set(pins, JSON.stringify({ [towerId]: [note], [firstId]: [note, last] }));
  full.add(pins);
  view.move(firstId, towerId);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
  full.clear();
  other.move(firstId, towerId);
  other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
  assert.deepEqual(view.pins(towerId), [note, last]);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(storedNotes(disk), { [towerId]: [note, last] });
  assert.deepEqual(events, ['warn']);
});

test('duplicate edits keep their occurrence when another window removes an unrelated earlier row', () => {
  const { disk, full, open } = browser();
  const view = open();
  const other = open();
  const first = { ...note, text: 'First' };
  const middle = { ...note, text: 'Middle' };
  const edited = { ...note, text: 'Last' };
  disk.set(pins, identified({ house: [first, note, middle, note] }));
  const target = pinTarget(view.pins('house'), 3);
  const otherTarget = pinTarget(other.pins('house'), 3);
  full.add(pins);
  view.changePin('house', target, edited);
  full.clear();
  other.changePin('house', first, null);
  assert.equal(pinIndex(other.pins('house'), otherTarget), 2);
  assert.deepEqual(view.pinsForTransfer('house'), [note, middle, edited]);
  view.setGathered('house', 'stone', true);
  assert.deepEqual(storedNotes(disk), { house: [note, middle, edited] });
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
    const display = () => shiftPins(view.pins(towerId), [3, 4, 5]);
    full.add(pins);
    if (action === 'moved') {
      disk.set(pins, JSON.stringify({ [firstId]: [note] }));
      view.move(firstId, towerId);
    } else view.changePin(towerId, null, { ...note });
    const draft = pinTarget(display(), 0);
    full.clear();
    other.changePin(towerId, null, { ...note });
    other.changePin(towerId, null, neighbor);
    assert.equal(pinIndex(display(), draft), 2);
    view.setGathered(towerId, 'stone', true);
    const index = pinIndex(display(), draft);
    assert.equal(index, 2);
    view.changePin(towerId, pinTarget(view.pins(towerId), index), edited);
    assert.deepEqual(other.pins(towerId), [note, neighbor, edited]);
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
      disk.set(pins, identified({ [firstId]: first, [secondId]: second }));
      full.add(pins);
      view.move(firstId, towerId);
      view.changePin(towerId, pinTarget(view.pins(towerId), 0), after);
      full.clear();
      other.move(reverse ? secondId : firstId, towerId);
      other.move(reverse ? firstId : secondId, towerId);
      const updated = after ? [after, first[1]] : [first[1]];
      const tower = reverse ? [...second, ...updated] : [...updated, ...second];
      assert.deepEqual(view.pinsForTransfer(towerId), tower);
      view.setGathered(towerId, 'stone', true);
      assert.deepEqual(storedNotes(disk), { [towerId]: tower });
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
        disk.set(pins, JSON.stringify({ [firstId]: first, [secondId]: second }));
        full.add(pins);
        view.move(firstId, towerId);
        if (moveBoth) view.move(secondId, towerId);
        view.changePin(towerId, pinTarget(view.pins(towerId), 1), after);
        const local = first.toSpliced(1, 1, ...(after ? [after] : []));
        if (moveBoth) local.push(...second);
        assert.deepEqual(view.pins(towerId), local);
        full.clear();
        other.move(reverse ? secondId : firstId, towerId);
        other.move(reverse ? firstId : secondId, towerId);
        const tower = reverse ? [...second, ...first] : [...first, ...second];
        assert.deepEqual(view.pinsForTransfer(towerId), []);
        view.setGathered(towerId, 'stone', true);
        assert.deepEqual(storedNotes(disk), { [towerId]: tower });
        assert.deepEqual(other.gathered(towerId), new Set(['stone']));
        view.changePin(towerId, null, added);
        view.changePin(farmId, null, added);
        assert.deepEqual(storedNotes(disk), { [towerId]: tower, [farmId]: [added] });
        assert.deepEqual(view.pins(towerId), [...local, added]);
        assert.deepEqual(view.pinsForTransfer(farmId), [added]);
        storage.blocked = true;
        assert.deepEqual(view.pinsForTransfer(towerId), []);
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
  disk.set(pins, JSON.stringify({ [firstId]: [note], [secondId]: second }));
  full.add(pins);
  view.move(firstId, towerId);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), edited);
  full.clear();
  other.move(secondId, towerId);
  other.move(firstId, towerId);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(view.pins(towerId), [edited]);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  assert.deepEqual(storedNotes(disk), { [towerId]: [...second, note] });
  assert.deepEqual(events, ['warn']);
});

test('a deletion cannot consume the replacement from a move made only in the other window', () => {
  const saved = { ...note, text: 'Unique A' };
  for (const legacy of [[note], [note, { ...note, text: 'Unique B' }]]) {
    for (const identifiable of [false, true]) {
      const { disk, full, open, events } = browser();
      const view = open();
      const other = open();
      disk.set(pins, (identifiable ? identified : JSON.stringify)({ [towerId]: [note, saved], [firstId]: legacy }));
      full.add(pins);
      view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
      full.clear();
      other.move(firstId, towerId);
      other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
      const tower = [saved, ...legacy];
      assert.deepEqual(view.pinsForTransfer(towerId), identifiable ? tower : []);
      view.setGathered(towerId, 'stone', true);
      assert.deepEqual(view.pins(towerId), identifiable ? tower : [saved]);
      assert.deepEqual(storedNotes(disk), { [towerId]: tower });
      assert.deepEqual(events, identifiable ? ['warn', 'clear'] : ['warn']);
    }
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
      disk.set(pins, identified({ [firstId]: [start, unique], [secondId]: farm }));
      full.add(pins);
      view.move(firstId, towerId);
      view.changePin(towerId, pinTarget(view.pins(towerId), 1), after);
      full.clear();
      other.move(firstId, towerId);
      other.move(secondId, farmId);
      if (removeStart) other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
      const tower = removeStart ? [] : [start];
      if (after) tower.push(after);
      assert.deepEqual(view.pinsForTransfer(towerId), tower);
      view.setGathered(towerId, 'stone', true);
      assert.deepEqual(storedNotes(disk), tower.length ? { [towerId]: tower, [farmId]: farm } : { [farmId]: farm });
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
  disk.set(pins, identified({ [towerId]: [note, saved], [firstId]: first, [secondId]: second }));
  full.add(pins);
  view.move(firstId, towerId);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
  full.clear();
  other.move(firstId, towerId);
  other.move(secondId, farmId);
  other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
  assert.deepEqual(view.pinsForTransfer(towerId), [saved, ...first]);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(storedNotes(disk), { [towerId]: [saved, ...first], [farmId]: second });
});

test('a deletion from a pending move cannot consume a duplicate when another window moves the source elsewhere', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Other' };
  disk.set(pins, JSON.stringify({ [firstId]: [note] }));
  full.add(pins);
  view.move(firstId, towerId);
  const moved = pinTarget(view.pins(towerId), 0);
  view.changePin(towerId, moved, null);
  full.clear();
  other.changePin(towerId, null, { ...note });
  other.changePin(towerId, null, neighbor);
  other.move(firstId, farmId);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  view.setGathered(towerId, 'stone', true);
  assert.equal(pinIndex(view.pins(towerId), moved), -1);
  assert.deepEqual(storedNotes(disk), { [towerId]: [note, neighbor], [farmId]: [note] });
  assert.deepEqual(events, ['warn']);
});

test('deleting a moved duplicate during blocked reads survives the same move in another window', () => {
  const { disk, full, storage, open, events } = browser();
  const view = open();
  const other = open();
  const middle = { ...note, text: 'Middle' };
  disk.set(pins, identified({ [towerId]: [note, middle], [firstId]: [note] }));
  full.add(pins);
  view.move(firstId, towerId);
  const moved = pinTarget(view.pins(towerId), 2);
  full.clear();
  other.move(firstId, towerId);
  storage.blocked = true;
  view.changePin(towerId, moved, null);
  assert.deepEqual(view.pins(towerId), [note, middle]);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  storage.blocked = false;
  assert.deepEqual(view.pinsForTransfer(towerId), [note, middle]);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(storedNotes(disk), { [towerId]: [note, middle] });
  assert.deepEqual(events, ['warn', 'clear']);
});

test('deleting both copies in either order stays deleted when the legacy note moves elsewhere', () => {
  for (const first of [0, 1]) {
    const { disk, full, open } = browser();
    const view = open();
    const other = open();
    disk.set(pins, identified({ [towerId]: [note], [firstId]: [note] }));
    full.add(pins);
    view.move(firstId, towerId);
    view.changePin(towerId, pinTarget(view.pins(towerId), first), null);
    view.changePin(towerId, pinTarget(view.pins(towerId), 0), null);
    full.clear();
    other.move(firstId, farmId);
    assert.deepEqual(view.pinsForTransfer(towerId), []);
    view.setGathered(towerId, 'stone', true);
    assert.deepEqual(storedNotes(disk), { [farmId]: [note] });
  }
});

test('a saved duplicate is editable by ID when another window takes the pending move elsewhere', () => {
  for (const legacy of [false, true]) {
    for (const after of [null, { ...note, text: 'Edited' }]) {
      const { disk, full, open } = browser();
      const view = open();
      const other = open();
      const middle = { ...note, text: 'Middle' };
      disk.set(pins, (legacy ? JSON.stringify : identified)({ [towerId]: [note, middle], [firstId]: [note] }));
      full.add(pins);
      view.move(firstId, towerId);
      const saved = pinTarget(view.pins(towerId), 0);
      view.changePin(towerId, saved, after);
      full.clear();
      other.move(firstId, farmId);
      const house = after ? [after, middle] : [middle];
      assert.deepEqual(view.pinsForTransfer(towerId), legacy ? [] : house);
      view.setGathered(towerId, 'stone', true);
      assert.deepEqual(storedNotes(disk), { [towerId]: legacy ? [note, middle] : house, [farmId]: [note] });
      assert.deepEqual(view.pins(towerId), legacy ? [...house, note] : house);
    }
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
    disk.set(pins, JSON.stringify({ [firstId]: [note] }));
    disk.set(ticks, JSON.stringify({ [firstId]: ['oak', 'glass'] }));
    if (blocked) {
      full.add(pins);
      full.add(ticks);
    }
    view.setGathered(towerId, 'oak', true);
    view.setGathered(towerId, 'oak', false);
    view.changePin(towerId, null, local);
    view.move(firstId, towerId);
    assert.deepEqual(view.pins(towerId), [local, note]);
    assert.deepEqual([...view.gathered(towerId)], ['oak', 'glass']);
    view.setGathered(towerId, 'glass', false);
    full.clear();
    view.setGathered(towerId, 'stone', true);
    assert.deepEqual(JSON.parse(disk.get(ticks)), { [towerId]: ['oak', 'stone'] });
    assert.deepEqual(storedNotes(disk), { [towerId]: [local, note] });
  }
});

test('ticks keep their edit order when another window completes a pending move', () => {
  for (const destination of [towerId, farmId]) {
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    disk.set(ticks, JSON.stringify({ [towerId]: ['oak'], [firstId]: ['oak', 'ash'] }));
    full.add(ticks);
    view.setGathered(towerId, 'oak', false);
    view.move(firstId, towerId);
    assert.deepEqual(view.gathered(towerId), new Set(['oak', 'ash']));
    full.clear();
    other.move(firstId, destination);
    const expected = destination === towerId ? ['oak', 'ash'] : [];
    assert.deepEqual(view.gathered(towerId), new Set(expected));
    view.setGathered(towerId, 'ash', false);
    assert.deepEqual([...other.gathered(towerId)], expected.slice(0, 1));
    if (destination === farmId) assert.deepEqual([...other.gathered(farmId)], ['oak', 'ash']);
    assert.deepEqual(events, ['warn', 'clear']);
  }
});

test('a completed move retires earlier unticks even when another moved tick changes later', () => {
  for (const later of ['birch', 'oak']) {
    const { disk, full, open, events } = browser();
    const view = open();
    const other = open();
    disk.set(ticks, JSON.stringify({ [towerId]: ['oak'], [firstId]: ['oak', 'birch'] }));
    full.add(ticks);
    view.setGathered(towerId, 'oak', false);
    view.setGathered(towerId, 'glass', true);
    view.move(firstId, towerId);
    full.clear();
    other.move(firstId, towerId);
    assert.deepEqual(view.gathered(towerId), new Set(['oak', 'birch', 'glass']));
    other.setGathered(towerId, later, false);
    view.setGathered(towerId, 'stone', true);
    const expected = new Set(['oak', 'birch', 'glass', 'stone']);
    expected.delete(later);
    assert.deepEqual(open().gathered(towerId), expected);
    assert.deepEqual(events, ['warn', 'clear']);
  }
});

test('moving older records retries only failed writes and preserves later edits in both windows', () => {
  const { disk, full, events, storage, open } = browser();
  const view = open();
  const other = open();
  const neighbor = { ...note, text: 'Other' };
  const edited = { ...note, text: 'Edited' };
  disk.set(pins, JSON.stringify({ [firstId]: [note] }));
  disk.set(ticks, JSON.stringify({ [firstId]: ['wood'], [towerId]: ['stone'] }));
  full.add(pins);
  view.move(firstId, towerId);
  assert.deepEqual(view.pins(firstId), []);
  assert.deepEqual(view.pins(towerId), [note]);
  assert.deepEqual(other.pins(firstId), [note]);
  assert.deepEqual(JSON.parse(disk.get(ticks)), { [towerId]: ['stone', 'wood'] });
  storage.blocked = true;
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), edited);
  storage.blocked = false;
  full.clear();
  other.changePin(towerId, null, neighbor);
  view.setGathered(towerId, 'wood', false);
  assert.deepEqual(storedNotes(disk), { [towerId]: [neighbor, edited] });
  assert.deepEqual(JSON.parse(disk.get(ticks)), { [towerId]: ['stone'] });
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
  assert.deepEqual(storedNotes(disk), {});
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
  assert.equal(view.hasReadTicks(), true);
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
test('only written records acquire stable local IDs, and transfers contain no metadata', () => {
  const { disk, storage, open } = browser();
  const view = open();
  const old = { ...note, privateField: 'local only' };
  const seed = JSON.stringify({ [firstId]: [old], untouched: [note] });
  disk.set(pins, seed);
  assert.deepEqual(view.pinsForTransfer(firstId), [note]);
  assert.equal(disk.get(pins), seed);
  view.changePin(firstId, null, note);
  const saved = JSON.parse(disk.get(pins));
  assert.deepEqual(saved.untouched, [note]);
  const ids = saved[firstId].map((row) => row.localId);
  for (const id of ids) assert.match(id, /^[a-f0-9]{32}$/);
  assert.notEqual(ids[0], ids[1]);
  view.move(firstId, towerId);
  const edit = { ...note, text: 'Edited' };
  view.changePin(towerId, pinTarget(view.pins(towerId), 1), edit);
  assert.deepEqual(
    JSON.parse(disk.get(pins))[towerId].map((row) => row.localId),
    ids,
  );
  assert.deepEqual(view.pinsForTransfer(towerId), [note, edit]);
  storage.blocked = true;
  view.changePin(towerId, pinTarget(view.pins(towerId), 1), note);
  assert.deepEqual(view.pinsForTransfer(towerId), [note]);
  storage.blocked = false;
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(
    JSON.parse(disk.get(pins))[towerId].map((row) => row.localId),
    ids,
  );
});

for (const after of [null, { ...note, text: 'Local' }]) {
  const action = after ? 'rename' : 'delete';
  test(`a pending ${action} and a stale click never follow the text to a replacement`, () => {
    for (const id of [towerId, 'placement:house']) {
      const { full, open, events } = browser();
      const view = open();
      const other = open();
      const distinct = { at: [4, 5, 6], text: 'D' };
      const remote = { ...note, text: 'Remote' };
      view.changePin(id, null, note);
      view.changePin(id, null, distinct);
      const stale = open();
      const original = pinTarget(stale.pins(id), 0);
      full.add(pins);
      view.changePin(id, pinTarget(view.pins(id), 0), after);
      full.clear();
      other.changePin(id, pinTarget(other.pins(id), 0), remote);
      other.changePin(id, null, note);
      assert.equal(pinIndex(stale.pins(id), original), -1);
      assert.deepEqual(view.pinsForTransfer(id), []);
      view.setGathered(id, 'stone', true);
      assert.deepEqual(open().pins(id), [remote, distinct, note]);
      assert.deepEqual(view.pins(id), after ? [after, distinct] : [distinct]);
      assert.deepEqual(events, ['warn']);
    }
  });

  test(`a ${action} cannot consume a moved duplicate when a namesake gets a copy`, () => {
    for (const legacy of [false, true]) {
      const { disk, full, open, events } = browser();
      const view = open();
      const other = open();
      const middle = { ...note, text: 'Middle' };
      if (legacy) disk.set(pins, JSON.stringify({ [towerId]: [note, middle], [firstId]: [note] }));
      else {
        view.changePin(towerId, null, note);
        view.changePin(towerId, null, middle);
        view.changePin(firstId, null, note);
      }
      const stale = open();
      const target = pinTarget(stale.pins(towerId), 0);
      full.add(pins);
      view.changePin(towerId, pinTarget(view.pins(towerId), 0), after);
      full.clear();
      other.move(firstId, towerId);
      other.changePin(towerId, pinTarget(other.pins(towerId), 0), null);
      other.changePin(farmId, null, note);
      assert.equal(pinIndex(stale.pins(towerId), target), -1);
      const disputed = legacy || !!after;
      assert.deepEqual(view.pinsForTransfer(towerId), disputed ? [] : [middle, note]);
      view.setGathered(towerId, 'stone', true);
      assert.deepEqual(open().pins(towerId), [middle, note]);
      assert.deepEqual(open().pins(farmId), [note]);
      assert.deepEqual(events, disputed ? ['warn'] : ['warn', 'clear']);
    }
  });
}

test('older writers dropping IDs and duplicate or changed IDs invalidate pending targets', () => {
  for (const kind of ['missing', 'duplicate', 'changed', 'malformed']) {
    const { disk, full, open, events } = browser();
    const view = open();
    const edit = { ...note, text: 'Local' };
    view.changePin(towerId, null, note);
    const before = pinTarget(view.pins(towerId), 0);
    full.add(pins);
    view.changePin(towerId, before, edit);
    full.clear();
    const data = JSON.parse(disk.get(pins));
    const [row] = data[towerId];
    if (kind === 'duplicate') data[towerId].push({ ...row, text: 'Other' });
    if (kind === 'missing') delete row.localId;
    if (kind === 'malformed') row.localId = 1;
    if (kind === 'changed') row.text = 'Other';
    disk.set(pins, JSON.stringify(data));
    view.changePin(farmId, null, note);
    assert.deepEqual(view.pinsForTransfer(towerId), []);
    assert.deepEqual(view.pins(towerId), [edit]);
    assert.deepEqual(JSON.parse(disk.get(pins))[towerId], data[towerId]);
    assert.deepEqual(open().pins(farmId), [note]);
    assert.deepEqual(events, ['warn']);
  }
});

test('a partial tick gain on a different fingerprint cannot undo the requested move', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const other = open();
  disk.set(ticks, JSON.stringify({ [towerId]: ['oak', 'birch'], [firstId]: ['oak', 'birch'] }));
  full.add(ticks);
  view.setGathered(towerId, 'oak', false);
  view.move(firstId, towerId);
  full.clear();
  other.move(firstId, towerId);
  other.setGathered(farmId, 'oak', true);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(open().gathered(towerId), new Set(['oak', 'birch', 'stone']));
  assert.deepEqual(open().gathered(farmId), new Set(['oak']));
  assert.deepEqual(events, ['warn', 'clear']);
});

test('an old writer can replace a legacy note without changing its visible list', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  const local = { ...note, text: 'Local' };
  disk.set(pins, JSON.stringify({ [towerId]: [note], [firstId]: [note] }));
  const stale = open();
  const target = pinTarget(stale.pins(towerId), 0);
  full.add(pins);
  view.changePin(towerId, pinTarget(view.pins(towerId), 0), local);
  full.clear();
  disk.set(pins, JSON.stringify({ [towerId]: [note], [farmId]: [note] }));
  assert.equal(pinIndex(stale.pins(towerId), target), -1);
  view.setGathered(towerId, 'stone', true);
  assert.deepEqual(view.pins(towerId), [local]);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  assert.deepEqual(JSON.parse(disk.get(pins)), { [towerId]: [note], [farmId]: [note] });
  assert.deepEqual(events, ['warn']);
});

test('a vanished unidentified move stays local while independent actions save', () => {
  const { disk, full, open, events } = browser();
  const view = open();
  disk.set(pins, JSON.stringify({ [firstId]: [note] }));
  full.add(pins);
  view.move(firstId, towerId);
  full.clear();
  disk.set(pins, '{}');
  view.changePin(farmId, null, note);
  assert.deepEqual(view.pins(towerId), [note]);
  assert.deepEqual(view.pinsForTransfer(towerId), []);
  assert.deepEqual(storedNotes(disk), { [farmId]: [note] });
  assert.deepEqual(events, ['warn']);
});

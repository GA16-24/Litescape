// node --test web-dev/shares.test.mjs — which shares a new share would merge with, as the server decides it, and
// which shares the sidebar groups as the same build at the same spot.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  byOwner,
  editedPin,
  groupShares,
  mergesWith,
  ownerLabel,
  primary,
  requestRows,
  suggestionCount,
} from '../src/client/resources/web/shares.js';

const share = (name, origin, size) => ({ name, origin, size });
const names = (l) => l.map((s) => s.name);

test('no overlap, no merge', () => {
  assert.deepEqual(mergesWith([[0, 0, 0, 3, 3, 3]], [share('far', [10, 0, 0], [2, 2, 2])]), []);
});

test('touching a corner block counts, the next block over does not', () => {
  assert.deepEqual(names(mergesWith([[0, 0, 0, 3, 3, 3]], [share('corner', [3, 3, 3], [2, 2, 2])])), ['corner']);
  assert.deepEqual(mergesWith([[0, 0, 0, 3, 3, 3]], [share('next', [4, 0, 0], [2, 2, 2])]), []);
});

test('a share the joint box reaches merges too, whatever order they come in', () => {
  // "b" touches neither the new box nor "a", only the box the two make together.
  const shares = [share('b', [0, 5, 0], [1, 1, 1]), share('a', [2, 0, 0], [2, 6, 1])];
  assert.deepEqual(names(mergesWith([[0, 0, 0, 2, 0, 0]], shares)).sort(), ['a', 'b']);
});

test('a region with its corners reversed still counts', () => {
  assert.deepEqual(names(mergesWith([[10, 0, 0, 0, 0, 0]], [share('inside', [5, 0, 0], [2, 1, 1])])), ['inside']);
});

test('the box is the union of every region', () => {
  const shares = [share('between', [5, 0, 0], [1, 1, 1])];
  assert.deepEqual(
    names(
      mergesWith(
        [
          [0, 0, 0, 1, 1, 1],
          [9, 0, 0, 10, 1, 1],
        ],
        shares,
      ),
    ),
    ['between'],
  );
});

const copy = (id, ownerName, more = {}) => ({
  id,
  ownerName,
  name: 'Cottage',
  dim: 'minecraft:overworld',
  origin: [31, -63, 1],
  size: [20, 14, 19],
  hash: 'c0ffee',
  updated: 100,
  answer: 'accepted',
  ...more,
});
const ids = (groups) => groups.map((g) => g.map((s) => s.id).sort()).sort();

test('the same build at the same spot groups, whatever the names and however many share it', () => {
  const list = [
    copy('you', 'Kestrel', { mine: true, name: 'My cottage' }),
    copy('alice', 'Alice_Mines', { updated: 50 }),
    copy('bob', 'bob', { answer: 'pending', updated: 10 }),
    copy('carol', 'carol', { answer: 'denied' }),
    copy('dave', 'dave', { updated: 5 }),
    copy('moved', 'eve', { origin: [32, -63, 1] }),
    copy('nether', 'eve', { dim: 'minecraft:the_nether' }),
    copy('bigger', 'eve', { size: [21, 14, 19] }),
    copy('other blocks', 'eve', { hash: 'beef' }),
    copy('old server', 'eve', { hash: undefined }),
    copy('old server too', 'eve', { hash: undefined }),
  ];
  const want = [
    ['alice', 'bob', 'carol', 'dave', 'you'],
    ['bigger'],
    ['moved'],
    ['nether'],
    ['old server'],
    ['old server too'],
    ['other blocks'],
  ];
  assert.deepEqual(ids(groupShares(list)), want);
  assert.deepEqual(ids(groupShares([...list].reverse())), want, 'the groups do not depend on the order of the list');
});

test('group counts include suggestions on other copies and pending share requests visible to an operator', () => {
  const mine = copy('you', 'Kestrel', { mine: true, suggestions: [{ id: 'x' }] });
  const pending = copy('bob', 'Bob', { answer: 'pending', manage: true, suggestions: [{ id: 'y' }, { id: 'z' }] });
  const [group] = groupShares([mine, pending, copy('other', 'Other')]);
  assert.equal(suggestionCount(group), 3);
  assert.deepEqual(
    group.map((s) => suggestionCount([s])),
    [1, 2, 0],
  );
  assert.equal(suggestionCount(requestRows([pending], false, null).visible), 2);
});

test('only a visible share request takes the current marker from its group', () => {
  const pending = ['a', 'b', 'c', 'd', 'e'].map((id) => copy(id, id, { answer: 'pending' }));
  const selected = { type: 'shared', id: 'd' };
  const folded = requestRows(pending, false, selected);
  assert.deepEqual(folded.visible, pending.slice(0, 3));
  assert.equal(folded.current, false);
  assert.equal(requestRows(pending, true, selected).current, true);
  assert.equal(requestRows(pending.slice(0, 4), false, selected).current, true);
  assert.equal(requestRows(pending, false, { type: 'shared', id: 'a' }).current, true);
  assert.equal(requestRows(pending, true, { type: 'placement', id: 'd' }).current, false);
});

test('the row opens yours, else the oldest you accepted, else the oldest', () => {
  const g = [
    copy('alice', 'Alice_Mines', { updated: 50 }),
    copy('bob', 'bob', { answer: 'pending', updated: 10 }),
    copy('dave', 'dave', { updated: 20 }),
  ];
  for (const order of [g, [...g].reverse()]) {
    assert.equal(primary([...order, copy('you', 'Kestrel', { mine: true, updated: 999 })]).id, 'you');
    assert.equal(primary(order).id, 'dave');
    assert.equal(primary(order.filter((s) => s.id !== 'dave')).id, 'alice');
  }
  assert.equal(
    primary([copy('a', 'a', { answer: 'pending', updated: 9 }), copy('b', 'b', { answer: 'denied', updated: 3 })]).id,
    'b',
  );
  // An answer on its way to the server counts before the list shows it.
  const sent = (s) => (s.id === 'bob' ? 'accepted' : s.answer);
  assert.equal(
    primary([copy('bob', 'bob', { answer: 'pending', updated: 10 }), copy('x', 'x', { answer: 'pending' })], sent).id,
    'bob',
  );
});

test('owners: you first, two names, then +n; a group of two names both; one left is just that one', () => {
  const names = (g) => byOwner(g).map((s) => (s.mine ? 'You' : s.ownerName));
  const five = [
    copy('d', 'dave'),
    copy('b', 'bob'),
    copy('y', 'Kestrel', { mine: true }),
    copy('a', 'Alice_Mines'),
    copy('c', 'carol'),
  ];
  assert.deepEqual(names(five), ['You', 'Alice_Mines', 'bob', 'carol', 'dave']);
  assert.equal(ownerLabel(names(five)), 'You, Alice_Mines +3');
  assert.equal(ownerLabel(names(five.slice(0, 2))), 'bob, dave');
  assert.equal(ownerLabel(names(five.slice(0, 1))), 'dave');
  assert.equal(
    ownerLabel(names([copy('a', 'Alice_Mines'), copy('b', 'bob'), copy('c', 'carol')])),
    'Alice_Mines, bob +1',
  );
});

test('a share that changes leaves its group, and a group of one is a plain share again', () => {
  const g = [copy('alice', 'Alice_Mines'), copy('bob', 'bob')];
  assert.deepEqual(ids(groupShares(g)), [['alice', 'bob']]);
  assert.deepEqual(ids(groupShares([g[0], { ...g[1], hash: 'updated' }])), [['alice'], ['bob']]);
  assert.deepEqual(ids(groupShares([g[0]])), [['alice']]);
});

test("an edited note is found again after someone else's changes", () => {
  const [one, two, three] = ['one', 'two', 'three'].map((text, i) => ({ at: [i, 1, 1], text }));
  const draft = { at: [1, 1, 1], was: 'two' };
  assert.equal(editedPin([one, two, three], draft), 1);
  assert.equal(editedPin([two, three], draft), 0); // the first was removed
  assert.equal(editedPin([one, { at: [1, 1, 1], text: 'other' }, two], draft), 2); // two notes on its block
  assert.equal(editedPin([one, { ...two, text: 'changed' }], draft), 1); // someone else edited it too
  assert.equal(editedPin([one, three], draft), -1); // it was removed
});

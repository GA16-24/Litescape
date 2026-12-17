// node --test web-dev/notify.test.mjs — each event gets one notification, and a hidden page polls only when it has to.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  claim,
  clip,
  doneEvent,
  messages,
  recordProgress,
  SLOW,
  shareEvents,
  statusPoll,
} from '../src/client/resources/web/notify.js';

const isPending = (s) => s.answer === 'pending';
const share = (id, answer, updated = 1, more = {}) => ({
  id,
  name: `Build ${id}`,
  ownerName: 'Alice',
  answer,
  updated,
  ...more,
});
const t = (key, vars = {}) => key.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
/** One poll: what it would notify about. */
const poll = (told, shares, quiet = false, now = 1000) =>
  claim(told, shareEvents('srv', shares, isPending), now, quiet);

test('what was there when the page loaded is only recorded', () => {
  const told = {};
  assert.deepEqual(poll(told, [share('a', 'pending'), share('b', 'accepted')], true), []);
  assert.deepEqual(poll(told, [share('a', 'pending'), share('b', 'accepted')]), []);
});

test('a new request is told once, also after a reload (a quiet pass) and in a second page sharing the record', () => {
  const told = {};
  poll(told, [], true);
  const fresh = poll(told, [share('a', 'pending')]);
  assert.deepEqual(
    fresh.map((e) => e.key),
    ['request:srv:a'],
  );
  assert.deepEqual(poll(told, [share('a', 'pending')]), []);
  assert.deepEqual(poll(told, [share('a', 'pending')], true), []); // reloaded
  assert.deepEqual(poll({ ...told }, [share('a', 'pending')]), []); // another window, same storage
});

test('an update to an accepted share is told, accepting a request is not an update', () => {
  const told = {};
  poll(told, [share('a', 'pending', 1)], true);
  assert.deepEqual(poll(told, [share('a', 'accepted', 1)]), []);
  assert.deepEqual(
    poll(told, [share('a', 'accepted', 2)]).map((e) => e.kind),
    ['update'],
  );
  assert.deepEqual(poll(told, [share('a', 'accepted', 2)]), []);
  assert.deepEqual(poll(told, [share('a', 'denied', 3)]), []); // turned down: none of your business
});

test('your own shares never notify', () => {
  const told = {};
  poll(told, [], true);
  assert.deepEqual(poll(told, [share('m', 'pending', 1, { mine: true })]), []);
});

test('ten requests at once make one summary', () => {
  const told = {};
  poll(told, [], true);
  const list = Array.from({ length: 10 }, (_, i) => share(`r${i}`, 'pending'));
  const m = messages(poll(told, list), t);
  assert.equal(m.length, 1);
  assert.equal(m[0].title, 'New share requests');
  assert.ok(m[0].body.startsWith('Build r0, Build r1'));
  assert.ok([...m[0].body].length <= 120);
  assert.equal(m[0].open, 'shared:r0');
  assert.equal(m[0].server, 'srv'); // a click opens it on the server it came from
});

test('one request says who and which build, kept short and on one line', () => {
  const long = share('x', 'pending', 1, { name: `Iron\nfarm ${'x'.repeat(80)}`, ownerName: 'Alice_Mines' });
  const [m] = messages([{ kind: 'request', key: 'k', share: long, tell: true }], t);
  assert.equal(m.title, 'Alice_Mines wants to share a schematic with you');
  assert.ok(m.body.startsWith('Iron farm x') && m.body.endsWith('…') && [...m.body].length === 32);
  assert.equal(clip('a  b\tc'), 'a b c');
  assert.equal(clip('<b>&</b>'), '<b>&</b>'); // plain text: shown as typed, never as markup
});

test('100% is told once: not when the view opens finished, not again after a dip', () => {
  const told = {};
  const done = (before, pct) => claim(told, doneEvent('srv', 'placement:p', 'Cottage', before, pct), 1000, false);
  assert.deepEqual(done(undefined, 1), []); // opened at 100%
  const told2 = {};
  const done2 = (before, pct) => claim(told2, doneEvent('srv', 'placement:p', 'Cottage', before, pct), 1000, false);
  assert.deepEqual(done2(undefined, 0.5), []);
  assert.deepEqual(
    done2(0.99, 1).map((e) => e.key),
    ['done:srv:placement:p'],
  );
  assert.deepEqual(done2(1, 1), []);
  assert.deepEqual(done2(1, 0.98), []);
  assert.deepEqual(done2(0.98, 1), []); // came back to 100%
  const [m] = messages(doneEvent('srv', 'placement:p', 'Cottage', 0.5, 1), t);
  assert.deepEqual([m.title, m.body, m.open], ['Build finished', 'Cottage', 'placement:p']);
});

test('a completed suggestion preview leaves the real build’s progress and completion notification alone', () => {
  const progress = new Map(),
    told = {};
  const update = (pct, preview) =>
    claim(told, recordProgress(progress, 'srv', 'shared:s', 'Cottage', pct, preview), 1000, false);
  assert.deepEqual(update(0.75, null), []);
  assert.deepEqual(update(1, { id: 'suggestion' }), []);
  assert.equal(progress.get('shared:s'), 0.75);
  assert.deepEqual(
    update(1, null).map((e) => e.key),
    ['done:srv:shared:s'],
  );
});

test('records stay while seen, and a claim for one kind keeps the others', () => {
  const day = 86400e3;
  const told = {};
  poll(told, [share('a', 'accepted', 5)], true, 0);
  poll(told, [share('a', 'accepted', 5)], false, 20 * day); // still in the list
  // a finished-build claim, which lists no shares, mustn't drop the share's record
  claim(told, doneEvent('srv', 'placement:p', 'Cottage', 0.5, 1), 40 * day, false);
  assert.deepEqual(poll(told, [share('a', 'accepted', 5)], false, 45 * day), []);
  // unseen for 30 days: forgotten
  claim(told, [], 76 * day, false);
  assert.deepEqual(Object.keys(told), []);
});

test("an operator's private share that opens up is still a request", () => {
  const told = {};
  const ops = (s) => s.answer === 'pending' && s.access !== 'private';
  claim(told, shareEvents('srv', [share('p', 'pending', 1, { access: 'private' })], ops), 0, true);
  assert.deepEqual(
    claim(told, shareEvents('srv', [share('p', 'pending', 1, { access: 'everyone' })], ops), 1, false).map(
      (e) => e.kind,
    ),
    ['request'],
  );
});

test('a visible page polls in full; a hidden one only for counts, slowly, and only while watching for 100%', () => {
  assert.equal(statusPoll({ hidden: false, watch: false, now: 0, last: 0 }), 'full');
  assert.equal(statusPoll({ hidden: true, watch: false, now: 1e9, last: 0 }), 'wait');
  assert.equal(statusPoll({ hidden: true, watch: true, now: SLOW - 1, last: 0 }), 'wait');
  assert.equal(statusPoll({ hidden: true, watch: true, now: SLOW, last: 0 }), 'counts');
});

// Run with: node --test web-dev/hash.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashOf, showHash } from '../src/client/resources/web/hash.js';

/** A stand-in for the page's location and history: a list of entries and the index of the current one. */
function browser(hash = '') {
  const b = { entries: [hash], at: 0 };
  b.location = {
    pathname: '',
    search: '',
    get hash() {
      return b.entries[b.at];
    },
  };
  b.history = {
    pushState: (_s, _t, h) => {
      b.entries.splice(b.at + 1, Infinity, h);
      b.at++;
    },
    replaceState: (_s, _t, h) => {
      b.entries[b.at] = h;
    },
  };
  return b;
}

test('a view names its type and id', () => {
  assert.equal(hashOf({ type: 'shared', id: 'abc' }), '#/shared/abc');
  assert.equal(hashOf({ type: 'selection' }), '#/selection');
});

test("a BuildPrint placement's id stays one part of the hash, the way the browser keeps it", () => {
  const id = 'buildprint:minecraft:overworld/My Farm@[10, 64, -20]#2';
  const hash = hashOf({ type: 'placement', id });
  assert.equal(hash.split('/').length, 3);
  assert.equal(new URL(`http://x/${hash}`).hash, hash); // so the same view's hash matches and adds no entry
  assert.equal(decodeURIComponent(hash.split('/')[2]), id);
});

test('the first view replaces the empty entry, and each picked view adds one', () => {
  const b = browser();
  showHash('#/shared/a', false, b);
  showHash('#/shared/b', true, b);
  showHash('#/shared/c', true, b);
  assert.deepEqual(b.entries, ['#/shared/a', '#/shared/b', '#/shared/c']);
});

test('picking the open view again adds no entry', () => {
  const b = browser('#/shared/a');
  showHash('#/shared/a', true, b);
  assert.deepEqual(b.entries, ['#/shared/a']);
});

test("a view the player didn't pick replaces the current entry", () => {
  const b = browser('#/shared/a');
  showHash('#/shared/b', true, b);
  showHash('#/placement/p', false, b);
  assert.deepEqual(b.entries, ['#/shared/a', '#/placement/p']);
});

test('picking a view after going back drops the entries ahead, like a browser', () => {
  const b = browser('#/shared/a');
  showHash('#/shared/b', true, b);
  b.at = 0; // Back
  showHash('#/shared/c', true, b);
  assert.deepEqual(b.entries, ['#/shared/a', '#/shared/c']);
});

test('after a server switch clears the hash, the first view replaces that entry', () => {
  const b = browser('#/shared/a');
  b.history.replaceState(null, '', '');
  showHash('#/shared/x', true, b);
  assert.deepEqual(b.entries, ['#/shared/x']);
});

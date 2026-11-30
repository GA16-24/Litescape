// node --test web-dev/names.test.mjs — checks the display names made from block ids.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pretty } from '../src/client/resources/web/names.js';

test('an id becomes title-case words', () => {
  assert.equal(pretty('minecraft:oak_log'), 'Oak Log');
  assert.equal(pretty('stone'), 'Stone'); // a bare path, as the farm menus pass
});

test('empty words between underscores are skipped', () => {
  assert.equal(pretty('examplemod:copper_pipe_'), 'Copper Pipe');
  assert.equal(pretty('examplemod:foo__bar'), 'Foo Bar');
  assert.equal(pretty('examplemod:_pipe'), 'Pipe');
});

test('an id with no words keeps the id as its name', () => {
  assert.equal(pretty('examplemod:_'), 'examplemod:_');
});

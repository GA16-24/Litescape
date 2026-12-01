// node --test web-dev/names.test.mjs — checks the display names made from block ids.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entityItems, pageTitle, pretty } from '../src/client/resources/web/names.js';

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

test('the title names the open view, then the app', () => {
  assert.equal(pageTitle('Main base', 0), 'Main base · Litescape');
  assert.equal(pageTitle(undefined, 0), 'Litescape'); // no view open, or it went away
  assert.equal(pageTitle('', 0), 'Litescape');
});

test('waiting share requests come first, in brackets', () => {
  assert.equal(pageTitle('Main base', 2), '(2) Main base · Litescape');
  assert.equal(pageTitle(undefined, 1), '(1) Litescape');
});

test('a view name is kept as text', () => {
  assert.equal(pageTitle('<b>Tower</b> & co', 0), '<b>Tower</b> & co · Litescape');
});

test('entities count as the item that places them plus what they hold; others count nothing', () => {
  const frame = (item) => ({ id: 'minecraft:item_frame', items: [[item, 1]] });
  const entities = [
    frame('minecraft:diamond'),
    frame('minecraft:diamond'),
    frame('minecraft:stick'),
    {
      id: 'minecraft:armor_stand',
      items: [
        ['minecraft:iron_helmet', 1],
        ['minecraft:torch', 3],
      ],
    },
    { id: 'minecraft:chest_minecart' },
    { id: 'minecraft:bamboo_chest_raft' },
    { id: 'minecraft:item_display', items: [['minecraft:diamond', 1]] },
    { id: 'minecraft:arrow' },
  ];
  assert.deepEqual(entityItems(entities), [
    ['minecraft:item_frame', 3],
    ['minecraft:torch', 3],
    ['minecraft:diamond', 2],
    ['minecraft:stick', 1],
    ['minecraft:armor_stand', 1],
    ['minecraft:iron_helmet', 1],
    ['minecraft:chest_minecart', 1],
    ['minecraft:bamboo_chest_raft', 1],
  ]);
  assert.deepEqual(entityItems(), []);
});

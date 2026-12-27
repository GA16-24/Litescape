// node --test web-dev/names.test.mjs — checks the display names made from block ids.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  containerItems,
  entityItems,
  matches,
  nameLoader,
  nameOf,
  pageTitle,
  pretty,
  useNames,
} from '../src/client/resources/web/names.js';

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

test("the game's names come first, and English words and ids still find things", () => {
  assert.equal(nameOf('minecraft:cherry_stairs'), 'Cherry Stairs');
  useNames({ 'minecraft:cherry_stairs': '樱花木楼梯', 'minecraft:oak_planks': 'Eichenholzbretter' });
  assert.equal(nameOf('minecraft:cherry_stairs'), '樱花木楼梯');
  assert.equal(nameOf('examplemod:copper_pipe'), 'Copper Pipe');
  assert.equal(nameOf('constructor'), 'Constructor');
  for (const q of ['eichen', 'oak planks', 'oak_pl']) assert.ok(matches('minecraft:oak_planks', q), q);
  assert.ok(!matches('minecraft:oak_planks', 'minecraft'), 'the namespace would match everything');
  useNames({});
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

test('container contents add up by item across containers, by name in an exported page that has no ids', () => {
  const contents = {
    '1,2,3': [
      [0, 18, 'Redstone Dust', 'minecraft:item/redstone', 'minecraft:redstone'],
      [1, 1, 'Stick', 'minecraft:item/stick', 'minecraft:stick'],
    ],
    '4,5,6': [[0, 46, 'Kestrel loot', 'minecraft:item/redstone', 'minecraft:redstone']],
  };
  assert.deepEqual(containerItems(contents), [
    ['minecraft:redstone', 64, 'minecraft:item/redstone', 'Redstone'],
    ['minecraft:stick', 1, 'minecraft:item/stick', 'Stick'],
  ]);
  assert.deepEqual(containerItems({ '0,0,0': [[0, 12, 'Bread', 'minecraft:item/bread']] }), [
    [null, 12, 'minecraft:item/bread', 'Bread'],
  ]);
  assert.deepEqual(containerItems(), []);
});

test('new tables replace successful lookups and late responses cannot restore a previous pack', async (t) => {
  t.after(() => useNames({}));
  const id = 'minecraft:oak_planks';
  const requests = [];
  const loader = nameLoader(() => new Promise((resolve) => requests.push(resolve)));
  const first = loader.load();
  requests.shift()({ names: { [id]: 'local' } });
  await first;
  assert.equal(loader.load(), first);
  assert.equal(nameOf(id), 'local');
  assert.ok(loader.changed('game'));
  const old = loader.load();
  assert.ok(!loader.changed('game'));
  assert.ok(loader.changed('pack'));
  const latest = loader.load();
  requests.pop()({ names: { [id]: 'chosen' }, aliases: [{ [id]: 'lookup' }] });
  await latest;
  requests.shift()({ names: { [id]: 'stale' } });
  await old;
  assert.equal(nameOf(id), 'chosen');
  assert.ok(matches(id, 'lookup'));
  assert.ok(!matches(id, 'stale'));
  assert.ok(loader.changed(undefined));
  const empty = loader.load();
  requests.shift()({ version: '26.3', names: {} });
  await empty;
  assert.equal(loader.missingVersion, '26.3');
  assert.ok(!matches(id, 'lookup'));
});

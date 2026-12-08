import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf, blocksOf, replacements, viewOf } from './farm.js';
import { drawPng, openBlocks, openTable } from './openlook.js';

const png = (id) => drawPng(id.replace('minecraft:', '')).subarray(1, 4).toString();
const schematic = {
  size: [2, 1, 1],
  palette: [{ Name: 'minecraft:oak_stairs', Properties: { facing: 'east' } }, { Name: 'amod:lamp' }],
  blocks: new Uint16Array([0, 1]),
  entities: [{ id: 'minecraft:item_frame', pos: [0, 0, 0], items: [['minecraft:diamond', 1]] }],
};

test("a schematic shows without the game's files, and a mod's blocks are listed as unknown", () => {
  const view = viewOf(schematic, openTable(schematic.palette), 'a');
  assert.ok(view.palette[0].q.length);
  assert.deepEqual(view.unknown, ['amod:lamp']);
  assert.ok(view.tex.length);
  // The viewer paints the unknown block's texture itself.
  for (const { id } of view.tex) if (id !== 'litescape:unknown') assert.equal(png(id), 'PNG', id);
  assert.equal(png(view.icons['minecraft:diamond']), 'PNG');
});

test("blocks can be replaced without the game's files", () => {
  const table = openBlocks();
  const { blocks } = blocksOf(table);
  assert.ok(blocks.some(([n]) => n === 'minecraft:spruce_stairs'));
  for (const [n, icon] of blocks) if (icon) assert.equal(png(icon), 'PNG', n); // water has none
  const { def } = blockOf(table, 'minecraft:spruce_stairs');
  const to = replacements(schematic, table, [[0, 'minecraft:spruce_stairs', def]]);
  assert.equal([...to.values()][0].n, 'minecraft:spruce_stairs');
});

// The open look: Litescape's own block shapes and textures, for showing schematics before the game has saved its own.
// farmwindow.js imports this only then, since it's a lot of code.

import { names } from '../open-look/look.mjs';
import { allStates, tableFor } from '../src/client/resources/web/shapes/index.js';

export { drawPng } from '../open-look/look.mjs';

// An item's icon is its own picture, or else its block's.
const icons = (folder) =>
  names.filter((n) => n.startsWith(folder)).map((n) => [`minecraft:${n.slice(folder.length)}`, `minecraft:${n}`]);
const items = Object.fromEntries([...icons('block/'), ...icons('item/')]);

/** A block table like the game's (blockTable in farm.js) for a schematic's palette. */
export const openTable = (palette) => ({ ...tableFor(palette), items });

let all;
/** The table of every block there's a shape for. */
export const openBlocks = () => (all ??= openTable(allStates()));
export const forgetBlocks = () => {
  all = undefined;
};

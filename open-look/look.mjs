// The open look: every texture by name, drawn when asked for.
import banners from './banners.mjs';
import dyed from './dyed.mjs';
import ground from './ground.mjs';
import items from './items.mjs';
import letters from './letters.mjs';
import metal from './metal.mjs';
import oddities from './oddities.mjs';
import { dice, png } from './paint.mjs';
import paintings from './paintings.mjs';
import plants from './plants.mjs';
import redstone from './redstone.mjs';
import rock from './rock.mjs';
import sheets from './sheets.mjs';
import wood from './wood.mjs';
import workshop from './workshop.mjs';

const painters = new Map();
/** Adds one texture: paint(roll) gives its Tile. The roll is the same every time, so a texture never changes by itself. */
const add = (name, paint) => {
  if (painters.has(name)) throw new Error(`${name} is painted twice`);
  painters.set(name, paint);
};
/** A texture's Tile, freshly painted. */
const tile = (name) => painters.get(name)(dice(name));
for (const part of [
  wood,
  rock,
  ground,
  dyed,
  metal,
  plants,
  workshop,
  redstone,
  oddities,
  items,
  sheets,
  banners,
  paintings,
  letters,
])
  part(add, tile);

export const names = [...painters.keys()];
export function draw(name) {
  const t = tile(name);
  return { w: t.w, h: t.h, rgba: t.rgba() };
}
export function drawPng(name) {
  const { w, h, rgba } = draw(name);
  return png(rgba, w, h);
}

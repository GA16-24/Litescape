// Readable names of blocks, items, biomes and entities, and the items a schematic's entities need.

type Entity = { id: string; items?: readonly (readonly [id: string, count: number])[] };
type Slot = readonly [slot: number, count: number, name: string, sprite?: string, id?: string];

/** "minecraft:oak_log" -> "Oak Log". Empty words ("mod:pipe_", "mod:a__b") are skipped, since ids may have them. */
export const pretty = (n: string) =>
  n
    .slice(n.indexOf(':') + 1)
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ') || n;

let names = new Map<string, string>();

/** Takes the game's names in the reader's language, { id: name }, for nameOf. */
export const useNames = (byId: Record<string, string>) => {
  names = new Map(Object.entries(byId));
};

/** The game's name for an id, or one made from the id without it. */
export const nameOf = (id: string) => names.get(id) ?? pretty(id);

/** Whether lower-case text `q` is in an id's name or in the id itself, so the English words find it in any language. */
export const matches = (id: string, q: string) =>
  [nameOf(id), pretty(id), id.slice(id.indexOf(':') + 1)].some((s) => s.toLowerCase().includes(q));

/** The tab and window title: "(2) Main base · Litescape" with two share requests waiting, "Litescape" with no view open. */
export const pageTitle = (name: string | undefined, waiting: number) =>
  `${waiting ? `(${waiting}) ` : ''}${name ? `${name} · ` : ''}Litescape`;

// Entities placed with an item of the same id; markers, displays and the like need none.
const PLACED =
  /^minecraft:((glow_)?item_frame|painting|armor_stand|((chest|hopper|tnt|furnace|command_block)_)?minecart|end_crystal|\w+_(boat|raft))$/;

/** The items a view's entities need, most first: each placed entity's own item and what it holds, as [[id, count], ...]. */
export function entityItems(entities: readonly Entity[] = []) {
  const n = new Map<string, number>();
  const add = (id: string, k: number) => n.set(id, (n.get(id) || 0) + k);
  for (const e of entities) {
    if (!PLACED.test(e.id)) continue;
    add(e.id, 1);
    for (const [id, k] of e.items || []) add(id, k);
  }
  return [...n].sort((a, b) => b[1] - a[1]);
}

/** What a view's containers hold, most first, as [[id, count, icon sprite, name], ...]. Items without
 * an id, in pages exported with an older mod, count by name. */
export function containerItems(contents: Record<string, readonly Slot[]> = {}) {
  const n = new Map<string, [id: string | null, count: number, sprite: string | undefined, name: string]>();
  for (const items of Object.values(contents))
    for (const [, k, name, sprite, id] of items) {
      const key = id || name;
      const was = n.get(key);
      n.set(key, [id || null, (was?.[1] || 0) + k, was?.[2] || sprite, id ? nameOf(id) : name]);
    }
  return [...n.values()].sort((a, b) => b[1] - a[1]);
}

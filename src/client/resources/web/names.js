// Readable names of blocks, items, biomes and entities, and the items a schematic's entities need.

/** "minecraft:oak_log" -> "Oak Log". Empty words ("mod:pipe_", "mod:a__b") are skipped, since ids may have them. */
export const pretty = (n) =>
  n
    .slice(n.indexOf(':') + 1)
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ') || n;

let names = new Map();
let english = new Map();
let aliases = [];

/** Replace all lookup tables together so a language switch never keeps the last pack's aliases. */
export function useNames(byId, en = {}, other = []) {
  names = new Map(Object.entries(byId));
  english = new Map(Object.entries(en));
  aliases = other.map((labels) => new Map(Object.entries(labels)));
}

/** A table can arrive while the viewer is already open or an earlier request is still running. */
export function nameLoader(read) {
  let revision;
  let pending;
  let missing;
  let recovery;
  return {
    get recovery() {
      return recovery;
    },
    invalidate() {
      pending = undefined;
    },
    get missingVersion() {
      return missing;
    },
    changed(next) {
      if (next === revision) return false;
      revision = next;
      pending = undefined;
      return true;
    },
    load() {
      if (pending) return pending;
      const request = read()
        .catch(() => ({}))
        .then(({ names, english, aliases, version, download }) => {
          if (request !== pending) return;
          useNames(names ?? {}, english ?? {}, aliases);
          recovery = download ? { version } : undefined;
          missing = undefined;
          if (!names || !Object.keys(names).length) {
            missing = version;
            pending = undefined; // Retry when the player opens the next view.
          }
        });
      pending = request;
      return request;
    },
  };
}

export const nameOf = (id) => names.get(id) || english.get(id) || pretty(id);
export const hasName = (id) => !!names.get(id);

/** English names can differ from the id, and a resource pack may rename either language. */
export const searchNames = (id) => [
  nameOf(id),
  english.get(id) || '',
  pretty(id),
  ...aliases.map((labels) => labels.get(id) || ''),
];

export const matches = (id, q) =>
  (q.includes(':') ? id : id.slice(id.indexOf(':') + 1)).toLowerCase().includes(q) ||
  searchNames(id).some((name) => name.toLowerCase().includes(q));

/** The tab and window title: "(2) Main base · Litescape" with two share requests waiting, "Litescape" with no view open. */
export const pageTitle = (name, waiting) => `${waiting ? `(${waiting}) ` : ''}${name ? `${name} · ` : ''}Litescape`;

// Entities placed with an item of the same id; markers, displays and the like need none.
const PLACED =
  /^minecraft:((glow_)?item_frame|painting|armor_stand|((chest|hopper|tnt|furnace|command_block)_)?minecart|end_crystal|\w+_(boat|raft))$/;

/** The items a view's entities need, most first: each placed entity's own item and what it holds, as [[id, count], ...]. */
export function entityItems(entities = []) {
  const n = new Map();
  const add = (id, k) => n.set(id, (n.get(id) || 0) + k);
  for (const e of entities) {
    if (!PLACED.test(e.id)) continue;
    add(e.id, 1);
    for (const [id, k] of e.items || []) add(id, k);
  }
  return [...n].sort((a, b) => b[1] - a[1]);
}

/** What a view's containers hold, most first, as [[id, count, icon sprite, name], ...]. Items without
 * an id, in pages exported with an older mod, count by name. */
export function containerItems(contents = {}) {
  const n = new Map();
  for (const items of Object.values(contents))
    for (const [, k, name, sprite, id] of items) {
      const key = id || name;
      const was = n.get(key);
      n.set(key, [id || null, (was?.[1] || 0) + k, was?.[2] || sprite, id ? nameOf(id) : name]);
    }
  return [...n.values()].sort((a, b) => b[1] - a[1]);
}

// Readable names made from ids: blocks, items, biomes and dimensions.

/** "minecraft:oak_log" -> "Oak Log". Empty words ("mod:pipe_", "mod:a__b") are skipped, since ids may have them. */
export const pretty = (n) =>
  n
    .slice(n.indexOf(':') + 1)
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ') || n;

/** The tab and window title: "(2) Main base · Litescape" with two share requests waiting, "Litescape" with no view open. */
export const pageTitle = (name, waiting) => `${waiting ? `(${waiting}) ` : ''}${name ? `${name} · ` : ''}Litescape`;

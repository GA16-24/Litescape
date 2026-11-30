// Display names for ids the game has no translation for, such as modded blocks.

/** "minecraft:oak_log" -> "Oak Log". Empty words ("mod:pipe_", "mod:a__b") are skipped, since ids may have them. */
export const pretty = (n) =>
  n
    .slice(n.indexOf(':') + 1)
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ') || n;

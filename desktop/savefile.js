// The app's saved lists of paths (folders.json, schematics.json). A bad read never turns into an empty list that the
// next save writes over; the mod's SaveFile.java does the same for its files.

import fs from 'node:fs';
import path from 'node:path';

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

/**
 * The paths saved in file, or [] if there is none. A file that exists but can't be read or isn't a list of paths is
 * renamed to <name>.unreadable-<time> and also gives [], so the next save starts a new file next to it. Throws if it
 * can't be moved aside either; the caller must then not save.
 */
export function readList(file) {
  try {
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(list) && list.every((p) => typeof p === 'string')) return list;
    throw new Error('not a list of paths');
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    const aside = `${file}.unreadable-${stamp()}`;
    try {
      // rename replaces an existing file without asking, and that one holds the last list that went bad.
      if (fs.existsSync(aside)) throw new Error(`${path.basename(aside)} already exists`);
      fs.renameSync(file, aside);
    } catch (m) {
      if (m.code === 'ENOENT') return []; // gone since the read
      // No closing period, like the app's other errors; the waiting page adds one.
      const why = `Could not read ${file} (${e.message}) or move it aside (${m.message}), so Litescape won't save over it. Check the file's permissions and the disk, then try again`;
      console.error(why);
      throw new Error(why, { cause: e });
    }
    console.error(
      `Could not read ${file} (${e.message}). Moved it to ${path.basename(aside)} and started without it, so it isn't saved over. To get it back, quit Litescape, fix that file and rename it to ${path.basename(file)}; that replaces anything saved since.`,
    );
    return [];
  }
}

/** Writes through a temp file and a rename, so a crash mid-write leaves the old list instead of half of a new one. */
export function writeList(file, list) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list));
  fs.renameSync(tmp, file);
}

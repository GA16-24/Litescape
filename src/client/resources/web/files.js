// A page with no game, app or server behind it, which its host marks with <meta name="litescape-files">. Empty, the
// visitor opens files of their own, which never leave their device. With an address on the same site, the page shows that
// one file, called what <meta name="litescape-name"> says. It answers app.js in the mod's place, as the desktop app's Farm
// Test window does.

import { t } from './i18n.js';
import { SCHEMATIC, TOO_BIG, TOO_LARGE } from './schematic.js';

const meta = (name) => document.querySelector(`meta[name="${name}"]`)?.content ?? '';
const address = meta('litescape-files');

/** Whether the page shows one file its host named, so there's nothing to open and no list. */
export const single = !!address;

// app.js sets these: progress(0 to 1) while a file downloads, opened(id) when one is picked or dropped, and refused(why)
// when it isn't a schematic.
export const hooks = { progress: () => {}, opened: () => {}, refused: () => {} };

const files = new Map();
// The address, not location.hash, names what's shown, so a link can't make the page show another file.
if (single) {
  const { href } = new URL(address, location);
  files.set(href, { id: href, name: meta('litescape-name').trim(), source: href });
}

/** Lists the schematics among `list` (a FileList), and returns the first one's id. */
function add(list) {
  const found = [...list].filter((f) => SCHEMATIC.test(f.name));
  let first;
  for (const f of found) {
    // The same for the same file next time, so the notes and ticks kept in this browser find it again.
    const id = `${f.name}:${f.size}:${f.lastModified}`;
    first ??= id;
    const name = f.name.replace(/\.litematic$/i, '');
    files.set(id, { id, name, modified: f.lastModified, source: f });
  }
  if (list.length && !found.length)
    hooks.refused(t('Litescape opens Litematica (.litematic), WorldEdit (.schem) and structure (.nbt) schematics.'));
  return first;
}

// No `accept`: phones don't know these extensions, and would grey out every file.
const input = document.createElement('input');
input.type = 'file';
input.multiple = true;
input.onchange = () => {
  const id = add(input.files);
  input.value = ''; // so picking the same file again is a change
  if (id) hooks.opened(id);
};

function read(file) {
  const worker = new Worker(new URL('./fileworker.js', import.meta.url), { type: 'module' });
  return new Promise((done, fail) => {
    worker.onmessage = ({ data: { progress, error, view } }) => {
      if (progress !== undefined) return hooks.progress(progress);
      if (error)
        return fail(
          // Reading a file again gives the same answer: only a download can go better the next time.
          Object.assign(new Error(t(error)), {
            again: error.startsWith("Couldn't download"),
            app: !single && [TOO_BIG, TOO_LARGE].includes(error),
          }),
        );
      file.name ||= view.name?.trim() || t('Untitled');
      done({ ...view, modified: file.modified });
    };
    // A worker that ran out of memory says why; one whose script couldn't be fetched, as when offline, doesn't.
    worker.onerror = (e) => {
      const again = single && e.message === undefined;
      fail(
        Object.assign(
          new Error(
            again
              ? t("Couldn't download this build. Check your connection and try again.")
              : t("This file couldn't be read. It may be too large for this device."),
          ),
          { again, app: !single },
        ),
      );
    };
    // 16³ sections of blocks (8 kB each) a page may keep: a phone's browser closes a page sooner than a computer's.
    // A phone's 16,640 hold 16×16 maps of flat map art: 2,048×2,049 with the shading row along the north edge.
    worker.postMessage({
      id: file.id,
      source: file.source,
      maxSections: matchMedia('(pointer: coarse)').matches ? 16_640 : 32_768,
    });
  }).finally(() => worker.terminate());
}

/** What app.js asks the mod for, as far as a page without one has it. */
export async function api(path) {
  const url = new URL(path, 'http://x/');
  const file = files.get(url.searchParams.get('id'));
  if (url.pathname === '/api/state')
    return { app: true, look: 'open', inWorld: false, servers: [], files: [...files.values()] };
  if (url.pathname === '/api/view' && file) return read(file);
  if (url.pathname === '/api/app/open' && !single) {
    input.click();
    return {}; // hooks.opened has the file once it's picked
  }
  throw new Error(t('Not available without Minecraft'));
}

const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
// Dropped on a dialog, or where there's nothing to open, a file does nothing.
const ignored = () => single || document.querySelector('dialog[open]');
const mark = (on) => document.documentElement.classList.toggle('dropping', on);
addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); // or the browser opens the file itself, in place of the page
  mark(!ignored());
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) mark(false); // out of the window
});
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  mark(false);
  if (ignored()) return;
  const id = add([...e.dataTransfer.files].filter((f) => !/\.(jar|zip)$/i.test(f.name)));
  if (id) hooks.opened(id);
});

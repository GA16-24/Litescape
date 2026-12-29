// A page with no game, app or server behind it, which its host marks with <meta name="litescape-files">. Empty, the
// visitor opens files of their own, which never leave their device. With an address on the same site, the page shows that
// one file, called what <meta name="litescape-name"> says. It answers app.js in the mod's place, as the desktop app's Farm
// Test window does.

import { lang, pickLanguage, t } from './i18n.js';
import { SCHEMATIC, TOO_BIG, TOO_LARGE } from './schematic.js';
import { translator } from './translate.js';

const meta = (name) => document.querySelector(`meta[name="${name}"]`)?.content ?? '';
const address = meta('litescape-files');

/** Whether the page shows one file its host named, so there's nothing to open and no list. */
export const single = !!address;

const temporary = single && document.querySelector('meta[name="litescape-temporary"]');
const label = temporary && translator(lang, (await import('./cloud-locales.js')).default[lang] ?? {}, {}).t;
export const retention = temporary && label('Notes and material checks last only until you close this window.');
let reloadError;
export function recoverReload(error, toast, retry = () => document.getElementById('act-refresh').click()) {
  if (!temporary || !error.refused) return false;
  reloadError?.remove();
  reloadError = toast(
    label("Couldn't reload this revision"),
    label('Still showing the previous view. Check the shared link again in your browser.'),
    { error: true, action: t('Try again'), run: retry },
  );
  return true;
}

export const hooks = { progress: () => {}, listed: () => {}, updated: () => {}, refused: () => {} };

const files = new Map();
// The address, not location.hash, names what's shown, so a link can't make the page show another file.
if (single) {
  const { href } = new URL(address, location);
  files.set(href, { id: href, name: meta('litescape-name').trim(), source: href });
}

// A full reload only commits once Desktop has the checked file. Consume it once, then reauthorize every read.
let prepared;
if (temporary) {
  const data = atob(temporary.content);
  const bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
  prepared = { source: new Blob([bytes]), digest: temporary.dataset.digest };
  temporary.content = '';
  temporary.remove();
  addEventListener('reload-refused', () => {
    document.getElementById('settings')?.close();
    // A refused language change keeps the current document. Restore its selection until the user retries.
    const requested = pickLanguage();
    if (requested !== lang) hooks.setLang(lang);
    recoverReload({ refused: true }, hooks.toast, requested === lang ? undefined : () => hooks.setLang(requested));
  });
}

let fingerprint = Promise.resolve();
let selection = 0;
export function cancelAutoOpen() {
  selection++;
}

export function legacyRecords(id, lists) {
  const legacy = files.get(id)?.legacy;
  if (!legacy) return [];
  const records = [];
  for (const [key, modified] of legacy) {
    const note = lists.pins(key)[0]?.text;
    const [tick] = lists.gathered(key);
    if (note || tick) records.push({ key, modified, note, tick });
  }
  return records.sort((left, right) => right.modified - left.modified);
}

export function moveNotes(id, old, lists) {
  if (!files.get(id)?.legacy?.has(old)) return;
  lists.move(old, `file:${id}`);
}

async function add(list) {
  const found = [...list].filter((f) => SCHEMATIC.test(f.name));
  if (list.length && !found.length)
    hooks.refused(t('Litescape opens Litematica (.litematic), WorldEdit (.schem) and structure (.nbt) schematics.'));
  if (!found.length) return;
  const ticket = ++selection;
  let opened = false;
  for (const source of found) {
    fingerprint = fingerprint
      .then(() => read({ source }))
      .catch((error) => {
        const hint = error.app ? ` ${t('The Litescape app for computers has room for bigger builds.')}` : '';
        hooks.refused(`${source.name}: ${error.message}${hint}`);
      });
    const digest = await fingerprint;
    if (!digest) continue;
    const id = `${source.name}:${digest}`;
    const name = source.name.replace(/\.litematic$/i, '');
    const legacy = files.get(id)?.legacy ?? new Map();
    const count = legacy.size;
    legacy.set(`file:${source.name}:${source.size}:${source.lastModified}`, source.lastModified);
    files.set(id, { id, name, modified: source.lastModified, source, digest, legacy });
    if (count && legacy.size !== count) hooks.updated(id);
    if (!opened && ticket === selection) {
      opened = true;
      hooks.listed(id);
    }
  }
  if (!opened || found.length > 1) hooks.listed();
}

// No `accept`: phones don't know these extensions, and would grey out every file.
const input = document.createElement('input');
input.type = 'file';
input.multiple = true;
input.onchange = () => {
  const added = add(input.files);
  input.value = ''; // so picking the same file again is a change
  return added;
};

function read(file) {
  const worker = new Worker(new URL('./fileworker.js', import.meta.url), { type: 'module' });
  return new Promise((done, fail) => {
    worker.onmessage = ({ data: { progress, error, view, digest } }) => {
      if (digest) return done(digest);
      if (progress !== undefined) return hooks.progress(progress);
      if (error)
        return fail(
          // Reading a file again gives the same answer: only a download can go better the next time.
          Object.assign(new Error(t(error)), {
            refused: !!temporary,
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
          { again, app: !single, refused: !!temporary },
        ),
      );
    };
    // 16³ sections of blocks (8 kB each) a page may keep: a phone's browser closes a page sooner than a computer's.
    // A phone's 16,640 hold 16×16 maps of flat map art: 2,048×2,049 with the shading row along the north edge.
    worker.postMessage({
      id: file.id,
      source: file.source,
      digest: file.digest,
      maxSections: matchMedia('(pointer: coarse)').matches ? 16_640 : 32_768,
    });
  }).finally(() => worker.terminate());
}

function listedFiles() {
  const list = [...files.values()];
  if (single) return list;
  const groups = new Map();
  for (const file of list) {
    if (!groups.has(file.name)) groups.set(file.name, []);
    groups.get(file.name).push(file);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const digests = [...new Set(group.map((file) => file.digest))];
    let length = 8;
    while (new Set(digests.map((digest) => digest.slice(0, length))).size < digests.length) length++;
    for (const file of group) file.code = file.digest.slice(0, length);
  }
  return list;
}

/** What app.js asks the mod for, as far as a page without one has it. */
export async function api(path) {
  const url = new URL(path, 'http://x/');
  const file = files.get(url.searchParams.get('id'));
  if (url.pathname === '/api/state')
    return { app: true, look: 'open', inWorld: false, servers: [], files: listedFiles() };
  if (url.pathname === '/api/view' && file) {
    reloadError?.remove();
    if (prepared) {
      const initial = prepared;
      prepared = null;
      return read({ ...file, ...initial });
    }
    return read(file);
  }
  if (url.pathname === '/api/app/open' && !single) {
    input.click();
    return {};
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
  return add([...e.dataTransfer.files].filter((f) => !/\.(jar|zip)$/i.test(f.name)));
});

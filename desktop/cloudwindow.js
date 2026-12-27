import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { dialog, session } from 'electron';
import { appWindow } from './chrome.js';
import { original } from './cloud.js';
import { lang, t } from './i18n.js';
import { readZipEntry } from './instances.js';
import { VIEWERS } from './windows.js';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const SCHEME = 'litescape-app';
const PAGE = `${SCHEME}://cloud/index.html`;
let count = 0;
const notices = new Set();

function warn(message) {
  if (notices.has(message)) return;
  notices.add(message);
  dialog.showMessageBox({ type: 'warning', message }).finally(() => notices.delete(message));
}

function unavailable() {
  warn(t('This revision could not be opened. Check the shared link again in your browser before downloading.'));
}

// Use the bundled viewer's single-file mode. Never serve the local file or Farm Test APIs here.
async function asset(mod, pathname, id) {
  const texture = /^\/tex\/minecraft\/([a-z0-9_/-]+)\.png$/.exec(pathname);
  if (texture) {
    const png = (await import('./openlook.js')).drawPng(texture[1]);
    return new Response(png, { headers: { 'Content-Type': 'image/png' } });
  }
  const type = TYPES[path.extname(pathname)];
  let data = type && readZipEntry(mod.file, `web${pathname}`);
  if (!data) return new Response(null, { status: 404 });
  if (pathname === '/index.html') {
    // Only this in-memory session needs these labels. Keep them out of standalone HTML exports.
    const attribute = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    const temporary = `<meta name="litescape-temporary"
      data-title="${attribute(t("Couldn't reload this revision"))}"
      data-recovery="${attribute(t('Still showing the previous view. Check the shared link again in your browser.'))}"
      data-notes="${attribute(t('Notes and material checks last only until you close this window.'))}">`;
    const meta = `<meta name="litescape-files" content="/original"><meta name="litescape-name" content="Litescape Cloud · ${id}">`;
    data = data
      .toString()
      .replace('<html', `<html data-lang="${lang}"`)
      .replace('</head>', () => `${meta}${temporary}</head>`);
  }
  return new Response(data, {
    headers: {
      'Content-Type': type,
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
    },
  });
}

export function openCloud(mod, target) {
  if (!original || !mod) return unavailable();
  if (count >= VIEWERS)
    return warn(t('All {n} Cloud windows are open. Close one and try the remaining links again.', { n: VIEWERS }));
  const isolated = session.fromPartition(`cloud-${randomUUID()}`, { cache: false });
  isolated.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  const closed = new AbortController();
  const win = appWindow({
    title: 'Litescape Cloud',
    width: 1280,
    height: 820,
    webPreferences: { session: isolated, sandbox: true },
  });
  count++;
  win.on('closed', () => {
    count--;
    closed.abort();
    isolated.protocol.unhandle(SCHEME);
  });
  let admitted = false;
  let latest = 0;
  const fail = () => {
    // After the first handoff the viewer owns notes and ticks that exist only in this window.
    if (admitted || win.isDestroyed()) return;
    win.close();
    unavailable();
  };
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  isolated.protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'cloud' || request.method !== 'GET') return new Response(null, { status: 404 });
    if (url.pathname !== '/original') return asset(mod, url.pathname, target.id);
    const requestId = ++latest;
    const bytes = await original(target, closed.signal);
    if (requestId !== latest || closed.signal.aborted || !bytes) {
      if (requestId === latest) fail();
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    admitted = true;
    return new Response(bytes, {
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/octet-stream' },
    });
  });
  win.loadURL(PAGE).catch(fail);
  return win;
}

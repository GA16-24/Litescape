// Reloads a window whose page process died (crashed, ran out of memory, killed), so it doesn't stay blank. Each death
// in a row waits twice as long, up to 32 s; once a page has lived a minute the count starts over. After LIMIT reloads
// in a row it stops and shows why, so a page that dies as it loads doesn't loop.

import { lang, t } from './i18n.js';

export const LIMIT = 3;
const CALM = 60000;

/** wc: a window's webContents. */
export function reloadOnCrash(wc) {
  let deaths = 0;
  let last = 0;
  let timer;
  let failed = false; // the last error page never loaded, so the renderer can't start: back off instead of spinning
  // A page loaded (tick(), Try again, Cmd+R, or the error page), so nothing is dead to retry.
  wc.on('did-navigate', () => {
    failed = false;
    clearTimeout(timer);
  });
  wc.on('render-process-gone', (_, { reason }) => {
    if (reason === 'clean-exit') return; // the window closed or the app quit
    if (Date.now() - last > CALM) deaths = 0;
    last = Date.now();
    deaths++;
    // The error page dying is reloaded in place, so Try again still goes back to the page that died.
    const give = deaths > LIMIT && !wc.getURL().startsWith('data:');
    const now = give && !failed;
    if (give) failed = true;
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        if (wc.isDestroyed()) return;
        if (give) wc.loadURL(gaveUp(reason)).catch(() => {});
        else wc.reload();
      },
      now ? 0 : 1000 * 2 ** Math.min(deaths - 1, 5),
    );
  });
}

// history.back() returns to the page that died, which a link from a data: page can't do for the bundled file: pages.
export function gaveUp(reason) {
  const why =
    reason === 'oom'
      ? t('It kept running out of memory. A very large schematic can need more memory than this computer has.')
      : t('Litescape reloaded it, but it kept stopping ({reason}).', { reason });
  const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>Litescape</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f7f9; --fg: #171a21; --muted: #5d6472; --accent: #4f6ef7; }
  @media (prefers-color-scheme: dark) { :root { --bg: #171a21; --fg: #e8eaf0; --muted: #9aa1ae; --accent: #6e8bff; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--fg);
    font: 14px/1.5 system-ui, sans-serif; }
  body::before { content: ''; position: fixed; inset: 0 0 auto; height: 40px; -webkit-app-region: drag; }
  main { width: min(420px, 100% - 32px); text-align: center; }
  h1 { font-size: 18px; font-weight: 600; margin: 0 0 4px; }
  p { margin: 0 0 16px; color: var(--muted); }
  button { font: inherit; padding: 4px 12px; border-radius: 6px; border: 1px solid var(--accent); background: var(--accent);
    color: #fff; cursor: pointer; }
</style>
<main><h1>${t('This window stopped working')}</h1>
<p>${why}</p>
<button onclick="history.back()">${t('Try again')}</button></main>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

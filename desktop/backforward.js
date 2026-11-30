// Back and Forward between the viewer's views. Chromium already follows the mouse's side buttons, but Electron has no
// keys for them, so each window gets the platform's usual ones: ⌘[ and ⌘] on macOS, Alt+← and Alt+→ elsewhere.

/** Runs in the page, from its source text, so it uses nothing outside itself. */
export function backForward(platform, win = window) {
  const mac = platform === 'darwin';
  win.addEventListener('keydown', (e) => {
    if (e.shiftKey || e.ctrlKey || (mac ? e.altKey || !e.metaKey : e.metaKey || !e.altKey)) return;
    const dir = mac ? { BracketLeft: -1, BracketRight: 1 }[e.code] : { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    win.history.go(dir);
  });
}

/**
 * Gives a window's pages Back and Forward, and starts a fresh history whenever it shows a different page, so neither
 * the keys nor the mouse's Back button leave the viewer for the waiting page or another server's viewer.
 */
export function addBackForward(contents, platform = process.platform) {
  let page = null;
  contents.on('did-navigate', (_e, url) => {
    const now = url.split(/[?#]/)[0]; // the query is the viewer's own server pick, which a reload keeps
    // A reload of the same page keeps its views. recover.js's data: error page keeps the page that died, for Try again.
    if (now !== page && !now.startsWith('data:')) contents.navigationHistory.clear();
    page = now;
  });
  contents.on('dom-ready', () => {
    contents.executeJavaScript(`(${backForward})(${JSON.stringify(platform)})`).catch(() => {});
  });
}

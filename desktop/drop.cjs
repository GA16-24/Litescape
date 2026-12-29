// Every page in the app: files dropped on the window open in the file viewer (openFiles in farmwindow.js) instead
// of the window navigating to them. Only trusted drops of files on disk count, so a page's script can't fake one.
const { contextBridge, ipcRenderer, webFrame, webUtils } = require('electron');

// Local viewer and Farm Test pages run without preload.cjs. Keep this bridge specific to their window.
let studio = false;
if (globalThis === globalThis.top) {
  if (globalThis.location?.protocol === 'litescape-app:' && globalThis.location.host === 'viewer') {
    // Align a freshly opened local window with the app's current theme/language before app.js reads localStorage.
    try {
      if (!globalThis.sessionStorage?.getItem('litescape.synced')) {
        const prefs = ipcRenderer.sendSync('farm-prefs');
        if (prefs && typeof prefs === 'object') {
          globalThis.localStorage?.setItem('litweb.theme', prefs.theme || '');
          globalThis.localStorage?.setItem('litweb.lang', prefs.lang || 'en');
          globalThis.sessionStorage?.setItem('litescape.synced', '1');
        }
      }
    } catch {}
    contextBridge.exposeInMainWorld('litescape', {
      setTheme: (theme) => ipcRenderer.send('farm-theme', theme),
      setLang: (code) => ipcRenderer.send('farm-lang', code),
      focus: () => ipcRenderer.send('farm-focus'),
      studioTitlebar(on) {
        studio = on === true;
        ipcRenderer.send('studio-titlebar', studio);
      },
    });
  } else if (
    globalThis.location?.protocol === 'file:' &&
    /(?:^|\/)waiting\.html$/i.test(globalThis.location.pathname)
  ) {
    contextBridge.exposeInMainWorld('litescapeHome', {
      launcherIcons: () => ipcRenderer.invoke('home-launcher-icons'),
      schematics: () => ipcRenderer.invoke('home-schematics'),
      openSchematicId: (id) => ipcRenderer.invoke('open-schematic-id', id),
    });
  }
}

// For MAC_CHROME in chrome.js. Zooming changes the viewport's size in CSS pixels, so it fires resize.
const zoom = () => {
  document.documentElement.style.setProperty('--zoom', webFrame.getZoomFactor());
  if (studio) ipcRenderer.send('studio-titlebar', true);
};
addEventListener('DOMContentLoaded', zoom);
addEventListener('resize', zoom);

let dragDepth = 0;
let overlay = null;
const ensureOverlay = () => {
  if (overlay?.isConnected) return overlay;
  if (!document.body) return null;
  overlay = document.createElement('div');
  overlay.id = 'litescape-drop-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText =
    'position:fixed;inset:6px;z-index:2147483647;pointer-events:none;border-radius:12px;' +
    'border:2px dashed var(--accent,#405dd6);background:color-mix(in srgb,var(--accent,#405dd6) 8%,transparent);' +
    'display:grid;place-items:end center;padding:24px;box-sizing:border-box;';
  const pill = document.createElement('span');
  pill.style.cssText =
    'padding:7px 14px;border-radius:999px;font:500 13px/1.3 system-ui,sans-serif;' +
    'background:var(--bg,#171a21);color:var(--fg,#e8eaf0);border:1px solid var(--accent,#405dd6);' +
    'box-shadow:0 6px 20px rgba(0,0,0,.16);';
  overlay.append(pill);
  document.body.append(overlay);
  return overlay;
};
const showOverlay = () => {
  if (document.documentElement?.dataset) document.documentElement.dataset.dropActive = '1';
  const el = ensureOverlay();
  if (!el) return;
  const label = document.documentElement?.dataset?.dropLabel || '';
  const pill = el.firstChild;
  if (pill) {
    pill.textContent = label;
    pill.style.display = label ? '' : 'none';
  }
  el.style.display = 'grid';
};
const hideOverlay = () => {
  dragDepth = 0;
  if (document.documentElement?.dataset) delete document.documentElement.dataset.dropActive;
  if (overlay) overlay.style.display = 'none';
};

const hasFiles = (e) => Boolean(e.dataTransfer?.types?.includes?.('Files'));
addEventListener('dragenter', (e) => {
  if (!e.isTrusted || !hasFiles(e)) return;
  dragDepth++;
  if (dragDepth === 1) showOverlay();
});
addEventListener('dragover', (e) => {
  if (!e.isTrusted || !hasFiles(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  if (!dragDepth) {
    dragDepth = 1;
    showOverlay();
  }
});
addEventListener('dragleave', (e) => {
  if (dragDepth > 0 && (!e.relatedTarget || --dragDepth === 0)) hideOverlay();
});
addEventListener('dragend', hideOverlay);
addEventListener('blur', hideOverlay);
addEventListener('drop', (e) => {
  hideOverlay();
  if (!e.isTrusted || !hasFiles(e)) return;
  e.preventDefault();
  const paths = [...e.dataTransfer.files].map((f) => webUtils.getPathForFile(f)).filter(Boolean);
  if (paths.length) ipcRenderer.send('open-files', paths);
});

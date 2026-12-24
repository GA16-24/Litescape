import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, Notification, shell } from 'electron';
import { appWindow } from './chrome.js';
import { t } from './i18n.js';
import { distribution, install, PREVIOUS } from './install-update.js';
import { download, filename, published, releaseNotes, verify } from './release.js';
import { check, DAY, firstNotice, newer } from './update.js';
import { confirmedPackage } from './update-status.js';

const page = (name) => pathToFileURL(path.join(import.meta.dirname, name)).href;

export function setupUpdates(viewers, changing) {
  // Connected viewers may have unsaved notes or swaps. Wait for the player to close them.
  const safePages = new Set(['waiting.html', 'settings.html', 'server.html'].map(page));
  const busy = () =>
    changing() || BrowserWindow.getAllWindows().some((w) => w !== win && !safePages.has(w.webContents.getURL()));
  const cache = path.join(app.getPath('userData'), 'update.json');
  const current = app.getVersion();
  let notice, win, job, staged, launcher, notes;
  const waiting = page('waiting.html');
  const launchers = () =>
    [...viewers.keys(), launcher].filter((w) => w && !w.isDestroyed() && w.webContents.getURL() === waiting);
  let state = { phase: 'idle', current };

  function show(phase, props = {}) {
    state = { phase, current, ...props };
    for (const w of launchers()) w.webContents.send('update-state', state);
    if (win && !win.isDestroyed()) win.webContents.send('update-state', state);
  }

  function auto() {
    if (!job && !staged && !win) start('auto');
  }

  function notify(version) {
    if (!Notification.isSupported() || !firstNotice(cache, version)) return;
    notice = new Notification({ title: t('Litescape {version} is out', { version }), body: t('Update Litescape') });
    notice.on('click', open);
    notice.show();
  }

  function discard() {
    if (!staged) return;
    const dir = path.dirname(staged.file);
    staged = null;
    // Never remove the previous bundle after a failed rollback, or recurse into a mounted volume.
    if (!fs.existsSync(path.join(dir, PREVIOUS)) && !fs.existsSync(path.join(dir, 'volume')))
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
  }

  async function start(action) {
    if (job) return;
    const controller = new AbortController();
    job = controller;
    const { signal } = controller;
    const previous = state;
    let { version } = previous;
    let problem = 'checkFailed';
    try {
      if (action !== 'install') {
        const requested = version;
        show('checking', { version });
        version = newer(current, await check(cache, action !== 'auto', Date.now(), signal));
        signal.throwIfAborted();
        if (!version) return show('current');
        if (action === 'auto') notify(version);
        problem = 'unsupported';
        const source = app.isPackaged && (await distribution(process.platform, process.execPath, process.env));
        signal.throwIfAborted();
        if (source?.kind === 'brew') return show('brew', { version });
        if (!source || !filename(version, source.kind, process.arch)) return show('unsupported', { version });
        if (action !== 'download' || version !== requested) return show('available', { version });
        problem = 'verificationFailed';
        const release = await published(current, version, source.kind, process.arch, signal);
        signal.throwIfAborted();
        problem = source.target ? 'unsupported' : 'downloadFailed';
        const root = source.target ? path.dirname(source.target) : app.getPath('temp');
        const dir = fs.mkdtempSync(path.join(root, '.litescape-'));
        const file = path.join(dir, release.name);
        staged = { ...source, current, version, file, release };
        problem = 'downloadFailed';
        await download(file, release, signal, progress('downloading'));
      }
      const { file, kind, release } = staged;
      problem = 'verificationFailed';
      await verify(file, release, signal, progress('verifying'));
      signal.throwIfAborted();
      const props = { version, restart: !!staged.target };
      if (action !== 'install') return show('ready', props);
      const commit = () => {
        signal.throwIfAborted();
        if (busy()) {
          problem = 'busy';
          throw new Error('Busy');
        }
        show('installing', props);
      };
      if (busy()) return show('busy', props);
      problem = kind === 'dmg' ? 'macFailed' : 'installFailed';
      show('preparing', props);
      if ((await install(staged, signal, app, shell, commit)) === 'approval') return show('approval', props);
      staged = null;
      job = null;
      app.quit();
    } catch {
      if (problem === 'busy' && staged) return show('busy', { version, restart: !!staged.target });
      try {
        discard();
      } catch {}
      if (signal.aborted) {
        if (state.phase === 'checking') show(previous.phase, { version: previous.version });
        else show('available', { version });
        win?.close();
      } else show(problem, { version });
    } finally {
      job = null;
    }

    function progress(phase) {
      let last = -1;
      return (ratio) => {
        const percent = Math.floor(ratio * 100);
        if (percent !== last) show(phase, { version, percent });
        last = percent;
      };
    }
  }

  // When a game owns every viewer, show the ordinary launcher without navigating away from any active work.
  function open() {
    if (win) return confirmInstall();
    let [w] = launchers();
    if (!w && !launcher) {
      launcher = appWindow({
        title: 'Litescape',
        width: 760,
        height: 800,
        autoHideMenuBar: true,
        webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
      });
      launcher.on('closed', () => {
        launcher = null;
      });
      launcher.webContents.on('will-navigate', (e) => e.preventDefault());
      launcher.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      launcher.loadFile('waiting.html');
    }
    w ??= launcher;
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
    if (!job && !staged) start('check');
    if (w.webContents.getURL() === waiting) w.webContents.send('update-state', state, true);
  }

  function confirmInstall() {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
      return;
    }
    win = new BrowserWindow({
      title: t('Update Litescape'),
      width: 480,
      height: 280,
      minWidth: 360,
      minHeight: 260,
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
    });
    win.on('close', (e) => {
      if (job && ['installing', 'preparing'].includes(state.phase)) e.preventDefault();
      if (state.phase !== 'installing') job?.abort();
    });
    win.on('closed', () => {
      win = null;
    });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.loadFile('update.html');
  }

  function allowed(e, window, name) {
    return (
      window &&
      !window.isDestroyed() &&
      e.sender === window.webContents &&
      e.senderFrame === e.sender.mainFrame &&
      e.senderFrame?.url === page(name) &&
      e.sender.getURL() === page(name)
    );
  }
  ipcMain.handle('update', async (e, action) => {
    const from = BrowserWindow.fromWebContents(e.sender);
    const home = (viewers.has(from) || from === launcher) && allowed(e, from, 'waiting.html');
    const dialog = allowed(e, win, 'update.html');
    if (!home && !dialog) throw new Error('Not allowed from this page');
    if (action === undefined) {
      if (from === launcher) e.sender.send('update-state', state, true);
      return state;
    }
    if (action === 'cancel' && state.phase !== 'installing') job?.abort();
    else if (action === 'install' && dialog && confirmedPackage(state.phase)) start('install');
    else if (action === 'review' && home && confirmedPackage(state.phase)) confirmInstall();
    else if (action === 'notes' && home) {
      const { version } = state;
      if (!version) return '';
      if (notes?.version !== version) notes = { version, text: releaseNotes(version).catch(() => '') };
      return notes.text;
    } else if (home && (action === 'download' || action === 'check')) {
      if (win && state.phase.endsWith('Failed')) {
        // Close the old confirmation before starting a new transfer. Its close handler cancels active work.
        win.once('closed', () => start(action));
        win.close();
      } else if (win) confirmInstall();
      else if (!staged) start(action);
    } else throw new Error('Not allowed from this page');
    return state;
  });

  app.on('will-quit', () => {
    job?.abort();
    try {
      discard();
    } catch {}
  });
  auto();
  setInterval(auto, DAY);
  return {
    open,
    blocked: () => {
      if (job && state.phase === 'preparing') job.abort();
      return !!job && ['installing', 'preparing'].includes(state.phase);
    },
    installing: () => state.phase === 'installing',
  };
}

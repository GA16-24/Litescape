import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, Notification, shell } from 'electron';
import { t } from './i18n.js';
import { distribution, install, PREVIOUS } from './install-update.js';
import { download, filename, published, verify } from './release.js';
import { check, DAY, firstNotice, newer } from './update.js';

const page = (name) => pathToFileURL(path.join(import.meta.dirname, name)).href;

export function setupUpdates(viewers, changing) {
  // Connected viewers may have unsaved notes or swaps. Wait for the player to close them.
  const safePages = new Set(['waiting.html', 'settings.html', 'server.html'].map(page));
  const busy = () =>
    changing() || BrowserWindow.getAllWindows().some((w) => w !== win && !safePages.has(w.webContents.getURL()));
  const cache = path.join(app.getPath('userData'), 'update.json');
  const current = app.getVersion();
  let found, notice, win, job, staged;
  let state = { phase: 'checking', current };

  function show(phase, props = {}) {
    state = { phase, current, ...props };
    if (win && !win.isDestroyed()) win.webContents.send('update-state', state);
  }

  function discover(manual, signal) {
    const result = check(cache, manual, Date.now(), signal).then((latest) => newer(current, latest));
    const previous = found;
    found = result.catch(() => previous ?? null);
    return result;
  }

  function auto() {
    if (job || staged) return;
    discover(false)
      .then((version) => {
        if (!version || !Notification.isSupported() || !firstNotice(cache, version)) return;
        notice = new Notification({ title: t('Litescape {version} is out', { version }), body: t('Update Litescape') });
        notice.on('click', () => open(false));
        notice.show();
      })
      .catch(() => {});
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
    let { version } = state;
    let problem = 'checkFailed';
    try {
      if (action === 'check' || action === 'download') {
        show('checking');
        version = await discover(true, signal);
        signal.throwIfAborted();
        if (!version) return show('current');
        problem = 'unsupported';
        const source = app.isPackaged && (await distribution(process.platform, process.execPath, process.env));
        if (source?.kind === 'brew') return show('brew', { version });
        if (!source || !filename(version, source.kind, process.arch)) return show('unsupported', { version });
        if (action === 'check') return show('available', { version });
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
        if (!version && win && !win.isDestroyed()) win.close();
        else show('available', { version });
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

  function open(download) {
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
    if (!staged && !job) start(download ? 'download' : 'check');
  }

  function allowed(e, window, name) {
    return (
      window &&
      !window.isDestroyed() &&
      e.sender === window.webContents &&
      e.senderFrame === e.sender.mainFrame &&
      e.senderFrame?.url === page(name)
    );
  }
  ipcMain.handle('update', async (e, action) => {
    const from = BrowserWindow.fromWebContents(e.sender);
    if (viewers.has(from) && allowed(e, from, 'waiting.html')) {
      if (action === 'download') return open(true);
      if (action === undefined) {
        const version = await found;
        return version && { version, current };
      }
    }
    if (!allowed(e, win, 'update.html')) throw new Error('Not allowed from this page');
    if (action === 'cancel' && state.phase !== 'installing') job?.abort();
    if (action === 'install' && ['ready', 'busy', 'approval'].includes(state.phase)) start('install');
    if (action === 'download' && !staged) start('download');
    if (action === 'check' && !staged) start('check');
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
    open: () => open(false),
    blocked: () => {
      if (job && state.phase === 'preparing') job.abort();
      return !!job && ['installing', 'preparing'].includes(state.phase);
    },
    installing: () => !!job && state.phase === 'installing',
  };
}

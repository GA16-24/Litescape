import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  screen,
  shell,
} from 'electron';
import { applicationIcons } from './application-icons.js';
import { addBackForward } from './backforward.js';
import { fits } from './bounds.js';
import { appWindow } from './chrome.js';
import { cloudLaunch, cloudTarget } from './cloud.js';
import { openCloud } from './cloudwindow.js';
import { readJson } from './discovery.js';
import { argFiles } from './farm.js';
import { setupFarm } from './farmwindow.js';
import { choose, lang, t, use } from './i18n.js';
import {
  bundledMods,
  createInstance,
  defaultRoots,
  installInstance,
  mcBase,
  mcBases,
  modFor,
  uninstall,
} from './instances.js';
import { acceptEula, eulaAccepted, findJava, javaDirs, LocalServer } from './localserver.js';
import { viewMenu } from './menu.js';
import { reloadOnCrash } from './recover.js';
import { readList, writeList } from './savefile.js';
import { refresh } from './scan-worker.js';
import { setupUpdates } from './updater.js';
import { argOpenTarget, freeNumber, openTarget, PORTS, resume, VIEWERS, windowTitle } from './windows.js';

/** busy: also true for a game too slow to answer. Its main thread does, and can be stuck for seconds loading a world. */
async function alive(url, busy = false) {
  try {
    // The header tells the game this app is installed, so /litweb opens it instead of a browser tab.
    const res = await fetch(`${url}api/state`, {
      headers: { 'X-Litescape-App': '1' },
      signal: AbortSignal.timeout(1000),
    });
    return res.ok;
  } catch (e) {
    return busy && e.name === 'TimeoutError';
  }
}

async function findViewer() {
  for (const port of PORTS) {
    const url = `http://127.0.0.1:${port}/`;
    if (await alive(url)) return url;
  }
  return null;
}

function openOutside(url) {
  if (/^https?:/.test(url)) shell.openExternal(url);
}

// `npm start` keeps its folders, schematic list, test server and lock apart from the installed app's ("Litescape Dev").
// An explicit --user-data-dir still wins. This runs before the lock, which lives in userData.
if (!app.isPackaged && !app.commandLine.getSwitchValue('user-data-dir')) {
  app.setPath('userData', `${app.getPath('userData')} Dev`);
}

// Every window reloads if its page process dies, the bundled ones too: their menu item only focuses a window still
// open, so a blank one would stay blank. Electron has no right-click menu of its own; this one stays empty off fields,
// selections and links, and the viewer's canvas cancels contextmenu anyway, so right-drag still pans. Back and Forward
// do nothing in one-page windows.
app.on('browser-window-created', (_, w) => {
  reloadOnCrash(w.webContents);
  addBackForward(w.webContents);
  w.webContents.on('context-menu', (_, p) => {
    const f = p.editFlags;
    const items = p.isEditable
      ? [
          { ...role('cut', 'Cut'), enabled: f.canCut },
          { ...role('copy', 'Copy'), enabled: f.canCopy },
          { ...role('paste', 'Paste'), enabled: f.canPaste },
          { type: 'separator' },
          { ...role('selectAll', 'Select All'), enabled: f.canSelectAll },
        ]
      : [
          ...(p.selectionText ? [role('copy', 'Copy')] : []),
          ...(p.linkURL ? [{ label: t('Copy Link'), click: () => clipboard.writeText(p.linkURL) }] : []),
        ];
    // x, y and sourceType put a keyboard-opened menu (Shift+F10, the Menu key) at the field, not the mouse.
    if (items.length) Menu.buildFromTemplate(items).popup({ window: w, x: p.x, y: p.y, sourceType: p.menuSourceType });
  });
});

// The game opens litescape://open from /litweb and its chat link. A second launch hands off to this window.
if (process.platform === 'darwin' && process.argv.includes('--litescape-preflight')) app.exit();
if (!app.requestSingleInstanceLock()) app.exit();
// Windows shows notifications only for the ID the installer gave the Start Menu shortcut (appId in package.json).
if (process.platform === 'win32') app.setAppUserModelId('dev.ga16.litescape');
// A disposable test profile still shares the user's system protocol preferences.
if (app.isPackaged && !process.argv.includes('--litescape-no-protocol-registration')) {
  app.setAsDefaultProtocolClient('litescape');
}
// win is the main viewer window: the one whose size is remembered and that a second launch brings forward. If it
// closes, the oldest other viewer window takes over. viewers maps every viewer window, win too, to its number and the
// last viewer address it showed.
let win = null;
// Only restore a window hidden for a local file. A manual show or close ends that responsibility.
let hiddenHome = null;
function restoreHome() {
  if (!hiddenHome || quitting) return;
  const home = hiddenHome;
  hiddenHome = null;
  home.show();
}
const viewers = new Map();
let ready = false;
let quitting = false;
let requested = argOpenTarget(process.argv);
let poll = () => {};
let pollTimer = null;
function raise(w) {
  if (!w || w.isDestroyed()) return;
  if (w.isMinimized()) w.restore();
  w.show();
  if (process.platform === 'darwin') app.focus({ steal: true }); // elsewhere focus() is enough
  w.focus();
}
function show() {
  // Every viewer window was closed while Farm Test or Settings kept the app open: open one. Not before ready or mid-quit.
  if (!win) return void (ready && !quitting && raise(openViewer()));
  raise(win);
}
function routeOpen(target) {
  if (target) requested = target;
  show();
  poll();
}
// Schematic files the OS hands the app: double-clicked, picked with Open With, or dropped on its Dock icon or program
// file. macOS sends open-file, even before the app is ready; Windows and Linux put them in the arguments of a launch,
// and a second launch passes its arguments here. They wait in `pending` until the file viewer can open them.
// A run from source (`electron .`) has the app's own path after the program's, so that one isn't a file to open.
const launchArgs = (argv) => (process.defaultApp ? argv.filter((arg) => !arg.startsWith('-')).slice(1) : argv);
const launchFiles = (argv, cwd) =>
  argFiles(
    launchArgs(argv).filter((arg) => !/^litescape:/i.test(arg)),
    cwd,
  );
const pendingCloud = new Map();
let viewerMod;
function routeCloud(target) {
  if (!target || quitting) return;
  if (!ready) {
    // The same launch can arrive in argv and open-url. Keep one extra pair to trigger the capacity notice.
    if (pendingCloud.size <= VIEWERS) pendingCloud.set(target.id + target.key, target);
    return;
  }
  if (!updater?.installing()) raise(openCloud(viewerMod, target));
}
routeCloud(cloudLaunch(launchArgs(process.argv)));
let pending = launchFiles(process.argv, process.cwd());
let openFiles = (paths) => pending.push(...paths);
app.on('second-instance', (_e, argv, cwd) => {
  const target = cloudLaunch(launchArgs(argv));
  if (target) return routeCloud(target);
  const files = launchFiles(argv, cwd);
  if (files.length) openFiles(files);
  else routeOpen(argOpenTarget(argv));
});
// macOS sends one open-file per file, all at once, so they're gathered into one call: one dialog for any that fail.
const opening = [];
app.on('open-file', (e, file) => {
  e.preventDefault();
  if (!ready) {
    pending.push(file);
    return;
  }
  if (!opening.length) setTimeout(() => openFiles(opening.splice(0)));
  opening.push(file);
});
// The viewer shows its own notifications (the web Notification API). A click on one raises the window that showed it,
// which a page can't do by itself when Minecraft is in front.
ipcMain.on('focus', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (viewers.has(w)) raise(w);
});
app.on('open-url', (e, url) => {
  e.preventDefault();
  const target = cloudTarget(url);
  if (target) return routeCloud(target);
  routeOpen(openTarget(url));
});

// Packaged builds carry the mod jar as a resource (see extraResources); `npm start` uses the Gradle output.
const MOD_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'mod')
  : path.join(import.meta.dirname, '../build/libs');
const FOLDERS = () => path.join(app.getPath('userData'), 'folders.json');

// Automatic scans leave malformed lists alone. Only an explicit edit may move a bad file aside.
function folders() {
  const saved = readJson(FOLDERS());
  return Array.isArray(saved) ? saved.filter((dir) => typeof dir === 'string') : [];
}
/** change: the saved list to the new one. Rereads the file, so it throws rather than save over one it can't read. */
function saveFolders(change) {
  writeList(FOLDERS(), change(readList(FOLDERS())));
}

// Every window and the native chrome follow the viewer's theme. It's saved, so the waiting page opens in the last one.
const THEME = () => path.join(app.getPath('userData'), 'theme.json');
const THEMES = ['system', 'light', 'dark'];
function setupTheme() {
  try {
    const saved = JSON.parse(fs.readFileSync(THEME(), 'utf8'));
    if (THEMES.includes(saved)) nativeTheme.themeSource = saved;
  } catch {}
  // Only a viewer window's page sets it, and only to one of three values.
  ipcMain.on('theme', (e, theme) => {
    if (!viewers.has(BrowserWindow.fromWebContents(e.sender))) return;
    const source = theme === '' ? 'system' : theme; // the viewer stores "follow the system" as ''
    if (!THEMES.includes(source) || source === nativeTheme.themeSource) return;
    nativeTheme.themeSource = source;
    try {
      fs.mkdirSync(path.dirname(THEME()), { recursive: true });
      fs.writeFileSync(THEME(), JSON.stringify(source));
    } catch (e) {
      console.warn("Couldn't save the theme:", e.message); // it still applies until the app quits
    }
  });
}

// The app's text follows the viewer's language, saved so the waiting page and menus open in the last one. Until the
// viewer has said, it's the system's, picked the way the viewer picks.
const LANG = () => path.join(app.getPath('userData'), 'lang.json');
async function setupLang() {
  let saved = null;
  try {
    saved = JSON.parse(fs.readFileSync(LANG(), 'utf8'));
  } catch {}
  await use(choose(saved, app.getPreferredSystemLanguages()));
  // Only a viewer window's page sets it, and only to one of the viewer's languages. It's saved even when
  // it matches the system's, so a later system change doesn't override the viewer's choice before the viewer loads.
  ipcMain.on('lang', async (e, code) => {
    if (!viewers.has(BrowserWindow.fromWebContents(e.sender)) || choose(code, []) !== code || code === saved) return;
    saved = code;
    if (code !== lang) {
      await use(code);
      setupMenu();
      // The bundled pages render their text once, so reload them in the new language.
      for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().startsWith('file:')) w.reload();
    }
    try {
      fs.mkdirSync(path.dirname(LANG()), { recursive: true });
      fs.writeFileSync(LANG(), JSON.stringify(code));
    } catch (e) {
      console.warn("Couldn't save the language:", e.message); // it still applies until the app quits
    }
  });
}

// The installer and server API is for the bundled pages (waiting, settings, server) only, never the viewer page loaded from a local port.
function handle(channel, fn) {
  ipcMain.handle(channel, (e, ...args) => {
    if (!e.senderFrame?.url.startsWith('file:')) throw new Error('Not allowed from this page');
    return fn(...args);
  });
}

let changes = 0;
let installingMods = 0;
let updater;
async function changing(fn) {
  if (updater?.installing()) throw new Error(t('Installing…'));
  changes++;
  try {
    return await fn();
  } finally {
    changes--;
  }
}

function setupInstaller() {
  const mods = bundledMods(MOD_DIR);
  // New instances get the newest Minecraft version the app has a jar for.
  const newest = mcBases(mods).at(-1);
  // Every jar carries the same mod version, followed by +<Minecraft line>.
  const version = mods[0]?.version.split('+')[0];
  const library = new Set();
  const discover = (fresh = false, includeOwners = false) =>
    refresh(
      {
        roots: { ...defaultRoots(), library: [...library] },
        folders: folders(),
        includeOwners,
        mods,
        language: lang,
        running: !!process.versions.electron,
      },
      fresh,
    );
  let known = new Set();
  const icons = applicationIcons({ app, nativeImage });
  let launchers = new Set();
  ipcMain.handle('home-launcher-icons', (e) => {
    if (e.senderFrame !== e.sender.mainFrame || e.senderFrame?.url !== new URL('./waiting.html', import.meta.url).href)
      throw new Error('Not allowed from this page');
    return icons(launchers);
  });
  const list = async () => {
    const instances = await discover();
    known = new Set(instances.map((i) => i.key));
    const folders = new Set([t('Folder'), t('Game folder'), t('Running game')]);
    launchers = new Set(
      instances.filter((i) => !i.inferredLauncher && !folders.has(i.launcher)).map((i) => i.launcher),
    );
    return { mod: version && { version }, instances };
  };
  const changed = () => new Error(t('The instance changed. Check the list and try again.'));
  const checked = async (key) => {
    const row = (await discover(true)).find((i) => i.key === key);
    if (!row) throw changed();
    if (row.unsafe) throw new Error(row.blocker);
    return row;
  };
  // Multiple windows can select the same destination. Re-scan after earlier writes finish.
  let writes = Promise.resolve();
  const action = (channel, change) =>
    handle(channel, (key) =>
      changing(() => {
        installingMods++;
        const result = writes.then(async () => {
          if (channel !== 'create-instance' && !known.has(key)) throw changed();
          await change(key);
          return list();
        });
        writes = result.catch(() => {});
        return result.finally(() => installingMods--);
      }),
    );
  handle('instances', list);
  action('install', async (key) => installInstance(await checked(key), checked));
  action('uninstall', async (key) => {
    const row = await checked(key);
    if (!row.installed || (row.shared && row.blocker)) throw changed();
    uninstall(row.dir);
  });
  action('create-instance', async () => {
    if (!newest) throw new Error(t('This build has no mod jar'));
    const dir = await createInstance(defaultRoots().vanilla[0], newest, discover);
    const row = (await discover(true)).find((i) => i.dir === dir && i.profileId === 'litescape' && i.mc === newest);
    if (!row) throw changed();
    await installInstance(row, checked);
  });
  handle('search-library', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() ?? win, {
      title: t('Search library…'),
      properties: ['openDirectory'],
    });
    if (!canceled) library.add(filePaths[0]);
    return { ...(await list()), searched: !canceled };
  });
  handle('add-folder', async () => {
    // Attach to the window that asked: the waiting page or the settings window.
    const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() ?? win, {
      title: t('Choose a Minecraft instance folder'),
      properties: ['openDirectory'],
    });
    if (!canceled) saveFolders((list) => [...new Set([...list, filePaths[0]])]);
    return list();
  });
  handle('folders', folders);
  handle('version', () => app.getVersion());
  handle('lang', () => lang);
  handle('remove-folder', (dir) => {
    saveFolders((list) => list.filter((f) => f !== dir));
    return folders();
  });
  viewerMod = modFor(mods, newest);
  setupServer(viewerMod, discover); // the test server runs the newest Minecraft the app has a jar for
}

const SERVER_DIR = () => path.join(app.getPath('userData'), 'server');
let serverWin = null;
const server = new LocalServer(
  (msg) => serverWin?.isDestroyed() === false && serverWin.webContents.send('server', msg),
);

let openFarm = () => {};
let openSchematic = () => {};
let compareSchematics = null;
function setupServer(mod, discover) {
  const startServer = () =>
    changing(async () => {
      if (!mod) throw new Error(t('This build has no mod jar'));
      if (!eulaAccepted(SERVER_DIR())) throw new Error(t('Agree to the Minecraft EULA first'));
      const need = mcBase(mod.mc).startsWith('1.') ? 21 : 25; // 1.21.x launchers ship Java 21, 26.x needs 25
      const java = await findJava(javaDirs(defaultRoots()), need);
      if (!java)
        throw new Error(
          t(
            'The server needs Java {java}. Start Minecraft {mc} once so your launcher downloads it, or install Java {java}',
            {
              java: need,
              mc: mcBase(mod.mc),
            },
          ),
        );
      await server.start(SERVER_DIR(), mod, java.bin);
    });
  // Scanning reads every mod jar, so the schematic file list rescans the instances at most every 30 seconds.
  const dirs = { at: 0, list: [] };
  const instanceDirs = () => {
    if (Date.now() - dirs.at > 30000) {
      dirs.at = Date.now();
      discover()
        .then((rows) => {
          dirs.list = [...new Set(rows.map((i) => i.dir))];
        })
        .catch(() => {
          // Files opened directly need no instance.
          dirs.list = [];
        });
    }
    return dirs.list;
  };
  const withWork = (fn) => (updater?.installing() ? undefined : changing(fn));
  let launching = pending.length > 0;
  const farm = setupFarm({
    mod,
    server,
    serverDir: SERVER_DIR,
    startServer,
    instanceDirs,
    folders,
    openOutside,
    withWork,
    fileOpened(file) {
      const idle = !launching && !current && !quitting && !installingMods && viewers.size === 1;
      launching = false;
      if (idle && win.isVisible() && !win.isMinimized() && !win.isFullScreen() && !win.getChildWindows().length) {
        hiddenHome = win;
        win.hide();
      }
      if (hiddenHome) file.once('closed', restoreHome);
    },
  });
  openFarm = () => farm.openFarm();
  openSchematic = () => withWork(() => farm.pickSchematic());
  if (farm.canCompare) {
    compareSchematics = () => withWork(farm.compareFiles);
    handle('compare-schematics', compareSchematics);
    setupMenu();
  }
  // OS handoffs can finish out of order. Restore on failure only if no file took over.
  let reads = 0;
  openFiles = async (paths) => {
    if (!launching) return farm.openFiles(paths);
    reads++;
    try {
      await farm.openFiles(paths);
    } finally {
      reads--;
      if (!reads && launching) {
        launching = false;
        restoreHome();
      }
    }
  };
  if (launching) openFiles(pending);
  pending = [];
  handle('open-farm', openFarm);
  handle('open-schematic', openSchematic);
  handle('open-server', openServer);
  handle('server', () => ({
    state: server.state,
    log: server.log,
    eula: eulaAccepted(SERVER_DIR()),
    load: server.load,
  }));
  handle('server-start', async (agree) => {
    if (agree === true) acceptEula(SERVER_DIR());
    await startServer();
  });
  handle('server-stop', () => server.stop());
  handle('server-command', (cmd) => server.send(cmd));
  handle('server-folder', () => {
    fs.mkdirSync(SERVER_DIR(), { recursive: true });
    return shell.openPath(SERVER_DIR());
  });
}

function openServer() {
  if (serverWin && !serverWin.isDestroyed()) {
    if (serverWin.isMinimized()) serverWin.restore();
    return serverWin.focus();
  }
  serverWin = appWindow({
    width: 760,
    height: 640,
    title: t('Test Server'),
    fullscreenable: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
  });
  serverWin.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  serverWin.loadFile('server.html');
}

let settingsWin = null;
function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) return settingsWin.focus();
  // A child of the viewer window it was opened from, so closing another viewer window doesn't take it along.
  const focused = BrowserWindow.getFocusedWindow();
  const parent = viewers.has(focused) ? focused : win;
  settingsWin = appWindow({
    ...(parent && { parent }),
    width: 600,
    height: 460,
    title: t('Settings'),
    minimizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
  });
  settingsWin.loadFile('settings.html');
}

// The main window reopens at its last size and place, and maximized if it was. Other viewer windows aren't reopened,
// and the bundled windows keep their fixed sizes.
// window.json holds only this, so an unreadable or half-written file just means the default 1440×900 next launch.
const BOUNDS = () => path.join(app.getPath('userData'), 'window.json');
function savedBounds() {
  try {
    return JSON.parse(fs.readFileSync(BOUNDS(), 'utf8'));
  } catch {
    return null;
  }
}
function keepBounds(w) {
  let timer;
  let last = null;
  // Normal bounds, so a maximized window unmaximizes to the size it had before.
  const state = () => (w.isMinimized() ? null : { ...w.getNormalBounds(), maximized: w.isMaximized() });
  const save = () => {
    clearTimeout(timer);
    // Fullscreen isn't a size to reopen at. A minimized window has no reliable state, so it writes the last one seen.
    // Only the main window's: another viewer window starts saving once it takes over.
    if (w !== win || w.isDestroyed() || w.isFullScreen()) return;
    const bounds = state() ?? last;
    if (!bounds) return;
    try {
      fs.mkdirSync(path.dirname(BOUNDS()), { recursive: true });
      fs.writeFileSync(BOUNDS(), JSON.stringify(bounds));
    } catch (e) {
      console.warn("Couldn't save the window size:", e.message);
    }
  };
  const later = () => {
    if (!w.isFullScreen()) last = state() ?? last;
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  };
  for (const event of ['resize', 'move', 'maximize', 'unmaximize']) w.on(event, later);
  w.on('close', save);
}

const REPO = 'https://github.com/GA16-24/Litescape';

// Electron labels its roles in English on every OS, so each role item gets a translated label. The role keeps its
// behaviour and shortcut. The submenus are Electron 45's own for editMenu and windowMenu; viewMenu is in menu.js.
function role(name, label) {
  return { role: name, label: t(label, { app: app.name }) };
}
const SEP = { type: 'separator' };

function setupMenu() {
  const mac = process.platform === 'darwin';
  const settings = { label: t('Settings…'), accelerator: 'CmdOrCtrl+,', click: openSettings };
  const testServer = { label: t('Test Server…'), accelerator: 'CmdOrCtrl+Shift+S', click: openServer };
  const schematic = { label: `${t('Open a schematic')}…`, accelerator: 'CmdOrCtrl+O', click: () => openSchematic() };
  const compare = {
    label: `${t('Compare schematics')}…`,
    visible: !!compareSchematics,
    click: () => compareSchematics?.(),
  };
  const farmTest = { label: t('Farm Test…'), accelerator: 'CmdOrCtrl+Shift+F', click: () => openFarm() };
  const updates = { label: t('Check for Updates…'), click: () => updater.open() };
  const newWindow = {
    label: t('New Window'),
    accelerator: 'CmdOrCtrl+N',
    enabled: viewers.size < VIEWERS,
    // On the view of the viewer window in front, or of the main window if another window is.
    click: () => {
      if (hiddenHome) return restoreHome();
      const focused = BrowserWindow.getFocusedWindow();
      const from = viewers.has(focused) ? focused : win;
      openViewer(from?.webContents.getURL(), from);
    },
  };
  const first = mac
    ? {
        label: app.name,
        submenu: [
          role('about', 'About {app}'),
          updates,
          SEP,
          settings,
          farmTest,
          testServer,
          SEP,
          role('services', 'Services'),
          SEP,
          role('hide', 'Hide {app}'),
          role('hideOthers', 'Hide Others'),
          role('unhide', 'Show All'),
          SEP,
          role('quit', 'Quit {app}'),
        ],
      }
    : {
        label: t('File'),
        submenu: [
          newWindow,
          schematic,
          compare,
          SEP,
          settings,
          farmTest,
          testServer,
          SEP,
          process.platform === 'win32' ? role('quit', 'Exit') : role('quit', 'Quit'),
        ],
      };
  const file = mac && {
    label: t('File'),
    submenu: [newWindow, schematic, compare, SEP, role('close', 'Close Window')],
  };
  const edit = {
    ...role('editMenu', 'Edit'),
    submenu: [
      role('undo', 'Undo'),
      role('redo', 'Redo'),
      SEP,
      role('cut', 'Cut'),
      role('copy', 'Copy'),
      role('paste', 'Paste'),
      ...(mac
        ? [
            role('pasteAndMatchStyle', 'Paste and Match Style'),
            role('delete', 'Delete'),
            role('selectAll', 'Select All'),
            SEP,
            {
              label: t('Substitutions'),
              submenu: [
                role('showSubstitutions', 'Show Substitutions'),
                SEP,
                role('toggleSmartQuotes', 'Smart Quotes'),
                role('toggleSmartDashes', 'Smart Dashes'),
                role('toggleTextReplacement', 'Text Replacement'),
              ],
            },
            {
              label: t('Speech'),
              submenu: [role('startSpeaking', 'Start Speaking'), role('stopSpeaking', 'Stop Speaking')],
            },
          ]
        : [role('delete', 'Delete'), SEP, role('selectAll', 'Select All')]),
    ],
  };
  const windowMenu = {
    ...role('windowMenu', 'Window'),
    submenu: [
      role('minimize', 'Minimize'),
      role('zoom', 'Zoom'),
      ...(mac ? [SEP, role('front', 'Bring All to Front')] : [role('close', 'Close')]),
      // macOS lists every window here by itself. Elsewhere the viewer windows are listed by title.
      ...(mac || !viewers.size
        ? []
        : [
            SEP,
            ...[...viewers.keys()].map((w) => ({
              label: w.getTitle().replaceAll('&', '&&'), // a lone & would underline the next letter
              click: () => {
                if (w.isDestroyed()) return;
                if (w.isMinimized()) w.restore();
                if (w === hiddenHome) restoreHome();
                w.focus();
              },
            })),
          ]),
    ],
  };
  // Issue forms prefill text fields from the query parameter named after their id in bug_report.yml.
  const os = `${{ darwin: 'macOS', win32: 'Windows' }[process.platform] ?? 'Linux'} ${process.getSystemVersion()}`;
  const system = `Desktop app ${app.getVersion()}, ${os}`;
  const bugForm = `${REPO}/issues/new?${new URLSearchParams({ template: 'bug_report.yml', system })}`;
  const help = {
    ...role('help', 'Help'),
    submenu: [
      { label: t('Litescape Wiki'), click: () => openOutside(`${REPO}/wiki`) },
      { label: t('Report a Bug…'), click: () => openOutside(bugForm) },
      ...(process.platform === 'darwin' ? [] : [SEP, updates]),
    ],
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([first, file, edit, viewMenu(process.platform, role), windowMenu, help].filter(Boolean)),
  );
}

// The viewer's address while the game runs, or null while every viewer window shows the waiting page.
let current = null;

// Shows the viewer while the game runs and the waiting page otherwise, back on the view it had if the game comes
// back on the same port. The hash holds the view and the query the server (app.js), so each window keeps its own.
function follow(w) {
  const v = viewers.get(w);
  const at = w.webContents.getURL();
  if (/^https?:/.test(at)) v.last = at;
  const url = resume(v.last, current);
  (url ? w.loadURL(url) : w.loadFile('waiting.html')).catch(() => {});
}

/** Opens a viewer window on `at`, a viewer address, placed just off `from`. Null once VIEWERS are open. */
function openViewer(at = null, from = null) {
  if (updater?.installing() || viewers.size >= VIEWERS) return null;
  const n = freeNumber(new Set([...viewers.values()].map((v) => v.n)));
  // The main window opens at its saved bounds. Bounds on a monitor that's gone (or garbage) fall back to the default
  // size, placed by the OS. Another window opens a little below and right of the one it came from.
  const visible = !pending.length;
  const saved = win ? null : savedBounds();
  const near = from && !from.isDestroyed() && from.getNormalBounds();
  const w = appWindow({
    show: visible,
    width: 1440,
    height: 900,
    ...(fits(saved, screen.getAllDisplays()) && { x: saved.x, y: saved.y, width: saved.width, height: saved.height }),
    ...(near && { x: near.x + 28, y: near.y + 28, width: near.width, height: near.height }),
    title: windowTitle('Litescape', n),
    backgroundColor: '#171a21',
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
  });
  viewers.set(w, { n, last: at });
  win ??= w;
  if (!visible) hiddenHome = w;
  w.on('show', () => {
    if (hiddenHome === w) hiddenHome = null;
  });
  const trackBounds = () => {
    if (saved?.maximized === true) w.maximize();
    keepBounds(w);
  };
  if (visible) trackBounds();
  else w.once('show', trackBounds);
  w.on('page-title-updated', (e, title) => {
    e.preventDefault();
    w.setTitle(windowTitle(title, n));
    if (process.platform !== 'darwin') setupMenu(); // the Window menu lists the titles
  });
  w.on('closed', () => {
    if (hiddenHome === w) hiddenHome = null;
    viewers.delete(w);
    // Quitting closes every window: the main window's bounds are saved by then, and no other window takes over.
    if (win === w) win = quitting ? null : (viewers.keys().next().value ?? null);
    setupMenu();
  });
  // A ⌘/Ctrl-clicked view link (a portal row's) opens in a new viewer window, like a sidebar row. Others, and any link
  // once the cap is reached, go to the browser.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (!(current && url.startsWith(current) && openViewer(url, w))) openOutside(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    // The data: page is recover.js's error page, whose Try again goes back to the waiting page too.
    if ((current && url.startsWith(current)) || w.webContents.getURL().startsWith('data:')) return;
    e.preventDefault();
    openOutside(url);
  });
  follow(w);
  setupMenu(); // New Window turns off at the cap, and the Window menu lists the new window
  return w;
}

app.whenReady().then(async () => {
  setupTheme();
  await setupLang();
  ready = true;
  openViewer();
  setupInstaller();
  for (const target of pendingCloud.values()) routeCloud(target);
  pendingCloud.clear();
  updater = setupUpdates(viewers, () => changes > 0 || opening.length > 0 || server.state !== 'stopped');
  // The viewer asks to show a view in a new window. Like setTheme, this is the one call a viewer page may make: it can
  // only open its own address with another hash, which a new window could load anyway. False at the cap.
  ipcMain.handle('open-window', (e, hash) => {
    const from = BrowserWindow.fromWebContents(e.sender);
    const url = e.senderFrame?.url;
    if (!viewers.has(from) || !current || !url?.startsWith(current) || typeof hash !== 'string') return false;
    const at = new URL(url);
    at.hash = hash;
    return !!openViewer(at.href, from);
  });

  // Follows the requested client port, or the first running game on 8723-8732.
  let polling = false;
  let pollAgain = false;
  const tick = async () => {
    if (polling) {
      pollAgain = true;
      return;
    }
    polling = true;
    clearTimeout(pollTimer);
    try {
      do {
        pollAgain = false;
        const wanted = requested;
        requested = null;
        let url = null;
        if (wanted && (await alive(wanted, true))) url = wanted;
        else if (current && (await alive(current, true))) url = current;
        else url = await findViewer();
        if (requested) {
          pollAgain = true;
          continue;
        }
        if (!updater.installing() && url !== current) {
          current = url;
          for (const w of viewers.keys()) follow(w);
          if (current) restoreHome();
        }
      } while (pollAgain);
    } finally {
      polling = false;
      if (!quitting) pollTimer = setTimeout(tick, 2000);
    }
  };
  poll = tick;
  tick();
});

app.on('window-all-closed', () => app.quit());
// Quitting saves and stops the test server first, so its world isn't cut off mid-write.
app.on('before-quit', (e) => {
  if (updater?.blocked()) {
    e.preventDefault();
    return;
  }
  quitting = true;
  clearTimeout(pollTimer);
  if (!server.running) return;
  e.preventDefault();
  server.stop().then(() => app.quit());
});

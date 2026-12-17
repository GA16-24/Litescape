import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  Notification,
  nativeTheme,
  screen,
  shell,
} from 'electron';
import { addBackForward } from './backforward.js';
import { fits } from './bounds.js';
import { argFiles } from './farm.js';
import { setupFarm } from './farmwindow.js';
import { choose, lang, t, use } from './i18n.js';
import {
  bundledMods,
  createInstance,
  defaultRoots,
  install,
  installDeps,
  mcBase,
  mcBases,
  modFor,
  scan,
  shouldUpdate,
  uninstall,
} from './instances.js';
import { acceptEula, eulaAccepted, findJava, javaDirs, LocalServer } from './localserver.js';
import { viewMenu } from './menu.js';
import { reloadOnCrash } from './recover.js';
import { readList, writeList } from './savefile.js';
import { check, DAY, DOWNLOAD, firstNotice, newer, report } from './update.js';
import { freeNumber, resume, VIEWERS, windowTitle } from './windows.js';

// The mod serves the viewer on the first free port in 8723-8732 (WebServer.java).
const PORTS = Array.from({ length: 10 }, (_, i) => 8723 + i);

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

// macOS: the traffic lights sit in the viewer's top row, so that row drags the window. Selectors beat style.css on
// specificity, since Electron puts this sheet first. Zooming out doesn't scale the traffic lights, so the row and inset
// never drop below their 100% size (--zoom from preload.cjs). The sidebar grows by what the inset gains (style.css's
// 264px and 288px minus 84px), so the brand still fits.
const MAC_CHROME = `
  :root { --mac-inset: max(84px, 84px / var(--zoom, 1)); --mac-bar: max(52px, 52px / var(--zoom, 1)); }
  .app .brand, .app .topbar { -webkit-app-region: drag; height: var(--mac-bar); box-sizing: border-box; }
  .sidebar .brand { padding: 0 14px 0 var(--mac-inset); }
  .app.no-sidebar .topbar { padding-left: var(--mac-inset); }
  .app:not(.no-sidebar) { grid-template-columns: calc(180px + var(--mac-inset)) minmax(0, 1fr); }
  .sidebar .server-menu { max-height: min(420px, calc(100vh - var(--mac-bar) - 58px)); }
  @media (width > 900px) { .app .inspector { top: calc(var(--mac-bar) + 12px); max-height: calc(100% - var(--mac-bar) - 24px); } }
  @media (max-width: 900px) { .app .sidebar { width: calc(204px + var(--mac-inset)); } }
  button, input, select, a, dialog, [role=button], [tabindex] { -webkit-app-region: no-drag; }
`;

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
if (!app.requestSingleInstanceLock()) app.exit();
// Windows shows notifications only for the ID the installer gave the Start Menu shortcut (appId in package.json).
if (process.platform === 'win32') app.setAppUserModelId('dev.ga16.litescape');
if (app.isPackaged) app.setAsDefaultProtocolClient('litescape');
// win is the main viewer window: the one whose size is remembered and that a second launch brings forward. If it
// closes, the oldest other viewer window takes over. viewers maps every viewer window, win too, to its number and the
// last viewer address it showed.
let win = null;
const viewers = new Map();
let quitting = false;
function show() {
  // Every viewer window was closed while Farm Test or Settings kept the app open: open one. Not before ready or mid-quit.
  if (!win) return void (app.isReady() && !quitting && openViewer());
  if (win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
// Schematic files the OS hands the app: double-clicked, picked with Open With, or dropped on its Dock icon or program
// file. macOS sends open-file, even before the app is ready; Windows and Linux put them in the arguments of a launch,
// and a second launch passes its arguments here. They wait in `pending` until the file viewer can open them.
// A run from source (`electron .`) has the app's own path after the program's, so that one isn't a file to open.
const launchFiles = (argv, cwd) => argFiles(process.defaultApp ? argv.slice(1) : argv, cwd);
let pending = launchFiles(process.argv, process.cwd());
let openFiles = (paths) => pending.push(...paths);
app.on('second-instance', (_e, argv, cwd) => {
  const files = launchFiles(argv, cwd);
  if (files.length) openFiles(files);
  else show();
});
// macOS sends one open-file per file, all at once, so they're gathered into one call: one dialog for any that fail.
const opening = [];
app.on('open-file', (e, file) => {
  e.preventDefault();
  if (!opening.length) setTimeout(() => openFiles(opening.splice(0)));
  opening.push(file);
});
// The viewer shows its own notifications (the web Notification API). A click on one raises the window that showed it,
// which a page can't do by itself when Minecraft is in front.
ipcMain.on('focus', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!viewers.has(w)) return;
  if (w.isMinimized()) w.restore();
  w.show();
  if (process.platform === 'darwin') app.focus({ steal: true }); // elsewhere focus() is enough
  w.focus();
});
app.on('open-url', (e) => {
  e.preventDefault();
  show();
});

// Packaged builds carry the mod jar as a resource (see extraResources); `npm start` uses the Gradle output.
const MOD_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'mod')
  : path.join(import.meta.dirname, '../build/libs');
const FOLDERS = () => path.join(app.getPath('userData'), 'folders.json');

// A file that can't be read or moved aside lists no folders, and saveFolders() won't write over it.
function folders() {
  try {
    return readList(FOLDERS());
  } catch {
    return [];
  }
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

function setupInstaller() {
  const mods = bundledMods(MOD_DIR);
  // New instances get the newest Minecraft version the app has a jar for.
  const newest = mcBases(mods).at(-1);
  // Every jar carries the same mod version, followed by +<Minecraft line>.
  const version = mods[0]?.version.split('+')[0];
  let known = new Map();
  const list = () => {
    const instances = scan(defaultRoots(), folders(), mods);
    // Keeps installed copies current and on the right Minecraft line, so updating the app updates the mod.
    for (const i of instances) {
      if (i.blocker || !i.mod || !shouldUpdate(i.installed, i.mod.version)) continue;
      try {
        install(i.dir, i.mod);
        i.installed = i.mod.version;
      } catch (e) {
        console.warn(`Couldn't update the mod in ${i.dir}:`, e.message); // usually the game has the jar open
      }
    }
    // Profiles can share a folder. Reversed so the first row wins, and scan sorts the installable ones first.
    known = new Map(instances.toReversed().map((i) => [i.dir, i]));
    return { mod: version && { version }, instances };
  };
  // Only folders from the last scan, so the page can't write mods anywhere else.
  const checked = (dir) => {
    if (!known.has(dir)) throw new Error('Unknown instance folder');
    return known.get(dir);
  };
  // Dependencies first: Litescape alone stops the game from starting if Fabric API is missing.
  const installAll = async (dir, mc) => {
    const mod = modFor(mods, mc);
    if (!mod) throw new Error(t('This build has no mod jar for Minecraft {mc}', { mc }));
    await installDeps(dir, mc);
    install(dir, mod);
  };
  handle('instances', list);
  handle('install', async (dir) => {
    const i = checked(dir);
    if (i.blocker) throw new Error(i.blocker);
    await installAll(i.dir, i.mc);
    return list();
  });
  handle('create-instance', async () => {
    if (!newest) throw new Error(t('This build has no mod jar'));
    await installAll(await createInstance(defaultRoots().vanilla[0], newest), newest);
    return list();
  });
  handle('uninstall', (dir) => {
    uninstall(checked(dir).dir);
    return list();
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
  setupServer(modFor(mods, newest), mods); // the test server runs the newest Minecraft the app has a jar for
}

const SERVER_DIR = () => path.join(app.getPath('userData'), 'server');
let serverWin = null;
const server = new LocalServer(
  (msg) => serverWin?.isDestroyed() === false && serverWin.webContents.send('server', msg),
);

let openFarm = () => {};
let openSchematic = () => {};
function setupServer(mod, mods) {
  const startServer = async () => {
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
  };
  // Scanning reads every mod jar, so the schematic file list rescans the instances at most every 30 seconds.
  const dirs = { at: 0, list: [] };
  const instanceDirs = () => {
    if (Date.now() - dirs.at > 30000) {
      dirs.at = Date.now();
      try {
        dirs.list = scan(defaultRoots(), folders(), mods).map((i) => i.dir);
      } catch (e) {
        // The installer reports discovery errors. Files opened directly need no instance.
        console.warn("Couldn't list instance schematics:", e.message);
        dirs.list = [];
      }
    }
    return dirs.list;
  };
  const farm = setupFarm({ mod, server, serverDir: SERVER_DIR, startServer, instanceDirs, openOutside });
  openFarm = () => farm.openFarm();
  openSchematic = () => farm.pickSchematic();
  openFiles = farm.openFiles;
  if (pending.length) openFiles(pending);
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
  serverWin = new BrowserWindow({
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
  settingsWin = new BrowserWindow({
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

// The waiting page shows a newer release with a Download button. The game can open the app straight into the viewer,
// so a player who always starts there may never see that page: one notification per version covers them.
let checkForUpdates = () => {};
function setupUpdates() {
  const file = path.join(app.getPath('userData'), 'update.json');
  const current = app.getVersion();
  let found = Promise.resolve(null);
  let note = null; // kept, or Electron may collect it and drop its click handler
  let checking = null; // a second click while a check runs doesn't stack a second dialog
  const auto = () => {
    found = check(file)
      .then((latest) => newer(current, latest))
      .catch(() => null); // offline, rate limited or behind a proxy, with nothing cached: try again next time
    found.then((version) => {
      if (!version || !Notification.isSupported() || !firstNotice(file, version)) return;
      note = new Notification({
        title: t('Litescape {version} is out', { version }),
        body: t('Click to open the download page.'),
      });
      note.on('click', () => openOutside(DOWNLOAD));
      note.show();
    });
  };
  auto();
  setInterval(auto, DAY);
  handle('update', async () => {
    const version = await found;
    return version && { version, current };
  });
  const manual = async () => {
    // The window the player asked from. The main window may be closed while Farm Test is open.
    const parent = BrowserWindow.getFocusedWindow();
    let latest, error;
    try {
      latest = await check(file, true);
      found = Promise.resolve(newer(current, latest));
    } catch (e) {
      error = e;
    }
    const box = report(current, latest, error);
    const { response } = await (parent && !parent.isDestroyed()
      ? dialog.showMessageBox(parent, box)
      : dialog.showMessageBox(box));
    if (box.download && response === 0) openOutside(DOWNLOAD);
  };
  checkForUpdates = () => (checking ??= manual().finally(() => (checking = null)));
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
  const farmTest = { label: t('Farm Test…'), accelerator: 'CmdOrCtrl+Shift+F', click: () => openFarm() };
  const updates = { label: t('Check for Updates…'), click: () => checkForUpdates() };
  const newWindow = {
    label: t('New Window'),
    accelerator: 'CmdOrCtrl+N',
    enabled: viewers.size < VIEWERS,
    // On the view of the viewer window in front, or of the main window if another window is.
    click: () => {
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
          SEP,
          settings,
          farmTest,
          testServer,
          SEP,
          process.platform === 'win32' ? role('quit', 'Exit') : role('quit', 'Quit'),
        ],
      };
  const file = mac && { label: t('File'), submenu: [newWindow, schematic, SEP, role('close', 'Close Window')] };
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
  if (viewers.size >= VIEWERS) return null;
  const n = freeNumber(new Set([...viewers.values()].map((v) => v.n)));
  // The main window opens at its saved bounds. Bounds on a monitor that's gone (or garbage) fall back to the default
  // size, placed by the OS. Another window opens a little below and right of the one it came from.
  const saved = win ? null : savedBounds();
  const near = from && !from.isDestroyed() && from.getNormalBounds();
  const w = new BrowserWindow({
    width: 1440,
    height: 900,
    ...(fits(saved, screen.getAllDisplays()) && { x: saved.x, y: saved.y, width: saved.width, height: saved.height }),
    ...(near && { x: near.x + 28, y: near.y + 28, width: near.width, height: near.height }),
    title: windowTitle('Litescape', n),
    backgroundColor: '#171a21',
    ...(process.platform === 'darwin' && { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 } }),
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
  });
  viewers.set(w, { n, last: at });
  win ??= w;
  if (saved?.maximized === true) w.maximize();
  keepBounds(w);
  if (process.platform === 'darwin') w.webContents.on('dom-ready', () => w.webContents.insertCSS(MAC_CHROME));
  w.on('page-title-updated', (e, title) => {
    e.preventDefault();
    w.setTitle(windowTitle(title, n));
    if (process.platform !== 'darwin') setupMenu(); // the Window menu lists the titles
  });
  w.on('closed', () => {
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
  openViewer();
  setupInstaller();
  setupUpdates();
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

  // Follows the game if it restarts on another port.
  const tick = async () => {
    const url = current && (await alive(current, true)) ? current : await findViewer();
    if (url !== current) {
      current = url;
      for (const w of viewers.keys()) follow(w);
    }
    setTimeout(tick, 2000);
  };
  tick();
});

app.on('window-all-closed', () => app.quit());
// Quitting saves and stops the test server first, so its world isn't cut off mid-write.
app.on('before-quit', (e) => {
  quitting = true;
  if (!server.running) return;
  e.preventDefault();
  server.stop().then(() => app.quit());
});

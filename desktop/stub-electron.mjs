// Just enough of Electron to run main.js under plain Node in windows.test.mjs. `stub` holds what the app did.
import { EventEmitter } from 'node:events';
import { pathToFileURL } from 'node:url';

export const stub = { userData: '', menu: null, focused: null, appFocus: [], handlers: {}, listeners: {}, opened: [] };

class Contents extends EventEmitter {
  constructor(owner) {
    super();
    this.owner = owner;
    this.url = '';
  }
  getURL = () => this.url;
  loadURL = (url) => {
    this.url = url;
    return Promise.resolve();
  };
  setWindowOpenHandler(fn) {
    this.openHandler = fn;
  }
  insertCSS() {}
  send() {}
  reload() {}
  isDestroyed = () => this.owner.destroyed;
}

export class BrowserWindow extends EventEmitter {
  static all = [];
  static getAllWindows = () => BrowserWindow.all.filter((w) => !w.destroyed);
  static getFocusedWindow = () => stub.focused;
  static fromWebContents = (wc) => wc.owner;
  constructor(opts) {
    super();
    this.opts = opts;
    this.visible = opts.show !== false;
    this.title = opts.title;
    this.destroyed = false;
    this.webContents = new Contents(this);
    BrowserWindow.all.push(this);
    app.emit('browser-window-created', {}, this);
  }
  loadFile(file) {
    return this.webContents.loadURL(`file:///app/${file}`);
  }
  loadURL(url) {
    return this.webContents.loadURL(url);
  }
  getTitle = () => this.title;
  getChildWindows = () => BrowserWindow.getAllWindows().filter((w) => w.opts.parent === this);
  setTitle(title) {
    this.title = title;
  }
  getNormalBounds = () => ({
    x: this.opts.x ?? 100,
    y: this.opts.y ?? 100,
    width: this.opts.width,
    height: this.opts.height,
  });
  isDestroyed = () => this.destroyed;
  isMinimized = () => false;
  isMaximized = () => false;
  isFullScreen = () => false;
  maximize() {}
  restore() {}
  isVisible = () => !this.destroyed && this.visible;
  show() {
    this.visible = true;
    this.emit('show');
  }
  hide() {
    this.visible = false;
    this.emit('hide');
  }
  focus() {
    stub.focused = this;
  }
  close() {
    this.emit('close', {});
    this.destroyed = true;
    if (stub.focused === this) stub.focused = null;
    this.emit('closed');
  }
}

class App extends EventEmitter {
  isPackaged = false;
  name = 'Litescape';
  commandLine = { getSwitchValue: () => 'stub' };
  getPath = () => stub.userData;
  setPath() {}
  getVersion = () => '0.0.0';
  getPreferredSystemLanguages = () => ['en'];
  requestSingleInstanceLock = () => true;
  whenReady = () => Promise.resolve();
  isReady = () => true;
  setAsDefaultProtocolClient() {}
  setAppUserModelId() {}
  focus(opts) {
    stub.appFocus.push(opts ?? null);
  }
  quit() {}
  exit() {}
}
export const app = new App();

export const ipcMain = {
  handle: (channel, fn) => {
    stub.handlers[channel] = fn;
  },
  on: (channel, fn) => {
    stub.listeners[channel] = fn;
  },
};
export const Menu = {
  buildFromTemplate: (template) => ({ template, popup() {} }),
  setApplicationMenu: (menu) => {
    stub.menu = menu;
  },
};
export const nativeTheme = { themeSource: 'system' };
export const nativeImage = {};
export const screen = { getAllDisplays: () => [] };
export const shell = { openExternal: (url) => stub.opened.push(url), openPath: async () => '' };
export const dialog = { showOpenDialog: async () => ({ canceled: true }), showMessageBox: async () => ({}) };
export const clipboard = { writeText() {} };
export const Notification = { isSupported: () => false };
export const powerSaveBlocker = { start: () => 0, stop() {} };
export const protocol = { registerSchemesAsPrivileged() {} };
const fakeSession = () => ({ protocol: { handle() {} }, registerPreloadScript() {} });
export const session = { defaultSession: fakeSession(), fromPartition: fakeSession };
// readfile.js's process, run in this one: answers its first message as the real one would.
export const utilityProcess = {
  fork(file) {
    const child = new EventEmitter();
    child.kill = () => queueMicrotask(() => child.emit('exit', 0));
    child.postMessage = async (data) => {
      const parentPort = new EventEmitter();
      parentPort.postMessage = (m) => child.emit('message', m);
      globalThis.process.parentPort = parentPort;
      await import(`${pathToFileURL(file).href}?${Math.random()}`);
      parentPort.emit('message', { data });
    };
    return child;
  },
};
export const net = { request: (options) => stub.request(options) };

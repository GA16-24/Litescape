const { contextBridge, ipcRenderer, webFrame } = require('electron');

// For MAC_CHROME in main.js. Zooming changes the viewport's size in CSS pixels, so it fires resize.
const zoom = () => document.documentElement.style.setProperty('--zoom', webFrame.getZoomFactor());
addEventListener('DOMContentLoaded', zoom);
addEventListener('resize', zoom);

// main.js only answers these from the bundled pages (waiting, settings, server), apart from setTheme, setLang,
// openWindow and focus, which the viewer sends.
contextBridge.exposeInMainWorld('litescape', {
  instances: () => ipcRenderer.invoke('instances'),
  install: (dir) => ipcRenderer.invoke('install', dir),
  uninstall: (dir) => ipcRenderer.invoke('uninstall', dir),
  createInstance: () => ipcRenderer.invoke('create-instance'),
  addFolder: () => ipcRenderer.invoke('add-folder'),
  folders: () => ipcRenderer.invoke('folders'),
  version: () => ipcRenderer.invoke('version'),
  lang: () => ipcRenderer.invoke('lang'),
  removeFolder: (dir) => ipcRenderer.invoke('remove-folder', dir),
  openServer: () => ipcRenderer.invoke('open-server'),
  openFarm: () => ipcRenderer.invoke('open-farm'),
  openSchematic: () => ipcRenderer.invoke('open-schematic'),
  server: () => ipcRenderer.invoke('server'),
  startServer: (agree) => ipcRenderer.invoke('server-start', agree),
  stopServer: () => ipcRenderer.invoke('server-stop'),
  serverCommand: (cmd) => ipcRenderer.invoke('server-command', cmd),
  serverFolder: () => ipcRenderer.invoke('server-folder'),
  onServer: (fn) => ipcRenderer.on('server', (_e, msg) => fn(msg)),
  update: () => ipcRenderer.invoke('update'),
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  setLang: (lang) => ipcRenderer.send('lang', lang),
  openWindow: (hash) => ipcRenderer.invoke('open-window', hash),
  focus: () => ipcRenderer.send('focus'),
});

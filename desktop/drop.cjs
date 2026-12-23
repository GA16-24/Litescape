// Every page in the app: files dropped on the window open in the file viewer (openFiles in farmwindow.js) instead
// of the window navigating to them. Only trusted drops of files on disk count, so a page's script can't fake one.
const { ipcRenderer, webFrame, webUtils } = require('electron');

// For MAC_CHROME in chrome.js. Zooming changes the viewport's size in CSS pixels, so it fires resize.
const zoom = () => document.documentElement.style.setProperty('--zoom', webFrame.getZoomFactor());
addEventListener('DOMContentLoaded', zoom);
addEventListener('resize', zoom);

const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => {
  if (hasFiles(e)) e.preventDefault();
});
addEventListener('drop', (e) => {
  if (!e.isTrusted || !hasFiles(e)) return;
  e.preventDefault();
  const paths = [...e.dataTransfer.files].map((f) => webUtils.getPathForFile(f)).filter(Boolean);
  if (paths.length) ipcRenderer.send('open-files', paths);
});

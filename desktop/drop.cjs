// Every page in the app: files dropped on the window open in the Farm Test window (openFiles in farmwindow.js) instead
// of the window navigating to them. Only trusted drops of files on disk count, so a page's script can't fake one.
const { ipcRenderer, webUtils } = require('electron');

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

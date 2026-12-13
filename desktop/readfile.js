// Reads one schematic for farmwindow.js in a process of its own. A big build's file takes hundreds of MB while it's
// read, and all of it goes back to the system when farmwindow.js ends this process, instead of staying in the app's.
import { readSchematic } from './litematic.js';

process.parentPort.once('message', ({ data: file }) => {
  try {
    process.parentPort.postMessage({ s: readSchematic(file) });
  } catch (e) {
    process.parentPort.postMessage({ error: e.message, code: e.code });
  }
});

import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { t, use } from './i18n.js';
import { scan } from './instances.js';
import { localHints } from './running.js';

if (!isMainThread) {
  parentPort.on('message', async ({ roots, folders, mods, language, running, includeOwners }) => {
    await use(language);
    if (running) {
      const { games, pcl } = localHints();
      roots.running = games;
      roots.pcl = pcl;
    }
    parentPort.postMessage(scan(roots, folders, mods, includeOwners));
  });
}

// Reuse the worker so a locked Modrinth index can fall back to its last known library.
let worker;
let pending;
export function refresh(request, fresh = false) {
  const key = JSON.stringify(request);
  if (pending)
    return !fresh && pending.key === key ? pending.result : pending.result.then(() => refresh(request, fresh));
  worker ??= new Worker(new URL('./scan-worker.js', import.meta.url));
  const result = new Promise((resolve, reject) => {
    const timeout = setTimeout(failed, 15000);
    function done() {
      clearTimeout(timeout);
      worker.off('message', doneScanning);
      worker.off('error', failed);
      worker.off('exit', failed);
      worker.unref();
      pending = null;
    }
    function doneScanning(instances) {
      done();
      resolve(instances);
    }
    function failed() {
      done();
      worker.terminate();
      worker = null;
      reject(new Error(t('Minecraft instance search failed')));
    }
    worker.ref();
    worker.once('message', doneScanning);
    worker.once('error', failed);
    worker.once('exit', failed);
    worker.postMessage(request);
  });
  pending = { key, result };
  return result;
}

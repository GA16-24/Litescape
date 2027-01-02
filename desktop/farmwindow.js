// The file viewer and Farm Test share the bundled mod's viewer and a private litescape-app:// session.
// Its API has no network port and isn't available to the app's other pages.

import { hash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Notification,
  nativeTheme,
  powerSaveBlocker,
  protocol,
  screen,
  session,
  utilityProcess,
} from 'electron';
import { fits } from './bounds.js';
import { appWindow } from './chrome.js';
import { downloadNames } from './download-names.js';
import {
  blockOf,
  blocksDir,
  blocksOf,
  blockTable,
  farmNotice,
  farmRunning,
  jobOf,
  keepAwake,
  SCHEMATIC,
  schematicFiles,
  sectionsBody,
  unlessLost,
  viewOf,
} from './farm.js';
import { gameNames, gameRoots } from './game-names.js';
import { choose, lang, t, use } from './i18n.js';
import { mcBase, readZipEntry } from './instances.js';
import { DAMAGED, TOO_BIG, TOO_LARGE, TOO_MANY_BLOCKS, TOO_MANY_KINDS } from './litematic.js';
import { acceptEula, eulaAccepted } from './localserver.js';
import { readList, writeList } from './savefile.js';

const SCHEME = 'litescape-app';
const ORIGIN = `${SCHEME}://viewer`;
const PARTITION = 'persist:farm-test'; // persisted, so the viewer keeps its theme and language
// Before app ready: a standard, secure scheme lets the page use fetch, workers and relative URLs like a website.
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const sameFile = (first, second) => first?.dev === second?.dev && first?.ino === second?.ino;
const sameVersion = (a, b) => sameFile(a, b) && a.ctimeNs === b.ctimeNs && a.mtimeNs === b.mtimeNs && a.size === b.size;
const canSaveReplacements = (file) => /\.litematic$/i.test(file.path);
const entry = (file) => fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });

function writeCopy(dest, previous, out, publish) {
  if (previous) fs.accessSync(dest, fs.constants.W_OK);
  const dir = fs.mkdtempSync(path.join(path.dirname(dest), '.litescape-'));
  try {
    const tmp = path.join(dir, 'copy');
    fs.writeFileSync(tmp, out, { flag: 'wx', flush: true, mode: previous ? Number(previous.mode & 0o777n) : 0o666 });
    if (publish) publish(tmp);
    else {
      if (!sameFile(previous, entry(dest))) throw new Error('Destination changed');
      fs.renameSync(tmp, dest);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * mod: the bundled mod jar, from bundledMod(). server: the LocalServer. startServer(): starts it. instanceDirs(): the
 * game folders found, whose schematics/ folders are listed. openOutside(url): opens a link in the browser.
 */
export function setupFarm({
  mod,
  server,
  serverDir,
  startServer,
  instanceDirs,
  folders = () => [],
  openOutside,
  withWork = (fn) => fn(),
  fileOpened,
}) {
  const OPENED = () => path.join(app.getPath('userData'), 'schematics.json');
  // A file that can't be read or moved aside lists none; the save below rereads it and won't write over it.
  const opened = () => {
    try {
      return readList(OPENED());
    } catch {
      return [];
    }
  };
  // The page polls state every second; walking the folders every few seconds is plenty.
  let listed = { at: 0, files: [] };
  let farmWin = null;
  let fileWin = null;
  let fileReady;
  const files = () => {
    if (Date.now() - listed.at > 3000) {
      const extra = opened();
      // Opening a file in one window can push the other window's file out of the 50 most recent.
      for (const win of [fileWin, farmWin]) {
        if (!win || win.isDestroyed()) continue;
        const url = win.webContents.getURL();
        const current = listed.files.find((f) => url.endsWith(`#/file/${f.id}`));
        if (current && !extra.includes(current.path)) extra.push(current.path);
      }
      listed = {
        at: Date.now(),
        files: schematicFiles(
          // Litematica's folder, and WorldEdit's for .schem files.
          instanceDirs().flatMap((d) => [
            path.join(d, 'schematics'),
            path.join(d, 'config', 'worldedit', 'schematics'),
          ]),
          extra,
        ),
      };
    }
    return listed.files;
  };
  /** How blocks look in the game, or null while it hasn't saved that, or not whole. The window shows the open look then. */
  const table = () => {
    try {
      return mod && blockTable(blocksDir(mcBase(mod.mc)));
    } catch {
      return null;
    }
  };
  let look = null;
  const openLook = () => (look ??= import('./openlook.js'));
  let run = null; // the test this window started: { id, name, modified, state, error }, until the server reports on it
  // A later console job can report while the window still shows the result of its own job.
  const latest = () =>
    run &&
    unlessLost(
      run.report ?? run,
      server,
      run.sentTo,
      t('The test server stopped. Its log is in the Test Server window'),
    );

  const focused = () => farmWin !== null && !farmWin.isDestroyed() && farmWin.isFocused();
  let note = null; // kept, or Electron may collect it and drop its click handler
  function noticeEnd() {
    const f = latest();
    const n = f && !run.noticed && farmNotice(f, run.name, focused());
    if (!n) return;
    run.noticed = true; // once per run, even if the player saw it end
    if (!n.show || !Notification.isSupported()) return;
    note = new Notification({ title: n.title, body: n.body });
    note.on('click', () => {
      // The player is in another app. Elsewhere app.focus() would raise the main window too.
      if (process.platform === 'darwin') app.focus({ steal: true });
      openFarm();
    });
    note.show();
  }
  const stopAccepted = (execution) => server.send(`litweb-farm stop ${execution}`);
  server.on('farm', (report) => {
    if (run?.state !== 'sent' || run.sentTo !== server.starts) return;
    const previous = run.report;
    // Older servers deliver the error message in a second report.
    const detail =
      previous?.state === 'error' && previous.error == null && report.state === 'error' && report.error != null;
    if (!detail && !farmRunning(latest(), server, run.sentTo)) return;
    if (previous?.execution && previous.execution !== report.execution) return;
    const refused = report.state === 'busy' || report.rejected;
    if (report.id !== run.jobId && !(report.state === 'error' && report.id == null)) return;
    if (refused && run.report) return;
    run.report = { ...report, id: run.id, state: refused ? 'error' : report.state };
    if (run.stopPending && report.execution && farmRunning(run.report, server, run.sentTo)) {
      run.stopPending = false;
      stopAccepted(report.execution);
    }
    noticeEnd();
    awake();
  });
  server.on('crashed', noticeEnd);

  const farmStatus = () => {
    const f = latest();
    // modified: the file's version the run used, so the page doesn't show its results on an edited file
    return {
      ...(f || {}),
      modified: run?.modified,
      server: server.state,
      load: server.load,
      eula: eulaAccepted(serverDir()),
    };
  };

  // A test can run for many minutes, and a sleeping computer suspends the server. Only while this window is open.
  const awake = keepAwake(
    powerSaveBlocker,
    () => farmWin !== null && !farmWin.isDestroyed() && farmRunning(farmStatus(), server, run?.sentTo),
  );

  // The file read last, { path, stat, s: a promise of it }, so opening one (checked, then its view, then its
  // blocks) reads it once. Let go once its blocks are sent, or after a minute if they never are: they can be 512 MB.
  let held = null;
  let release;
  function readOnce(p, fresh = false) {
    const stat = fs.statSync(p, { bigint: true });
    if (fresh || held?.path !== p || !sameVersion(held.stat, stat)) {
      const s = readApart(p);
      held = { path: p, stat, s };
      s.catch(() => {
        if (held?.s === s) held = null; // the next try reads it again
      });
    }
    clearTimeout(release);
    release = setTimeout(() => {
      held = null;
    }, 60_000);
    return held;
  }

  /** Read in readfile.js's process, so what reading takes leaves with it. */
  const readApart = (p) => apart(p).then((m) => m.s);
  function apart(data) {
    return new Promise((resolve, reject) => {
      const child = utilityProcess.fork(path.join(import.meta.dirname, 'readfile.js'), [], {
        serviceName: 'Schematic reader',
      });
      child.once('message', (m) => {
        child.kill();
        if (m.error) reject(Object.assign(new Error(m.error), { code: m.code }));
        else resolve(m);
      });
      child.once('error', () => {}); // V8 gave up, out of memory most likely: 'exit' follows
      child.once('exit', () => reject(new Error(TOO_BIG))); // before it answered: most likely out of memory
      child.postMessage(data);
    });
  }

  async function startFarm(q) {
    const file = files().find((f) => f.id === q.get('id'));
    if (!file) return json({ error: 'That schematic file is gone' }, 404);
    const s = await readApart(file.path);
    if (String(s.modified) !== q.get('modified') || s.revision !== q.get('revision'))
      return json({ error: 'This file changed since you opened it' }, 409);
    // Recheck after the asynchronous read, before another request can take over the window or job.json.
    const active = latest();
    if (active && farmRunning(active, server, run.sentTo))
      return json(
        {
          id: file.id,
          state: 'busy',
          conflict: true,
          active,
          error: 'Another farm test is already running. Wait for it to finish or stop it first.',
        },
        409,
      );
    // Runs of the same schematic share a file ID. Match console reports by job ID instead.
    const job = jobOf(s, randomUUID(), q);
    if (q.get('agree') === '1') acceptEula(serverDir());
    if (!eulaAccepted(serverDir())) return json({ error: 'Agree to the Minecraft EULA first' }, 409);
    run = { id: file.id, name: s.name || file.name, modified: s.modified, state: 'server' };
    awake();
    const mine = run;
    (async () => {
      try {
        if (!server.running) await startServer();
        await server.whenRunning();
        if (run !== mine) return; // stopped or replaced while the server started
        fs.mkdirSync(path.join(serverDir(), 'litweb-farm'), { recursive: true });
        fs.writeFileSync(path.join(serverDir(), 'litweb-farm', 'job.json'), JSON.stringify(job));
        mine.state = 'sent';
        mine.jobId = job.id;
        mine.sentTo = server.starts;
        server.send('litweb-farm run');
      } catch (e) {
        if (run !== mine) return;
        run = { ...mine, state: 'error', error: e.message };
        noticeEnd();
        awake();
      }
    })();
    return json(farmStatus());
  }

  /**
   * Saves the open file with the viewer's swaps as a new .litematic the player names. The body's states are
   * [[palette index in /api/view, block id, properties], ...]. The file they opened is never written.
   */
  async function saveReplaced(req, q, preflight = false) {
    const file = files().find((f) => f.id === q.get('id'));
    if (!file) return json({ error: 'That schematic file is gone' }, 404);
    if (!canSaveReplacements(file))
      return json({ error: 'Only .litematic files can be saved with replaced blocks' }, 400);
    const known = table() ?? (await openLook()).openBlocks();
    // A table from before block entity types were saved would drop every swapped block's items and text.
    if (!Object.values(known.states).some((e) => e.be))
      return json({ error: 'Start Minecraft with Litescape once, so the app learns how blocks look' }, 409);
    const options = {
      title: t('Save with replaced blocks'),
      defaultPath: path.join(
        path.dirname(file.path),
        `${t('{name} (replaced)', { name: path.basename(file.path, path.extname(file.path)) })}.litematic`,
      ),
      filters: [{ name: t('Litematica schematic'), extensions: ['litematic'] }],
      properties: ['showOverwriteConfirmation'],
    };
    const { states: list, cells, revision, studio, stored, shifts } = (await req.json().catch(() => null)) ?? {};
    const request = { file: file.path, modified: q.get('modified'), revision, table: { states: known.states }, list };
    if (preflight || shifts !== undefined) {
      if (
        !Array.isArray(shifts?.steps) ||
        !shifts.steps.length ||
        !Array.isArray(shifts.paint) ||
        shifts.paint.length > 1_048_576 ||
        !Array.isArray(cells)
      )
        return json({ error: 'The copy did not match the preview' }, 400);
      let count = 0;
      for (const step of shifts.steps) {
        if (Array.isArray(step) && step[0] === 'erase' && step.length === 4) {
          if (++count > 1_048_576) return json({ error: 'This selection would change too many blocks.' }, 400);
          continue;
        }
        if (
          !Array.isArray(step) ||
          step.length !== 2 ||
          !Array.isArray(step[0]) ||
          step[0].length !== 3 ||
          !Array.isArray(step[1]) ||
          !step[1].length
        )
          return json({ error: 'The copy did not match the preview' }, 400);
        count += step[1].length;
        if (count > 1_048_576) return json({ error: 'This selection would change too many blocks.' }, 400);
      }
      request.shifts = shifts;
    }
    // A selection carries explicit positions for every net edit. Never fall back to a palette-wide swap.
    if (cells !== undefined) {
      if (
        studio !== true ||
        !Array.isArray(list) ||
        list.length ||
        !Array.isArray(cells) ||
        (!preflight && !cells.length)
      )
        return json({ error: 'The copy did not match the preview' }, 400);
      let count = 0;
      for (const row of cells) {
        if (!Array.isArray(row) || row.length !== 4 || !Array.isArray(row[3]) || !row[3].length)
          return json({ error: 'The copy did not match the preview' }, 400);
        count += row[3].length;
        if (count > 1_048_576) return json({ error: 'This selection would change too many blocks.' }, 400);
      }
      if (count !== stored) return json({ error: 'The copy did not match the preview' }, 400);
      request.cells = cells;
    }
    if (preflight)
      return (
        withWork(async () => {
          const result = await apart({ ...request, studio: true, stored, preflight: true });
          return (
            studioError(result) ??
            (result.ok ? json({ ok: true }) : json({ error: 'The copy did not match the preview' }, 409))
          );
        }) ?? json({ canceled: true })
      );
    if (studio === true)
      return withWork(() => saveStudioCopy({ ...request, stored }, options)) ?? json({ canceled: true });
    // Re-read in the reader process. The page's palette indices only fit the version it opened.
    const { out, changed } = await apart(request);
    if (changed) return json({ error: 'This file changed since you opened it' }, 409);
    if (!out) return json({ error: 'Unknown block in a swap' }, 400);
    for (;;) {
      const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(), options);
      if (canceled || !filePath) return json({});
      const dest = /\.litematic$/i.test(filePath) ? filePath : `${filePath}.litematic`;
      try {
        const source = fs.statSync(file.path, { bigint: true });
        const previous = entry(dest);
        const target = previous?.isSymbolicLink() ? fs.statSync(dest, { bigint: true }) : previous;
        if (sameFile(source, target))
          return json({ error: "Choose another name: Litescape doesn't change the file you opened" }, 409);
        if (previous && !previous.isFile())
          return json({ error: "Litescape can't save there. Choose another folder." }, 500);
        if (previous && dest !== filePath) {
          options.defaultPath = dest;
          continue;
        }
        writeCopy(dest, previous, out);
      } catch {
        return json({ error: "Litescape can't save there. Choose another folder." }, 500);
      }
      return json({ id: await openFiles([dest], null) });
    }
  }

  function studioError(expected) {
    if (expected.unsafeErase) return json({ error: 'Erase supports simple blocks without attached data.' }, 409);
    if (expected.outside) return json({ error: 'A block would leave the saved area.' }, 409);
    if (expected.unsupported) return json({ error: 'Move supports simple blocks without attached data.' }, 409);
    if (expected.collision) return json({ error: 'Another block is in the way.' }, 409);
    if (expected.overlap) return json({ error: 'This file has overlapping regions.' }, 409);
    if (expected.tooMany) return json({ error: 'This selection would change too many blocks.' }, 400);
    if (expected.unsafeEntity) return json({ error: 'This swap would lose block data. Choose another material.' }, 409);
    if (expected.changed) return json({ error: 'This file changed since you opened it' }, 409);
    if (expected.invalid) return json({ error: 'The copy did not match the preview' }, 409);
    if (expected.unchanged) return json({ error: 'No blocks changed.' }, 400);
  }

  async function saveStudioCopy(request, options) {
    if (!Array.isArray(request.list) || (!request.list.length && !request.cells))
      return json({ error: 'No blocks changed.' }, 400);
    if (request.list.some((row) => !Array.isArray(row) || row.length !== 3))
      return json({ error: 'Unknown block in a swap' }, 400);
    const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(), options);
    if (canceled || !filePath) return json({ canceled: true });
    const dest = /\.litematic$/i.test(filePath) ? filePath : `${filePath}.litematic`;
    const collision = () => json({ error: 'Choose a different name' }, 409);
    if (entry(dest)) return collision();
    const source = fs.statSync(request.file, { bigint: true, throwIfNoEntry: false });
    if (!source?.isFile()) return json({ error: 'That schematic file is gone' }, 404);
    const expected = await apart({ ...request, studio: true });
    const failure = studioError(expected);
    if (failure) return failure;
    if (!expected.out) return json({ error: 'Unknown block in a swap' }, 400);
    const stale = () => !sameVersion(source, fs.statSync(request.file, { bigint: true, throwIfNoEntry: false }));
    try {
      writeCopy(dest, null, expected.out, (tmp) => {
        if (fs.statSync(tmp).size !== expected.out.length) throw new Error('Incomplete copy');
        if (stale()) throw new Error('Source changed');
        // A hard link publishes the complete file only if nobody else has claimed the name.
        fs.linkSync(tmp, dest);
      });
    } catch (e) {
      if (e.code === 'EEXIST') return collision();
      if (stale()) return json({ error: 'This file changed since you opened it' }, 409);
      return json({ error: "Litescape can't save there. Choose another folder." }, 500);
    }
    // Check the final path in a fresh process, without retaining another build in the window.
    const written = entry(dest);
    const copy = await apart({ file: dest, verify: true }).catch(() => null);
    const now = entry(dest);
    if (stale()) return json({ error: 'This file changed since you opened it' }, 409);
    if (
      !Number.isFinite(copy?.modified) ||
      copy.revision !== expected.revision ||
      copy.blocks !== expected.blocks ||
      !written?.isFile() ||
      !sameVersion(written, now)
    )
      return json({ error: 'The copy did not match the preview' }, 409);
    const id = remember([dest]);
    if (!id) return json({ error: "Couldn't open the file" }, 500);
    return json({ id, name: path.basename(dest), revision: copy.revision, modified: copy.modified });
  }

  const schematicFilters = () => [{ name: t('Schematics'), extensions: ['litematic', 'schem', 'nbt'] }];

  async function pickSchematic(show) {
    const parent = BrowserWindow.getFocusedWindow();
    const inViewer = show === null && parent && parent === fileWin;
    const { canceled, filePaths } = await dialog.showOpenDialog(parent, {
      title: t('Open a schematic'),
      filters: schematicFilters(),
      properties: ['openFile', 'multiSelections'],
    });
    if (!canceled) return openFiles(filePaths, show, inViewer);
  }

  let canCompare = false;
  try {
    canCompare = Boolean(
      mod?.file &&
        fs.existsSync(new URL('../src/client/resources/web/schematic-diff.js', import.meta.url)) &&
        ['web/comparison.js', 'web/comparison.css', 'web/comparison-locales.js'].every(
          (asset) => readZipEntry(mod.file, asset)?.length,
        ),
    );
  } catch {} // A missing or unreadable viewer must not stop Desktop from starting.
  let comparing = false;
  async function compareFiles() {
    if (!canCompare || comparing) return;
    comparing = true;
    const parent = BrowserWindow.getFocusedWindow();
    const chooseFile = async (title) => {
      const { canceled, filePaths } = await dialog.showOpenDialog(parent, {
        title,
        message: title,
        filters: schematicFilters(),
        properties: ['openFile'],
      });
      if (canceled || parent?.isDestroyed()) return;
      if (filePaths.length !== 1 || !SCHEMATIC.test(filePaths[0]))
        throw new Error(
          t('Litescape opens Litematica (.litematic), WorldEdit (.schem) and structure (.nbt) schematics.'),
        );
      return filePaths[0];
    };
    try {
      const baseline = await chooseFile(t('Choose the original schematic'));
      if (!baseline) return;
      const candidate = await chooseFile(
        t('Choose the revision to compare with {name}', { name: path.basename(baseline) }),
      );
      if (!candidate) return;
      if (sameFile(fs.statSync(baseline, { bigint: true }), fs.statSync(candidate, { bigint: true })))
        throw new Error(t('Choose two different files.'));
      const { s, result } = await apart({ baseline, candidate });
      if (parent?.isDestroyed()) return;
      if (result.reasons.includes('origin')) throw new Error(t('These schematics cannot be aligned.'));
      await showComparison(s, {
        baseline: path.basename(baseline),
        candidate: path.basename(candidate),
        origin: s.origin,
        result,
      });
    } catch (e) {
      if (!parent?.isDestroyed())
        await dialog.showMessageBox(parent, { type: 'warning', message: t('Compare schematics'), detail: reason(e) });
    } finally {
      comparing = false;
    }
  }

  async function showComparison(s, comparison) {
    const id = randomUUID();
    // An in-memory session keeps the normal viewer's unsaved changes, storage, file drops and write APIs out.
    const partition = `comparison-${id}`;
    const { protocol } = session.fromPartition(partition);
    const win = appWindow({
      width: 1280,
      height: 820,
      title: t('Compare schematics'),
      backgroundColor: '#171a21',
      webPreferences: { partition },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.on('closed', () => protocol.unhandle(SCHEME));
    const candidate = { id, name: comparison.candidate, modified: s.modified };
    protocol.handle(SCHEME, async (req) => {
      const url = new URL(req.url);
      if (url.host !== 'viewer' || req.method !== 'GET') return new Response(null, { status: 403 });
      if (!url.pathname.startsWith('/api/')) return file(url, true);
      if (url.pathname === '/api/names') return api(req, url);
      if (url.pathname === '/api/state') return json({ ...state([candidate]), comparison: true });
      if (url.searchParams.get('id') === id) {
        if (url.pathname === '/api/view') return json({ ...(await viewData(candidate, s)), comparison });
        if (url.pathname === '/api/view/sections') return sectionResponse(s);
      }
      return new Response(null, { status: 404 });
    });
    try {
      await win.loadURL(`${ORIGIN}/index.html#/file/${id}`);
    } catch (e) {
      if (win.isDestroyed()) return;
      win.close();
      throw e;
    }
  }

  const nameCache = path.join(app.getPath('userData'), 'block-names');
  let nameRevision = 0;
  const state = (files) => {
    const current = table();
    return {
      app: true,
      look: current ? undefined : 'open',
      entityModelsReady: !!current?.entities,
      // Keep local paths and pack names out of the renderer.
      nameRevision: current
        ? hash('sha256', JSON.stringify([current.dir, current.key, nameRevision]))
        : nameRevision || undefined,
      inWorld: false,
      version: mod?.version,
      servers: [],
      files,
    };
  };

  async function viewData(file, s) {
    const t = table() ?? (await openLook()).openTable(s.palette);
    const palettes = s.palettes > 1 ? s.palettes : undefined;
    const view = viewOf(s, t, file.id, s.modified);
    view.entityModelsReady = !!t.entities;
    view.sections += `&revision=${s.revision}`;
    return { ...view, name: s.name || file.name, modified: s.modified, revision: s.revision, palettes };
  }

  const sectionResponse = (s) =>
    new Response(sectionsBody(s), {
      headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' },
    });

  async function api(req, url) {
    const post = req.method === 'POST';
    const q = url.searchParams;
    switch (url.pathname) {
      case '/api/state':
        return json(state(files().map(({ id, name, modified }) => ({ id, name, modified }))));
      case '/api/view': {
        const file = files().find((f) => f.id === q.get('id'));
        if (!file) return json({ error: 'That schematic file is gone' }, 404);
        // A checked copy may have been replaced with another file bearing the same timestamp.
        const s = await readOnce(file.path, q.has('revision')).s;
        if (q.has('revision') && q.get('revision') !== s.revision)
          return json({ error: 'This file changed since you opened it' }, 409);
        return json({ ...(await viewData(file, s)), canSaveReplacements: canSaveReplacements(file) });
      }
      case '/api/view/sections': {
        const file = files().find((f) => f.id === q.get('id'));
        if (!file) return json({ error: 'That schematic file is gone' }, 404);
        const s = await readOnce(file.path).s;
        if (String(s.modified) !== q.get('modified') || s.revision !== q.get('revision'))
          return json({ error: 'This file changed since you opened it' }, 409);
        held = null;
        return sectionResponse(s);
      }
      case '/api/blocks':
      case '/api/block': {
        const t = table() ?? (await openLook()).openBlocks();
        if (url.pathname === '/api/blocks') return json(blocksOf(t));
        const b = blockOf(t, q.get('n') ?? '');
        return b ? json(b) : json({ error: 'Unknown block' }, 404);
      }
      case '/api/names': {
        const names = gameNames(
          table(),
          mcBase(mod?.mc),
          q.get('lang'),
          gameRoots(folders()),
          q.has('search'),
          undefined,
          nameCache,
        );
        return names ? json(names) : json({ error: 'Unknown language' }, 404);
      }
      case '/api/names/download': {
        const active = table();
        const version = active?.dir ? path.basename(active.dir) : mcBase(mod?.mc);
        if (!post || version !== q.get('version')) return json({ ok: false }, 400);
        try {
          await downloadNames(nameCache, version, q.get('lang'));
          nameRevision++;
          return json({ ok: true });
        } catch {
          return json({ ok: false });
        }
      }
      case '/api/file/check': {
        // Texture and mesh preparation can outlive the sections read. Check the bytes again at handoff.
        const file = files().find((f) => f.id === q.get('id'));
        if (!file) return json({ error: 'That schematic file is gone' }, 404);
        const before = entry(file.path);
        const current = before?.isFile() && (await apart({ file: file.path, verify: true }).catch(() => null));
        if (
          !current ||
          current.revision !== q.get('revision') ||
          String(current.modified) !== q.get('modified') ||
          !sameVersion(before, entry(file.path))
        )
          return json({ error: 'This file changed since you opened it' }, 409);
        return json({ revision: current.revision });
      }
      case '/api/file/move':
        return post ? saveReplaced(req, q, true) : json({ error: 'Use POST' }, 405);
      case '/api/file/save':
        return post ? saveReplaced(req, q) : json({ error: 'Use POST' }, 405);
      case '/api/farm':
        return post ? startFarm(q) : json(farmStatus());
      case '/api/farm/stop':
        if (!post) return json({ error: 'Use POST' }, 405);
        if (!run || !farmRunning(latest(), server, run.sentTo)) return json(farmStatus());
        run.noticed = true;
        if (run.state === 'server') run = { ...run, state: 'stopped' };
        else if (run.report?.execution) stopAccepted(run.report.execution);
        else if (run.report) return json({ error: 'Run litweb-farm stop in the Test Server window.' }, 409);
        else run.stopPending = true; // wait for acceptance so Stop cannot cancel someone else's job
        awake();
        return json(farmStatus());
      case '/api/app/open':
        return post ? json({ id: await pickSchematic(null) }) : json({ error: 'Use POST' }, 405);
      default:
        return json({ error: 'Not available in the app' }, 404);
    }
  }

  async function file(url, comparison = false) {
    const farm = url.pathname === '/farm.html';
    const rel = farm || url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    if (rel.includes('..')) return new Response('Not found', { status: 404 });
    if (rel.startsWith('/tex/')) {
      try {
        // The page asks for the open look's textures with .png (assets.js).
        const [, open] = /^\/tex\/minecraft\/(.+)\.png$/.exec(rel) ?? [];
        const png = open
          ? (await openLook()).drawPng(open)
          : fs.readFileSync(path.join(table().dir, 'tex', `${rel.slice(5)}.png`));
        return new Response(png, { headers: { 'Content-Type': 'image/png' } });
      } catch {
        return new Response('Not found', { status: 404 });
      }
    }
    let data = mod && readZipEntry(mod.file, `web${rel}`);
    if (!data) return new Response('Not found', { status: 404 });
    // The viewer opens in the app's language until the player picks one in this window (i18n.js).
    if (rel === '/index.html')
      data = data
        .toString()
        .replace(
          '<html',
          `<html data-lang="${lang}"${farm ? ' data-farm' : ''}${comparison ? ' data-comparison' : ''}`,
        );
    return new Response(data, { headers: { 'Content-Type': TYPES[path.extname(rel)] || 'application/octet-stream' } });
  }

  session.fromPartition(PARTITION).protocol.handle(SCHEME, async (req) => {
    const url = new URL(req.url);
    if (url.host !== 'viewer') return new Response('Not found', { status: 404 });
    try {
      return url.pathname.startsWith('/api/') ? await api(req, url) : await file(url);
    } catch (e) {
      return json({ error: unreadable(e) || e.message }, 500);
    }
  });

  const boundsPath = (farm) => path.join(app.getPath('userData'), farm ? 'farm-window.json' : 'file-window.json');
  function savedBounds(farm) {
    try {
      return JSON.parse(fs.readFileSync(boundsPath(farm), 'utf8'));
    } catch {
      return null;
    }
  }
  function keepBounds(w, farm) {
    let timer;
    let last = null;
    const state = () => (w.isMinimized() ? null : { ...w.getNormalBounds(), maximized: w.isMaximized() });
    const save = () => {
      clearTimeout(timer);
      if (w.isDestroyed() || w.isFullScreen()) return;
      const bounds = state() ?? last;
      if (!bounds) return;
      try {
        const target = boundsPath(farm);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, JSON.stringify(bounds));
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
    w.on('closed', () => clearTimeout(timer));
  }

  const openFarm = (id) => withWork(() => showWindow(true, id));
  const openViewer = (id) => showWindow(false, id);
  let studioTitlebar = false;
  function positionButtons() {
    if (process.platform !== 'darwin' || !fileWin || fileWin.isDestroyed() || fileWin.isFullScreen()) return;
    // Studio centers the native 14-point controls in its zoomed 52 CSS pixel row.
    fileWin.setWindowButtonPosition(
      studioTitlebar ? { x: 16, y: Math.round(26 * fileWin.webContents.getZoomFactor() - 7) } : { x: 18, y: 20 },
    );
  }

  async function showWindow(farm, id) {
    const hash = id ? `#/file/${encodeURIComponent(id)}` : '';
    const existing = farm ? farmWin : fileWin;
    if (existing && !existing.isDestroyed()) {
      if (!farm) await fileReady;
      if (existing.isDestroyed()) return false;
      if (existing.isMinimized()) existing.restore();
      if (hash) await existing.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`);
      if (existing.isDestroyed()) return false;
      return existing.focus();
    }
    const saved = savedBounds(farm);
    const win = appWindow({
      width: 1280,
      height: 820,
      ...(fits(saved, screen.getAllDisplays()) && {
        x: saved.x,
        y: saved.y,
        width: saved.width,
        height: saved.height,
      }),
      title: farm ? t('Farm Test') : 'Litescape',
      backgroundColor: '#171a21',
      webPreferences: { partition: PARTITION },
    });
    if (saved?.maximized === true) win.maximize();
    keepBounds(win, farm);
    if (farm) {
      farmWin = win;
      win.on('page-title-updated', (e) => e.preventDefault());
    } else {
      fileWin = win;
      studioTitlebar = false;
      win.on('leave-full-screen', positionButtons);
      win.webContents.on('dom-ready', () => {
        if (!studioTitlebar) return;
        studioTitlebar = false;
        positionButtons();
      });
    }
    win.webContents.setWindowOpenHandler(({ url }) => {
      openOutside(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
      if (url.startsWith(ORIGIN)) return;
      e.preventDefault();
      openOutside(url);
    });
    const check = farm && setInterval(awake, 1000);
    win.on('closed', () => {
      if (farm) {
        clearInterval(check);
        farmWin = null;
        awake();
      } else fileWin = null;
      if (!fileWin && !farmWin) look?.then((m) => m.forgetBlocks());
    });
    if (farm) return win.loadURL(`${ORIGIN}/farm.html${hash}`);
    try {
      fileReady = win.loadURL(`${ORIGIN}/index.html${hash}`);
      await fileReady;
    } catch (error) {
      if (win.isDestroyed()) return false;
      win.close();
      throw error;
    }
    if (win.isDestroyed()) return false;
    fileOpened?.(win);
  }

  /** What the player should read when the system won't let the app read a file, or false for any other error. */
  const unreadable = (e) =>
    /^E[A-Z]+$/.test(e.code) &&
    t("Litescape can't read this file. Check that it still exists and that you're allowed to open it.");

  /** A reader's error as the player should read it. Its own messages are listed so the i18n test finds them. */
  const reason = (e) =>
    unreadable(e) ||
    ({
      [DAMAGED]: t("This file is damaged, or it isn't a schematic"),
      [TOO_LARGE]: t('This file is too large to open'),
      [TOO_MANY_BLOCKS]: t('This schematic is larger than 1,073,741,824 blocks, the most Litescape can show'),
      [TOO_BIG]: t('This build has more blocks than this device can show'),
      [TOO_MANY_KINDS]: t('This schematic has more than 32,768 kinds of blocks, the most Litescape can show'),
    }[e.message] ??
      e.message);

  /**
   * Lists the files and shows the first that reads; each is read first, so a bad one gets a dialog, not a broken view.
   * Files are never moved or written. Pass null when the page opens the file itself. Returns the shown id.
   */
  function openFiles(paths, show = openViewer, inViewer = false) {
    // The OS, file picker and drops share this gate. An in-flight read must finish before an update commits.
    return withWork(() => readFiles(paths, show, inViewer));
  }

  // Readers run independently. Keep the request order of just the 50 saved paths in memory.
  let nextRequest = 0;
  let viewerRequest = 0;
  let recentRequests = new Map();
  function remember(paths, request = ++nextRequest) {
    const previous = readList(OPENED());
    const newer = previous.filter((p) => recentRequests.get(p) > request);
    const recent = [...new Set([...newer, ...paths, ...previous])].slice(0, 50);
    writeList(OPENED(), recent);
    const added = new Set(paths);
    recentRequests = new Map(recent.map((p) => [p, Math.max(recentRequests.get(p) ?? 0, added.has(p) ? request : 0)]));
    listed.at = 0;
    return files().find((f) => f.path === paths[0])?.id;
  }

  async function readFiles(paths, show, inViewer) {
    const request = ++nextRequest;
    const ok = [];
    const failed = [];
    for (const p of new Set(paths)) {
      try {
        if (!SCHEMATIC.test(p))
          throw new Error(
            t('Litescape opens Litematica (.litematic), WorldEdit (.schem) and structure (.nbt) schematics.'),
          );
        await readOnce(p).s;
        ok.push(p);
      } catch (e) {
        failed.push([p, reason(e)]);
      }
    }
    let id;
    if (ok.length)
      try {
        id = remember(ok, request);
        // A late success still belongs in Recents, but must not take the viewer back.
        if (id && (show === openViewer || inViewer)) {
          if (request < viewerRequest) id = undefined;
          else viewerRequest = request;
        }
        if (id && (await show?.(id)) === false) id = undefined;
      } catch (e) {
        id = undefined;
        failed.push(...ok.map((p) => [p, e.message]));
      }
    if (failed.length) {
      const name = (p) => path.basename(p);
      // Ten, so the box fits on the screen
      const lines = failed.slice(0, 10).map(([p, why]) => `${name(p)}: ${why}`);
      if (failed.length > 10) lines.push('…');
      const box = {
        type: 'warning',
        message:
          failed.length === 1
            ? t("Couldn't open {name}", { name: name(failed[0][0]) })
            : t("Couldn't open some of the files"),
        detail: failed.length === 1 ? failed[0][1] : lines.join('\n'),
      };
      const parent = BrowserWindow.getFocusedWindow();
      (parent ? dialog.showMessageBox(parent, box) : dialog.showMessageBox(box)).catch(() => {});
    }
    return id;
  }

  const folderLabel = (filePath, dirs) => {
    for (const dir of dirs) {
      const rel = path.relative(dir, filePath);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
      const parts = rel.split(path.sep);
      const isLitematica = parts[0] === 'schematics' && parts.length > 1;
      const isWorldEdit =
        parts[0] === 'config' && parts[1] === 'worldedit' && parts[2] === 'schematics' && parts.length > 3;
      if (!isLitematica && !isWorldEdit) continue;
      const base = path.basename(dir);
      const parent = path.dirname(dir);
      const parentName = path.basename(parent);
      const name =
        base === 'minecraft' || base === '.minecraft'
          ? parent === os.homedir() || parentName === 'Application Support' || parentName === 'Roaming'
            ? 'Minecraft'
            : parentName || 'Minecraft'
          : base;
      return isWorldEdit ? `${name} · WorldEdit` : name;
    }
    return path.basename(path.dirname(filePath));
  };
  function homeSchematics() {
    listed.at = 0;
    const dirs = instanceDirs();
    const all = files();
    const byPath = new Map(all.map((f) => [f.path, f]));
    const recentIds = new Set();
    const recent = [];
    for (const p of opened()) {
      const f = byPath.get(p);
      if (!f || recentIds.has(f.id)) continue;
      recentIds.add(f.id);
      recent.push({ id: f.id, name: f.name, folder: folderLabel(f.path, dirs), modified: f.modified });
    }
    const local = [];
    for (const f of all) {
      if (recentIds.has(f.id)) continue;
      local.push({ id: f.id, name: f.name, folder: folderLabel(f.path, dirs), modified: f.modified });
    }
    return { recent, local, canCompare };
  }

  // A file dropped on any of the app's windows opens here: drop.cjs runs in every page of both sessions and sends the
  // paths of a real drop only, so no page can name a file the player didn't drop.
  for (const s of [session.defaultSession, session.fromPartition(PARTITION)])
    s.registerPreloadScript({ type: 'frame', filePath: path.join(import.meta.dirname, 'drop.cjs') });
  ipcMain.on('open-files', (e, paths) => {
    if (!Array.isArray(paths) || !paths.every((p) => typeof p === 'string')) return;
    // In the open look the viewer takes a game file or resource pack itself, for its textures.
    const farm = e.sender === farmWin?.webContents;
    const taken = (farm || e.sender === fileWin?.webContents) && !table();
    const rest = taken ? paths.filter((p) => !/\.(jar|zip)$/i.test(p)) : paths;
    if (rest.length) openFiles(rest, farm ? openFarm : openViewer);
  });
  const THEMES = ['system', 'light', 'dark'];
  const isLocalWindow = (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    return (
      w !== null &&
      !w.isDestroyed() &&
      (w === fileWin || w === farmWin) &&
      Boolean(e.senderFrame?.url?.startsWith(`${ORIGIN}/`))
    );
  };
  const isWaitingFrame = (e) => /^file:[^?#]*\/waiting\.html(?:[?#]|$)/i.test(e.senderFrame?.url ?? '');
  ipcMain.on('farm-prefs', (e) => {
    if (!isLocalWindow(e)) {
      e.returnValue = null;
      return;
    }
    e.returnValue = {
      theme: nativeTheme.themeSource === 'light' || nativeTheme.themeSource === 'dark' ? nativeTheme.themeSource : '',
      lang,
    };
  });
  ipcMain.on('farm-theme', (e, theme) => {
    if (!isLocalWindow(e)) return;
    const source = theme === '' ? 'system' : theme;
    if (!THEMES.includes(source) || source === nativeTheme.themeSource) return;
    nativeTheme.themeSource = source;
    try {
      const target = path.join(app.getPath('userData'), 'theme.json');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(source));
    } catch (err) {
      console.warn("Couldn't save the theme:", err.message);
    }
  });
  let langSeq = 0;
  let langQueue = Promise.resolve();
  ipcMain.on('farm-lang', (e, code) => {
    if (!isLocalWindow(e) || choose(code, []) !== code) return;
    const seq = ++langSeq;
    const task = langQueue.then(async () => {
      if (seq !== langSeq) return;
      if (code !== lang) {
        await use(code);
        if (seq !== langSeq) return;
        if (farmWin && !farmWin.isDestroyed()) farmWin.setTitle(t('Farm Test'));
        for (const w of BrowserWindow.getAllWindows())
          if (!w.isDestroyed() && w.webContents.getURL().startsWith('file:')) w.webContents.reload();
      }
      if (seq !== langSeq) return;
      const target = path.join(app.getPath('userData'), 'lang.json');
      try {
        let current = null;
        try {
          current = JSON.parse(fs.readFileSync(target, 'utf8'));
        } catch {}
        if (current !== code) {
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, JSON.stringify(code));
        }
      } catch (err) {
        console.warn("Couldn't save the language:", err.message);
      }
    });
    langQueue = task.catch(() => {});
    return task;
  });
  ipcMain.on('studio-titlebar', (e, on) => {
    if (!isLocalWindow(e) || e.sender !== fileWin?.webContents || typeof on !== 'boolean') return;
    studioTitlebar = on;
    positionButtons();
  });
  ipcMain.on('farm-focus', (e) => {
    if (!isLocalWindow(e)) return;
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w.isMinimized()) w.restore();
    w.show();
    if (process.platform === 'darwin') app.focus({ steal: true });
    w.focus();
  });
  ipcMain.handle('home-schematics', (e) => {
    if (!isWaitingFrame(e)) throw new Error('Not allowed from this page');
    return homeSchematics();
  });
  ipcMain.handle('open-schematic-id', async (e, id) => {
    if (!isWaitingFrame(e)) throw new Error('Not allowed from this page');
    if (typeof id !== 'string' || !id) return { ok: false, missing: true };
    listed.at = 0;
    const file = files().find((f) => f.id === id);
    if (!file) return { ok: false, missing: true };
    const openedId = await openFiles([file.path], openViewer);
    return { ok: Boolean(openedId), id: openedId ?? null };
  });
  return { openFarm, openFiles, pickSchematic, canCompare, compareFiles };
}

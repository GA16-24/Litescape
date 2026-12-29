import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { readNbt } from '../desktop/litematic.js';
import { nbt, pack } from '../desktop/nbt-fixture.mjs';
import { openTable } from '../desktop/openlook.js';
import { dialog, session, stub } from '../desktop/stub-electron.mjs';
import { fromBytes, toDense } from '../src/client/resources/web/sections.js';
import { readStudioCopy, saveStudio } from '../src/client/resources/web/studio-copy.js';
import { selectionBox } from '../src/client/resources/web/studio-selection.js';
import { studioSession } from '../src/client/resources/web/studio-session.js';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('../desktop/stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const { setupFarm } = await import('../desktop/farmwindow.js');

const palette = [
  { Name: 'minecraft:air' },
  { Name: 'minecraft:oak_log', Properties: { axis: 'x' } },
  { Name: 'minecraft:stone' },
];
const original = nbt({
  Regions: {
    Beam: {
      Position: { x: 34, y: 0, z: 0 },
      Size: { x: -35, y: 2, z: 2 },
      BlockStatePalette: palette,
      BlockStates: pack([1, 2, ...Array(137).fill(0), 2], 2),
    },
  },
});

async function desktop(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-move-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(os, 'homedir', () => root);
  stub.userData = root;
  const blocks = path.join(root, '.litescape', 'blocks', '26.3');
  fs.mkdirSync(blocks, { recursive: true });
  // Desktop requires a catalog that includes block entity types before it allows saving.
  const { states, tex } = openTable([...palette, { Name: 'minecraft:barrel' }]);
  fs.writeFileSync(path.join(blocks, 'states.json.gz'), gzipSync(JSON.stringify({ states, tex })));
  fs.writeFileSync(path.join(blocks, 'key.txt'), 'test');
  const dir = path.join(root, 'schematics');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'source.litematic');
  fs.writeFileSync(file, original);
  const copy = path.join(dir, 'copy.litematic');
  dialog.showSaveDialog = async () => ({ filePath: copy });
  let handle;
  t.mock.method(session, 'fromPartition', () => ({
    registerPreloadScript() {},
    protocol: {
      handle: (_, fn) => {
        handle = fn;
      },
    },
  }));
  setupFarm({ mod: { mc: '26.3' }, server: new EventEmitter(), instanceDirs: () => [root] });
  const request = (url, options) => handle(new Request(`litescape-app://viewer/${url}`, options));
  const api = async (url, options) => {
    const response = await request(url, options);
    const data = await response.json();
    assert.ok(response.ok, data.error);
    return data;
  };
  const sections = async (view) => {
    const response = await request(view.sections);
    assert.ok(response.ok);
    return fromBytes(view.size, await response.arrayBuffer());
  };
  const [{ id }] = (await api('api/state')).files;
  const source = await api(`api/view?id=${id}`);
  source.sec = await sections(source);
  return { file, copy, source, api, sections };
}

// Rebuild the beam and the fixed corner stone at absolute positions, independent of the session's moves.
function expected([x, y, z]) {
  const cells = Array(140).fill(0);
  const start = y * 70 + z * 35 + x;
  cells[start] = 1;
  cells[start + 1] = 2;
  cells[139] = 2;
  return cells;
}

function verify(view, at) {
  assert.deepEqual(view.size, [35, 2, 2]);
  const names = ['minecraft:air', 'minecraft:oak_log[axis=x]', 'minecraft:stone'];
  const actual = Array.from(toDense(view.sec), (i) => {
    const { n, p } = view.palette[i];
    return p ? `${n}[${p}]` : n;
  });
  assert.deepEqual(
    actual,
    expected(at).map((i) => names[i]),
  );
}

const home = [0, 0, 0];
const targets = [
  [1, 0, 0],
  [15, 1, 0],
  [32, 0, 1],
];
for (const a of targets)
  for (const b of targets) {
    if (a === b) continue;
    const c = targets.find((p) => p !== a && p !== b);
    test(`Studio Move sequences preserve the source and reopen the expected copy (${a} → ${b} → undo → ${c})`, async (t) => {
      const { source, file, copy, api, sections } = await desktop(t);
      const s = studioSession(source);
      async function move(from, to) {
        const [x, y, z] = from;
        const box = selectionBox(from, [x + 1, y, z], source.size);
        const plan = s.move(
          box,
          to.map((v, i) => v - from[i]),
        );
        const preflight = await api(`api/file/move?id=${source.id}&modified=${source.modified}`, {
          method: 'POST',
          body: JSON.stringify({ studio: true, states: [], revision: source.revision, ...plan.check() }),
        });
        assert.equal(preflight.ok, true);
        verify(plan.view(), to);
        verify(s.view(), from);
        assert.ok(s.apply(plan));
        verify(s.view(), to);
      }
      await move(home, a);
      await move(a, b);
      assert.ok(s.undo());
      verify(s.view(), a);
      await move(a, c);
      assert.equal(s.canRedo, false);
      assert.ok(s.undo());
      verify(s.view(), a);
      assert.ok(s.redo());
      verify(s.view(), c);
      const receipt = await saveStudio(api, source, s);
      const reopened = await readStudioCopy(
        api,
        sections,
        receipt,
        () => true,
        (v) => v,
      );
      verify(reopened.data, c);
      // A missing orientation can still look correct if the viewer falls back to its closest known state.
      const beam = readNbt(original).Regions.Beam;
      beam.BlockStates = pack(expected(c), 2);
      assert.deepEqual(readNbt(fs.readFileSync(copy)).Regions.Beam, beam);
      verify(source, home);
      assert.deepEqual(fs.readFileSync(file), original);
    });
  }

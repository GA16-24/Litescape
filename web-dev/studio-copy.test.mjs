import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readStudioCopy, saveStudio } from '../src/client/resources/web/studio-copy.js';

const original = { id: 'red', revision: 'source', modified: 8 };
const receipt = { id: 'blue', revision: 'verified', modified: 9, name: 'Blue.litematic' };
const t = (s) => s;
const draft = () => ({ revision: 1, stored: 2, states: [[1, 'minecraft:blue_concrete', '']], canSave: true });

test('save sends the reviewed states once and never opens the returned id', async () => {
  const session = draft(),
    calls = [];
  const api = async (path, opts) => {
    calls.push([path, opts.method, JSON.parse(opts.body)]);
    return receipt;
  };
  assert.equal(await saveStudio(api, original, session), receipt);
  assert.deepEqual(calls, [
    [
      'api/file/save?id=red&modified=8',
      'POST',
      { studio: true, stored: 2, states: session.states, revision: 'source' },
    ],
  ]);
  assert.equal(await saveStudio(api, original, { states: [] }), undefined);
  assert.equal(calls.length, 1);
  assert.equal(original.id, 'red');
});
test('spatial saves send only net positions and cannot turn an empty or mixed draft into a whole swap', async () => {
  const cells = [[1, 'minecraft:spruce_planks', '', [18, 21]]];
  const session = { ...draft(), states: [], cells };
  const save = async (_, options) => {
    assert.deepEqual(JSON.parse(options.body), { studio: true, stored: 2, revision: 'source', states: [], cells });
    return receipt;
  };
  assert.equal(await saveStudio(save, original, session), receipt);
  for (const bad of [
    { ...draft(), cells },
    { ...session, cells: [] },
  ])
    await assert.rejects(saveStudio(assert.fail, original, bad), /Invalid Studio draft/);
  assert.equal(await saveStudio(assert.fail, original, { ...session, canSave: false }), undefined);
  assert.equal(
    await saveStudio(
      async () => {
        session.canSave = false;
        return receipt;
      },
      original,
      session,
    ),
    undefined,
  );
});
test('a cancellation, changed draft or invalid receipt never becomes a checked copy', async () => {
  const session = draft();
  assert.equal(await saveStudio(async () => ({ canceled: true }), original, session), undefined);
  assert.equal(
    await saveStudio(
      async () => {
        session.revision++;
        return receipt;
      },
      original,
      session,
    ),
    undefined,
  );
  for (const bad of [{}, { ...receipt, id: original.id }, { ...receipt, revision: null }])
    await assert.rejects(saveStudio(async () => bad, original, session));
});
test('reopen checks the exact revision, sections and listing before offering a new selection', async () => {
  const paths = [];
  const api = async (path) => {
    paths.push(path);
    return path === 'api/state' ? { files: [receipt] } : { ...receipt, sections: 'bytes' };
  };
  const result = await readStudioCopy(
    api,
    async (row) => row.sections,
    receipt,
    () => true,
    t,
  );
  assert.deepEqual(paths, ['api/view?type=file&id=blue&revision=verified', 'api/state']);
  assert.deepEqual(result.data, { ...receipt, sec: 'bytes' });
  for (const changed of [{ revision: 'different' }, { modified: 11 }, { id: 'other' }]) {
    await assert.rejects(
      readStudioCopy(
        async () => ({ ...receipt, ...changed }),
        () => assert.fail(),
        receipt,
        () => true,
        t,
      ),
      /changed/,
    );
  }
  await assert.rejects(
    readStudioCopy(
      async (path) => (path === 'api/state' ? { files: [] } : { ...receipt }),
      async () => [],
      receipt,
      () => true,
      t,
    ),
    /changed/,
  );
});
test('selection changing during any reopen read stops the handoff', async () => {
  for (let n = 1; n <= 3; n++) {
    let selected = true,
      reads = 0;
    const read = async (path) => {
      if (++reads === n) selected = false;
      return path === 'api/state' ? { files: [receipt] } : { ...receipt };
    };
    assert.equal(await readStudioCopy(read, read, receipt, () => selected, t), undefined);
    assert.equal(reads, n);
  }
});

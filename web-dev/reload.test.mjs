import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canReload } from '../src/client/resources/web/reload.js';

const viewer = () => ({ notes: new Map(), pinDraft: null, swaps: new Map(), pendingSwaps: 0, busy: new Set() });

test('only the window with edits waits, including edits in a different view', () => {
  const editing = viewer();
  const clean = viewer();
  editing.notes.set('cottage', '');
  editing.swaps.set('file:sorter', [{ from: 'stone', to: 'glass' }]);
  assert.equal(canReload(editing), false);
  assert.equal(canReload(clean), true);
  editing.swaps.delete('file:sorter');
  assert.equal(canReload(editing), false);
  editing.notes.delete('cottage');
  assert.equal(canReload(editing), true);
});

test('a new pin includes its chosen block, while an unchanged existing note is safe', () => {
  const state = viewer();
  state.pinDraft = { at: [0, 2, 1], text: '', k: -1 };
  assert.equal(canReload(state), false);
  state.pinDraft = { was: 'first', text: 'second', k: 0 };
  assert.equal(canReload(state), false);
  state.pinDraft.text = 'first';
  assert.equal(canReload(state), true);
  state.pinDraft = null;
  assert.equal(canReload(state), true);
});

test('finishing a save does not make newer typing safe to reload', () => {
  const state = viewer();
  state.busy.add('notes:cottage');
  assert.equal(canReload(state), false);
  state.notes.set('cottage', 'newer');
  state.busy.delete('notes:cottage');
  assert.equal(canReload(state), false);
  state.notes.delete('cottage');
  assert.equal(canReload(state), true);
});

test('a pending replacement, temporary swap or save blocks reload until finished or undone', () => {
  const state = viewer();
  state.pendingSwaps++;
  assert.equal(canReload(state), false);
  state.pendingSwaps--;
  state.swaps.set('selection:', [{ from: 'stone', to: 'glass' }]);
  assert.equal(canReload(state), false);
  state.swaps.clear();
  for (const key of ['pins', 'swap-save']) {
    state.busy.add(key);
    assert.equal(canReload(state), false);
    state.busy.delete(key);
  }
  assert.equal(canReload(state), true);
});

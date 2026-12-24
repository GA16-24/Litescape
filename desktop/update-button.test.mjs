import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseNotes } from './release.js';
import { setupUpdateButton } from './update-button.js';

function toolbar() {
  const calls = [];
  const nodes = {};
  const doc = {
    addEventListener(type, fn) {
      this[type] = fn;
    },
    getElementById(id) {
      nodes[id] ??= {
        hidden: id === 'update-tip',
        dataset: {},
        addEventListener: doc.addEventListener,
        setAttribute(key, v) {
          this[key] = v;
        },
        removeAttribute(key) {
          delete this[key];
        },
        focus() {
          doc.activeElement = this;
          nodes.updates.focusin();
        },
        contains(other) {
          return Object.values(nodes).includes(other);
        },
      };
      return nodes[id];
    },
  };
  let render;
  setupUpdateButton(
    {
      onUpdate(fn) {
        render = fn;
      },
      async update(action) {
        if (!action) return { phase: 'current', current: '1.0.0' };
        calls.push(action);
        return action === 'notes' ? '<script>plain text</script>' : '';
      },
    },
    doc,
  );
  const show = (phase, extra = {}, focus = false) =>
    render({ phase, current: '1.0.0', version: '1.0.1', ...extra }, focus);
  return { calls, doc, nodes, show };
}

test('keyboard and hover expose notes without downloading. One click downloads and verified readiness only opens review', async () => {
  const { calls, doc, nodes, show } = toolbar();
  const button = nodes.upgrade;
  show('available');
  assert.equal(nodes.updates.dataset.icon, 'available');
  assert.equal(button['aria-label'], 'Download 1.0.1');
  button.focus();
  await Promise.resolve();
  assert.equal(nodes['update-notes'].textContent, 'Release notes · <script>plain text</script>');
  assert.equal(nodes['update-tip'].hidden, false);
  doc.keydown({ key: 'Escape' });
  assert.equal(nodes['update-tip'].hidden, true);
  nodes.updates.onmouseenter();
  assert.deepEqual(calls, ['notes']);
  button.onclick();
  assert.deepEqual(calls, ['notes', 'download']);
  for (const phase of ['downloading', 'verifying']) {
    show(phase, { percent: 100 });
    assert.equal(nodes.updates.dataset.icon, 'progress');
    assert.equal(nodes['update-progress'].value, 100);
    assert.match(nodes['update-title'].textContent, /100%/);
    assert.equal(button['aria-disabled'], 'true');
    button.onclick();
    assert.equal(calls.length, 2);
    assert.equal(nodes['cancel-update'].hidden, false);
  }
  show('ready', { restart: true });
  assert.equal(nodes.updates.dataset.icon, 'ready');
  assert.equal(button['aria-haspopup'], 'dialog');
  assert.equal(nodes['cancel-update'].hidden, true);
  assert.match(button['aria-label'], /Install and restart/);
  button.onclick();
  assert.equal(calls.at(-1), 'review');
  show('ready', { restart: false });
  assert.match(button['aria-label'], /Open installer/);
  assert.ok(!calls.includes('install'));
});

test('cancellation restores focus, retry preserves consent and managed packages never offer restart', () => {
  const { nodes, calls, show, doc } = toolbar();
  show('downloading', { percent: 35 });
  nodes['cancel-update'].focus();
  nodes['cancel-update'].onclick();
  assert.equal(calls.at(-1), 'cancel');
  assert.equal(doc.activeElement, nodes.upgrade);
  show('verificationFailed');
  nodes.upgrade.onclick();
  assert.equal(calls.at(-1), 'download');
  show('checkFailed');
  nodes.upgrade.onclick();
  assert.equal(calls.at(-1), 'check');
  for (const phase of ['unsupported', 'brew']) {
    show(phase, {}, true);
    assert.equal(nodes.updates.dataset.icon, 'error');
    assert.equal(nodes.upgrade['aria-haspopup'], undefined);
    assert.equal(nodes['update-tip'].hidden, false);
    nodes.upgrade.onclick();
    assert.equal(calls.at(-1), 'check');
  }
});

test('notes must match the stable tag and have a bounded plain text fallback', async () => {
  const version = '1.0.1';
  const read = (extra = {}) =>
    releaseNotes(version, async (url) => {
      assert.equal(url, 'https://api.github.com/repos/GA16-24/Litescape/releases/tags/v1.0.1');
      return { tag_name: 'v1.0.1', draft: false, prerelease: false, ...extra };
    });
  assert.equal(await read(), '');
  for (const extra of [{ tag_name: 'v1.0.2' }, { draft: true }, { prerelease: true }, { body: {} }])
    assert.equal(await read({ body: 'Ignored', ...extra }), '');
  assert.equal(
    await read({ body: '**Faster** [meshes](https://example.org) <img src="bad">\u202e ![photo](url)' }),
    'Faster meshes',
  );
  assert.equal((await read({ body: 'x'.repeat(5000) })).length, 360);
  assert.equal(await releaseNotes('../other', () => assert.fail()), '');
});

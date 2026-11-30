// Run with: node --test desktop/backforward.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addBackForward, backForward } from './backforward.js';

/** A page's window: its key listener, and the history steps it was asked for. */
function page() {
  const on = {};
  const steps = [];
  return {
    steps,
    addEventListener: (type, fn) => {
      on[type] = fn;
    },
    history: { go: (n) => steps.push(n) },
    fire(type, props) {
      const e = { defaultPrevented: false, preventDefault: () => (e.defaultPrevented = true), ...props };
      on[type](e);
      return e.defaultPrevented;
    },
  };
}

/** A window's webContents: its listeners, the scripts it ran and how often its history was cleared. */
function contents() {
  const on = {};
  const c = {
    scripts: [],
    cleared: 0,
    on: (type, fn) => {
      on[type] = fn;
    },
    navigationHistory: { clear: () => c.cleared++ },
    executeJavaScript: (code) => {
      c.scripts.push(code);
      return Promise.resolve();
    },
    emit: (type, ...args) => on[type]({}, ...args),
  };
  return c;
}

test('macOS: ⌘[ and ⌘] go back and forward, and nothing else does', () => {
  const w = page();
  backForward('darwin', w);
  assert.equal(w.fire('keydown', { metaKey: true, code: 'BracketLeft' }), true);
  w.fire('keydown', { metaKey: true, code: 'BracketRight' });
  w.fire('keydown', { metaKey: true, shiftKey: true, code: 'BracketLeft' }); // ⌘{
  w.fire('keydown', { metaKey: true, altKey: true, code: 'BracketLeft' });
  w.fire('keydown', { code: 'BracketLeft' });
  w.fire('keydown', { altKey: true, key: 'ArrowLeft' });
  assert.deepEqual(w.steps, [-1, 1]);
});

for (const platform of ['win32', 'linux']) {
  test(`${platform}: Alt+← and Alt+→ go back and forward, and nothing else does`, () => {
    const w = page();
    backForward(platform, w);
    w.fire('keydown', { altKey: true, key: 'ArrowLeft' });
    w.fire('keydown', { altKey: true, key: 'ArrowRight' });
    w.fire('keydown', { altKey: true, ctrlKey: true, key: 'ArrowLeft' }); // AltGr on Windows
    w.fire('keydown', { key: 'ArrowLeft' }); // the viewer's own arrows
    w.fire('keydown', { metaKey: true, code: 'BracketLeft' });
    assert.deepEqual(w.steps, [-1, 1]);
  });
}

test('the script the page runs works on its own', () => {
  const c = contents();
  addBackForward(c, 'linux');
  c.emit('dom-ready');
  const w = page();
  new Function('window', c.scripts[0])(w);
  w.fire('keydown', { altKey: true, key: 'ArrowLeft' });
  assert.deepEqual(w.steps, [-1]);
});

test('a different page starts a fresh history; a view change or a reload keeps it', () => {
  const c = contents();
  addBackForward(c, 'darwin');
  c.emit('did-navigate', 'file:///app/waiting.html');
  c.emit('did-navigate', 'http://127.0.0.1:8723/');
  assert.equal(c.cleared, 2);
  c.emit('did-navigate', 'http://127.0.0.1:8723/?server=k#/shared/a'); // reloaded after picking another server
  assert.equal(c.cleared, 2);
  c.emit('did-navigate', 'http://127.0.0.1:8724/'); // the game restarted on another port
  c.emit('did-navigate', 'file:///app/waiting.html');
  assert.equal(c.cleared, 4);
});

test("recover.js's error page keeps the page that died, so its Try again can go back to it", () => {
  const c = contents();
  addBackForward(c, 'darwin');
  c.emit('did-navigate', 'http://127.0.0.1:8723/#/shared/a');
  c.emit('did-navigate', 'data:text/html;charset=utf-8,stopped');
  assert.equal(c.cleared, 1);
  c.emit('did-navigate', 'http://127.0.0.1:8723/#/shared/a'); // Try again: the error page drops out of Forward
  assert.equal(c.cleared, 2);
});

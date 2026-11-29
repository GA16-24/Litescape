// Run with: node --test desktop/recover.test.mjs
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { gaveUp, LIMIT, reloadOnCrash } from './recover.js';

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e9 }));
afterEach(() => mock.timers.reset());

/** A fake webContents that records what reloadOnCrash asked of it. */
function page() {
  const wc = new EventEmitter();
  wc.did = [];
  wc.destroyed = false;
  wc.isDestroyed = () => wc.destroyed;
  wc.url = 'http://127.0.0.1:8723/';
  wc.getURL = () => wc.url;
  wc.reload = () => wc.did.push('reload');
  wc.loadURL = async (url) => {
    wc.url = url;
    wc.did.push(url);
  };
  wc.die = (reason = 'crashed') => wc.emit('render-process-gone', {}, { reason, exitCode: 1 });
  reloadOnCrash(wc);
  return wc;
}

test('a page that dies is reloaded a second later', () => {
  const wc = page();
  wc.die('oom');
  mock.timers.tick(999);
  assert.deepEqual(wc.did, []);
  mock.timers.tick(1);
  assert.deepEqual(wc.did, ['reload']);
});

test('closing a window or quitting reloads nothing', () => {
  const wc = page();
  wc.die('clean-exit');
  mock.timers.tick(60000);
  assert.deepEqual(wc.did, []);
  // died, then the window closed before the reload was due
  wc.die('killed');
  wc.destroyed = true;
  mock.timers.tick(60000);
  assert.deepEqual(wc.did, []);
});

test('a page that keeps dying backs off, then shows why instead of reloading again', () => {
  const wc = page();
  for (const wait of [1000, 2000, 4000]) {
    const before = wc.did.length;
    wc.die('oom');
    mock.timers.tick(wait - 1);
    assert.equal(wc.did.length, before);
    mock.timers.tick(1);
    assert.deepEqual(wc.did.slice(before), ['reload']);
  }
  wc.die('oom');
  mock.timers.tick(0);
  assert.equal(wc.did.length, LIMIT + 1);
  assert.equal(wc.did.at(-1), gaveUp('oom'));
  assert.match(decodeURIComponent(wc.did.at(-1)), /ran out of memory.*history\.back\(\)/s);
  // the error page failing to load at all retries it with the backoff, not at once
  wc.url = 'http://127.0.0.1:8723/';
  wc.die('launch-failed');
  mock.timers.tick(15999);
  assert.equal(wc.did.length, LIMIT + 1);
  mock.timers.tick(1);
  assert.equal(wc.did.at(-1), gaveUp('launch-failed'));
  // the error page dying too reloads it in place, so Try again still has the viewer to go back to, and keeps backing
  // off up to 32 s, so a renderer that can't start doesn't spin
  for (const wait of [32000, 32000]) {
    const before = wc.did.length;
    wc.die('launch-failed');
    mock.timers.tick(wait - 1);
    assert.equal(wc.did.length, before);
    mock.timers.tick(1);
    assert.deepEqual(wc.did.slice(before), ['reload']);
  }
});

test('a page that lived a minute starts the count over', () => {
  const wc = page();
  for (let i = 0; i < LIMIT; i++) {
    wc.die();
    mock.timers.tick(5000);
  }
  mock.timers.tick(60000);
  wc.die();
  mock.timers.tick(1000);
  assert.deepEqual(wc.did, Array(LIMIT + 1).fill('reload'));
});

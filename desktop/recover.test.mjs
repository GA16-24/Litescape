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
  wc.loads = true; // false: a renderer can't start, so a load never commits
  wc.loadURL = async (url) => {
    wc.did.push(url);
    if (!wc.loads) return;
    wc.url = url;
    wc.emit('did-navigate');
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

/** Kills the page until the error page is up: three reloads at 1, 2 and 4 s, then the error page at once. */
function giveUp(wc, reason = 'oom') {
  for (const wait of [1000, 2000, 4000]) {
    const before = wc.did.length;
    wc.die(reason);
    mock.timers.tick(wait - 1);
    assert.equal(wc.did.length, before);
    mock.timers.tick(1);
    assert.deepEqual(wc.did.slice(before), ['reload']);
  }
  wc.die(reason);
  mock.timers.tick(0);
  assert.equal(wc.did.length, LIMIT + 1);
  assert.equal(wc.did.at(-1), gaveUp(reason));
}

test('a page that keeps dying backs off, then shows why instead of reloading again', () => {
  const wc = page();
  giveUp(wc);
  assert.match(decodeURIComponent(wc.did.at(-1)), /running out of memory.*history\.back\(\)/s);
  // the error page dying too is reloaded in place, so Try again still has the viewer to go back to, backing off
  for (const wait of [16000, 32000, 32000]) {
    const before = wc.did.length;
    wc.die('killed');
    mock.timers.tick(wait - 1);
    assert.equal(wc.did.length, before);
    mock.timers.tick(1);
    assert.deepEqual(wc.did.slice(before), ['reload']);
  }
});

test('after Try again, a page that dies again shows the error page at once', () => {
  const wc = page();
  giveUp(wc);
  wc.url = 'http://127.0.0.1:8723/'; // history.back()
  wc.emit('did-navigate');
  wc.die('oom');
  mock.timers.tick(0);
  assert.equal(wc.did.at(-1), gaveUp('oom'));
});

test('an error page that never loads is retried with the backoff, not at once', () => {
  const wc = page();
  wc.loads = false;
  giveUp(wc, 'launch-failed');
  for (const wait of [16000, 32000]) {
    const before = wc.did.length;
    wc.die('launch-failed');
    mock.timers.tick(wait - 1);
    assert.equal(wc.did.length, before);
    mock.timers.tick(1);
    assert.deepEqual(wc.did.slice(before), [gaveUp('launch-failed')]);
  }
});

test('a pending retry does nothing once another page loads', () => {
  const wc = page();
  giveUp(wc);
  wc.url = 'http://127.0.0.1:8723/'; // Try again
  wc.emit('did-navigate');
  wc.die();
  wc.loads = false; // the error page can't load, so the next try backs off 16 s
  mock.timers.tick(0);
  wc.die();
  wc.emit('did-navigate'); // meanwhile tick() loads the waiting page, or the player presses Cmd+R
  const before = wc.did.length;
  mock.timers.tick(60000);
  assert.equal(wc.did.length, before);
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

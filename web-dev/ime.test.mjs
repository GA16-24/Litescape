// node --test web-dev/ime.test.mjs — keys an IME uses to pick and confirm a word never reach the viewer's handlers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holdImeKeys } from '../src/client/resources/web/ime.js';

/** Dispatches a keydown with these fields on a window with the guard and one viewer handler; true if the handler ran. */
function reaches(fields) {
  const win = new EventTarget();
  holdImeKeys(win);
  let ran = false;
  win.addEventListener('keydown', () => {
    ran = true;
  });
  win.dispatchEvent(Object.assign(new Event('keydown'), fields));
  return ran;
}

test('Enter, arrows and Escape during a composition stop at the guard, whatever their keyCode', () => {
  for (const [key, keyCode] of Object.entries({ Enter: 13, ArrowDown: 40, ArrowUp: 38, Escape: 27 })) {
    assert.equal(reaches({ key, isComposing: true, keyCode }), false, key);
    assert.equal(reaches({ key, isComposing: true, keyCode: 229 }), false, key);
  }
});

test('the guard listens in the capture phase, so it runs before handlers below window, and leaves the key to the IME', () => {
  const calls = [];
  holdImeKeys({ addEventListener: (...args) => calls.push(args) });
  assert.equal(calls[0][2], true);
  const e = Object.assign(new Event('keydown', { cancelable: true }), { isComposing: true, keyCode: 229 });
  calls[0][1](e);
  assert.equal(e.defaultPrevented, false);
});

test("Safari's confirming Enter, with isComposing false and keyCode 229, stops too", () => {
  assert.equal(reaches({ key: 'Enter', isComposing: false, keyCode: 229 }), false);
});

test('keys outside a composition still reach the viewer', () => {
  assert.equal(reaches({ key: 'Enter', isComposing: false, keyCode: 13 }), true);
  assert.equal(reaches({ key: 'Escape', isComposing: false, keyCode: 27 }), true);
});

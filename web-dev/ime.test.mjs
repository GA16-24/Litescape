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

test('Enter, arrows and Escape during a composition stop at the guard', () => {
  for (const key of ['Enter', 'ArrowDown', 'ArrowUp', 'Escape'])
    assert.equal(reaches({ key, isComposing: true, keyCode: 229 }), false, key);
});

test("Safari's confirming Enter, with isComposing false and keyCode 229, stops too", () => {
  assert.equal(reaches({ key: 'Enter', isComposing: false, keyCode: 229 }), false);
});

test('keys outside a composition still reach the viewer', () => {
  assert.equal(reaches({ key: 'Enter', isComposing: false, keyCode: 13 }), true);
  assert.equal(reaches({ key: 'Escape', isComposing: false, keyCode: 27 }), true);
});

// node --test web-dev/keys.test.mjs — checks which shortcut a key press means on different keyboard layouts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortcutKey } from '../src/client/resources/web/keys.js';

const key = (k, code) => shortcutKey({ key: k, code });

test('a Latin layout uses the typed letter', () => {
  assert.equal(key('f', 'KeyF'), 'f');
  assert.equal(key('F', 'KeyF'), 'f'); // Shift or Caps Lock
  assert.equal(key('u', 'KeyF'), 'u'); // Dvorak: F is where QWERTY has it, but types U
  assert.equal(key('k', 'KeyV'), 'k'); // Dvorak's K, which Cmd+K must follow
  assert.equal(key('q', 'KeyA'), 'q'); // AZERTY
  assert.equal(key('ı', 'KeyR'), 'ı'); // Turkish F: a Latin letter outside ASCII, so R stays on the key labelled R
  assert.equal(key('İ', 'KeyI'), 'i\u0307'); // lowercasing can produce more than one code point
});

test('a non-Latin layout falls back to the physical letter key', () => {
  assert.equal(key('а', 'KeyF'), 'f'); // Russian
  assert.equal(key('А', 'KeyF'), 'f'); // Russian with Shift
  assert.equal(key('л', 'KeyK'), 'k'); // Russian, for Cmd/Ctrl+K
  assert.equal(key('ㄹ', 'KeyF'), 'f'); // Korean 2-set
  assert.equal(key('φ', 'KeyF'), 'f'); // Greek
  assert.equal(key('ิ', 'KeyB'), 'b'); // Thai Kedmanee: a vowel sign, not a letter
  assert.equal(key('ि', 'KeyF'), 'f'); // Hindi InScript: a vowel sign
  assert.equal(key('لا', 'KeyB'), 'b'); // Arabic 101: two characters on one key
  assert.equal(key('ٍ', 'KeyS'), 's'); // Arabic 101 Shift+S: a combining mark of Arabic's own
  assert.equal(key('ٌ', 'KeyS'), 's'); // Persian Shift+S
  assert.equal(key('،', 'KeyK'), 'k'); // Arabic 101 Shift+K: Arabic punctuation, so Ctrl+Shift+K opens search as on QWERTY
  assert.equal(key('\u0301', 'KeyS'), '\u0301'); // a generic combining mark isn't a layout's letter
  assert.equal(key('ж', 'Semicolon'), 'ж'); // Russian, but not a letter key on QWERTY
  assert.equal(shortcutKey({ key: 'Л', code: 'KeyK', altKey: true }), 'л');
  // AltGr on Windows sets ctrlKey and altKey; its character must not turn into Ctrl+K
  assert.equal(shortcutKey({ key: 'क़', code: 'KeyK', ctrlKey: true, altKey: true }), 'क़');
});

test('digits, ? and named keys stay as typed', () => {
  assert.equal(key('1', 'Digit1'), '1');
  assert.equal(key('é', 'Digit2'), 'é'); // AZERTY's unshifted 2 isn't a letter key, so it doesn't become one
  assert.equal(key('?', 'Digit7'), '?'); // Russian types ? with Shift+7
  assert.equal(key('Escape', 'Escape'), 'Escape');
  assert.equal(key('ArrowUp', 'ArrowUp'), 'ArrowUp');
});

test('an incomplete keydown preserves missing and empty keys and works without a physical code', () => {
  assert.equal(key(undefined, undefined), undefined);
  assert.equal(shortcutKey({}), undefined); // Chrome's autofill keydown
  assert.equal(key('', 'KeyK'), '');
  assert.equal(shortcutKey({ key: 'Я' }), 'я');
});

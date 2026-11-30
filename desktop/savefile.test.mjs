// Run with: node --test desktop/savefile.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readList, writeList } from './savefile.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-savefile-'));
const quiet = (fn) => {
  const error = console.error;
  console.error = () => {};
  try {
    return fn();
  } finally {
    console.error = error;
  }
};
// Root reads anything, and Windows has no POSIX modes.
const modes = process.platform !== 'win32' && process.getuid?.() !== 0;

test('a missing file is an empty list, and a saved one reads back', () => {
  const file = path.join(dir(), 'sub', 'folders.json');
  assert.deepEqual(readList(file), []);
  writeList(file, ['/a', '/b']);
  assert.deepEqual(readList(file), ['/a', '/b']);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['folders.json']); // no temp file left behind
});

for (const [what, text] of [
  ['cut off mid-write', '["/a", "/b'],
  ['not a list', '{"a":1}'],
  ['a list with a non-path', '["/a", null]'],
]) {
  test(`a file that is ${what} is moved aside and kept, then a new one is saved next to it`, () => {
    const d = dir();
    const file = path.join(d, 'folders.json');
    fs.writeFileSync(file, text);
    assert.deepEqual(
      quiet(() => readList(file)),
      [],
    );
    const [aside] = fs.readdirSync(d);
    assert.match(aside, /^folders\.json\.unreadable-\d{8}-\d{6}$/);
    assert.equal(fs.readFileSync(path.join(d, aside), 'utf8'), text);
    writeList(file, ['/c']);
    assert.deepEqual(fs.readdirSync(d).sort(), ['folders.json', aside]);
  });
}

test('an unreadable file is moved aside unchanged', { skip: !modes }, () => {
  const d = dir();
  const file = path.join(d, 'schematics.json');
  fs.writeFileSync(file, '["/kept.litematic"]');
  fs.chmodSync(file, 0);
  assert.deepEqual(
    quiet(() => readList(file)),
    [],
  );
  const [aside] = fs.readdirSync(d);
  assert.match(aside, /^schematics\.json\.unreadable-/);
  fs.chmodSync(path.join(d, aside), 0o600);
  assert.equal(fs.readFileSync(path.join(d, aside), 'utf8'), '["/kept.litematic"]');
});

test("a bad file that can't be moved aside throws and stays as it was", { skip: !modes }, () => {
  const d = dir();
  const file = path.join(d, 'folders.json');
  fs.writeFileSync(file, '["/a');
  fs.chmodSync(d, 0o555);
  try {
    assert.throws(() => quiet(() => readList(file)), /won't save over it/);
  } finally {
    fs.chmodSync(d, 0o755);
  }
  assert.deepEqual(fs.readdirSync(d), ['folders.json']);
  assert.equal(fs.readFileSync(file, 'utf8'), '["/a');
});

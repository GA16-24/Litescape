import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comments, problems } from './comments.mjs';

const texts = (src, lang = 'js') => comments(src, lang).map((c) => c.text.trim());
const reasons = (src, lang = 'js') => problems(src, lang).map((p) => `${p.line}: ${p.reason.split(';')[0]}`);

test('comment markers inside strings, templates and regex literals are not comments', () => {
  const src = [
    'const a = \'// no\', b = "/* no */";',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: JS source under test, not a template
    'const t = `/* no ${x.map((y) => { return `// ${y}`; })} */`; // yes 1',
    'const r = /\\/\\/[/*]/g.test(a) / 2; /* yes 2 */',
    'if (x) return /* yes 3 */ /[//]/;',
    'x = a++ / b; // yes 4',
  ].join('\n');
  assert.deepEqual(texts(src), ['yes 1', 'yes 2', 'yes 3', 'yes 4']);
  assert.deepEqual(texts('String s = """\n  // no\n  """; char c = \'/\'; // yes', 'java'), ['yes']);
  assert.deepEqual(texts('a { background: url(//x.png); } /* yes */', 'css'), ['yes']);
});

test('a comment may span four lines, not five', () => {
  assert.deepEqual(reasons('/**\n * a\n * b\n */\nf();'), []);
  assert.deepEqual(reasons('/**\n * a\n * b\n * c\n */\nf();'), ['1: comment spans 5 lines']);
  assert.deepEqual(reasons('x();\n// a\n// b\n// c\n// d\n// e\nf();'), ['2: comment spans 5 lines']);
  assert.deepEqual(reasons('// a\n// b\n// c\n  // d\n  // e'), []);
  assert.deepEqual(reasons('a(); // a\nb(); // b\nc(); // c\nd(); // d\ne(); // e'), []);
  assert.deepEqual(reasons('/*\n * Copyright 2026 someone\n *\n * MIT\n *\n */'), []);
});

test('section dividers and commented-out code fail', () => {
  assert.deepEqual(reasons('// ---- helpers ----\nf();'), ['1: section divider']);
  assert.deepEqual(reasons('// -------------------- data loading'), ['1: section divider']);
  assert.deepEqual(reasons('/* ==== */', 'css'), ['1: section divider']);
  assert.deepEqual(reasons('// const x = f(y);\n// if (x) {\n// }'), ['1: commented-out code']);
  assert.deepEqual(reasons('\t//return player.serverLevel();', 'java'), ['1: commented-out code']);
  assert.deepEqual(reasons('// Rebuild once it settles: a rebuild mid-press swallows the click.'), []);
  assert.deepEqual(reasons('// === here, not ==, since 0 must not match'), []);
});

test('tool directives and Stonecutter version comments are left alone', () => {
  assert.deepEqual(reasons('/* biome-ignore lint/x: a\n b\n c\n d\n e */', 'css'), []);
  const java = [
    '//? if >=1.21.11 {',
    'Level l = player.level();',
    '//?} else',
    '//Level l = player.serverLevel();',
    '//? if >=26.1 {',
    'f();',
    '//?} elif >=1.21.5 {',
    '/*g();',
    'h();',
    'i();',
    'j();',
    '*///?}',
  ].join('\n');
  assert.deepEqual(reasons(java, 'java'), []);
});

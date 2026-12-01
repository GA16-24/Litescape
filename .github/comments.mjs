// Fails on the comments CONTRIBUTING.md "Project conventions" rules out that a script can spot. CI runs it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAX_LINES = 4;
const KEYWORDS = new Set('return typeof case in of new delete void throw else do yield await instanceof'.split(' '));
const DIRECTIVE = /^\s*(?:biome-ignore|eslint-|@ts-|prettier-ignore|noinspection|@formatter:)/;
const LICENCE = /^!|@license|\bcopyright\b|SPDX-License-Identifier/i;
const DIVIDER = /^[-=*#~_/+]{3,}/;
const CODE =
  /^(?:(?:(?:const|let|var|final|[A-Z][\w<>[\], ]*)\s+[\w${}[\], ]+=.*|import\s.+|(?:await\s+|return\s+)?[\w$.]+\(.*\)|[\w$.[\]]+\s*=\s*.+);|(?:if|for|while|switch)\s*\(.*\)\s*\{|\}(?:\s*else\s*\{)?)$/;

const langOf = (file) => ({ js: 'js', mjs: 'js', java: 'java', css: 'css' })[file.split('.').pop()];

// A tokenizer just good enough to tell comments from strings, template literals and regex literals.
export function comments(src, lang) {
  const out = [];
  const braces = []; // `{` depth inside each open template `${`
  const push = (type, start, end, text) => out.push({ type, start, end, text });
  const word = /[\w$]+/y;
  const upTo = (s, from) => (src.indexOf(s, from) < 0 ? src.length : src.indexOf(s, from) + s.length);
  let i = 0;
  let regexOk = true;
  let template = false;
  const skipQuoted = (q) => {
    for (i++; i < src.length && src[i] !== q && src[i] !== '\n'; i++) if (src[i] === '\\') i++;
    i++;
  };
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (template) {
      if (c === '\\') i += 2;
      else if (c === '`') [template, regexOk, i] = [false, false, i + 1];
      else if (c === '$' && d === '{') {
        braces.push(0);
        [template, regexOk, i] = [false, true, i + 2];
      } else i++;
    } else if (c === '/' && d === '/' && lang !== 'css') {
      const end = src.includes('\n', i) ? src.indexOf('\n', i) : src.length;
      push('line', i, end, src.slice(i + 2, end));
      i = end;
    } else if (c === '/' && d === '*') {
      const end = upTo('*/', i + 2);
      push('block', i, end, src.slice(i + 2, end - 2));
      i = end;
    } else if (/\s/.test(c)) {
      i++;
    } else if (lang === 'java' && src.startsWith('"""', i)) {
      i = upTo('"""', i + 3);
      regexOk = false;
    } else if (c === '"' || c === "'") {
      skipQuoted(c);
      regexOk = false;
    } else if (lang === 'js' && c === '`') {
      [template, i] = [true, i + 1];
    } else if (lang === 'js' && c === '/' && regexOk) {
      i++;
      for (let cls = false; i < src.length && src[i] !== '\n' && (cls || src[i] !== '/'); i++) {
        if (src[i] === '\\') i++;
        else if (src[i] === '[') cls = true;
        else if (src[i] === ']') cls = false;
      }
      i++;
      regexOk = false;
    } else if (c === '}' && braces.at(-1) === 0) {
      braces.pop();
      [template, i] = [true, i + 1];
    } else {
      word.lastIndex = i;
      const w = word.exec(src)?.[0];
      if (w) {
        regexOk = KEYWORDS.has(w);
        i += w.length;
        continue;
      }
      if (c === '{' && braces.length) braces[braces.length - 1]++;
      if (c === '}' && braces.length) braces[braces.length - 1]--;
      regexOk = c !== ')' && c !== ']' && !('+-'.includes(c) && src[i - 1] === c);
      i++;
    }
  }
  return out;
}

const textLines = (c) =>
  c.text
    .split('\n')
    .map((l) => l.replace(/^\s*\*?\s?/, '').trim())
    .filter(Boolean);

// Stonecutter's `//?` lines and the code they switch off are code, not comments.
function stonecutter(c, src, lineStart) {
  if (c.text.startsWith('?') || src.startsWith('//?', c.end)) return true;
  const start = lineStart(c.start);
  const prev = src.slice(lineStart(start - 2), start).trim();
  return c.type === 'line' && /^\/\/\?/.test(prev) && !/[{}]$/.test(prev);
}

// Comments with the 1-based lines they span. `//` lines on their own, one under the other at one indent, are one comment.
function blocks(src, lang) {
  const lineStart = (o) => src.lastIndexOf('\n', o) + 1;
  const lineOf = (o) => src.slice(0, o).split('\n').length;
  const groups = [];
  let last;
  for (const c of comments(src, lang)) {
    if (lang === 'java' && stonecutter(c, src, lineStart)) continue;
    const line = lineOf(c.start);
    const col = c.start - lineStart(c.start);
    const own = c.type === 'line' && !src.slice(lineStart(c.start), c.start).trim();
    if (own && last?.own && last.line === line - 1 && last.col === col) groups.at(-1).comments.push(c);
    else groups.push({ line, comments: [c] });
    last = { own, line, col };
  }
  return groups.map((g) => ({
    ...g,
    endLine: lineOf(g.comments.at(-1).end - 1),
    lines: g.comments.flatMap(textLines),
  }));
}

export function problems(src, lang) {
  const found = [];
  for (const { line, endLine, comments: cs, lines } of blocks(src, lang)) {
    if (!lines.length || cs.some((c) => DIRECTIVE.test(c.text))) continue;
    const reason = lines.some((l) => DIVIDER.test(l))
      ? 'section divider; let the code show the grouping'
      : cs[0].type === 'line' && lines.every((l) => CODE.test(l))
        ? 'commented-out code; git keeps the history'
        : endLine - line >= MAX_LINES && !LICENCE.test(cs.map((c) => c.text).join('\n'))
          ? `comment spans ${endLine - line + 1} lines; cut it to ${MAX_LINES} or fewer, keeping only the constraint`
          : null;
    if (reason) found.push({ line, reason });
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync('git', ['ls-files', '*.js', '*.mjs', '*.java', '*.css'], { encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && !f.split('/').includes('vendor'));
  let failed = 0;
  for (const file of files) {
    for (const p of problems(readFileSync(file, 'utf8'), langOf(file))) {
      console.error(`${file}:${p.line}: ${p.reason}`);
      failed++;
    }
  }
  if (failed) process.exit(1);
}

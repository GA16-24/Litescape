import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path/posix';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const { build } = JSON.parse(readFileSync(new URL('desktop/package.json', root), 'utf8'));
const workflow = readFileSync(new URL('./workflows/desktop.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

// This workflow uses a plain list of positive paths. Reject unfamiliar syntax instead of skipping a rule.
const paths = workflow.split('  pull_request:\n    paths:\n')[1].split(/\n(?=\S)/)[0];
const rules = paths
  .trimEnd()
  .split('\n')
  .map((line) => {
    const rule = /^ {6}- ([\w./*-]+)$/.exec(line);
    assert.ok(rule, `Unsupported Desktop PR path ${line}`);
    return rule[1];
  });
const triggers = (file) => rules.some((rule) => matchesGlob(file, rule));
const script = /\.[cm]?js$/;

function scriptsIn(directory, patterns) {
  const include = patterns.filter((p) => !p.startsWith('!'));
  const exclude = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  return globSync(include, { cwd: new URL(directory, root), exclude })
    .filter((file) => script.test(file))
    .map((file) => join(directory, file.replaceAll('\\', '/')));
}

function packagedScripts(copies) {
  const scripts = scriptsIn('desktop', build.files);
  for (const { from, to, filter = ['**/*'] } of copies) {
    if (to === 'mod') continue;
    const source = join('desktop', from);
    if (script.test(source)) scripts.push(source);
    else scripts.push(...scriptsIn(source, filter));
  }
  return scripts;
}

test('editing any packaged script alone triggers the Desktop PR builds', () => {
  const scripts = packagedScripts(build.extraResources);
  for (const file of ['desktop/main.js', 'open-look/look.mjs', 'src/client/resources/web/shapes/index.js']) {
    assert.ok(scripts.includes(file), file);
  }
  assert.ok(!scripts.includes('open-look/build.mjs'));
  assert.deepEqual(
    scripts.filter((file) => !triggers(file)),
    [],
  );
});

test('the Desktop path check catches a new copy and leaves unrelated edits alone', () => {
  const extra = 'src/client/resources/web/route-control.js';
  const scripts = packagedScripts([...build.extraResources, { from: `../${extra}`, to: extra }]);
  assert.deepEqual(
    scripts.filter((file) => !triggers(file)),
    [extra],
  );
  for (const file of ['README.md', 'src/client/resources/web/app.js', 'web-dev/sections.test.mjs']) {
    assert.ok(!triggers(file), file);
  }
});

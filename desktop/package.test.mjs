// The packaged app carries only what package.json's build.files and extraResources name, so a module they miss stops
// it from starting. web-dev/app-starts.mjs starts the real package; this finds the missing file on every PR.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const here = import.meta.dirname;
const { main, build } = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));

/** main.js and every file it leads to: imports, and file names in quotes, such as a page's in loadFile(). */
function loaded() {
  const files = new Set([main]);
  for (const file of files) {
    const text = fs.existsSync(path.join(here, file)) ? fs.readFileSync(path.join(here, file), 'utf8') : '';
    for (const [, name] of text.matchAll(/['"`]([\w./${}-]+\.(?:[cm]?js|html|css|svg|png))['"`]/g)) {
      const rel = path.join(path.dirname(file), name);
      // ./locales/${code}.js is every file there. An import must exist; other quoted text may not be a file at all.
      const found = fs.globSync(rel.replace(/\$\{\w+\}/g, '*'), { cwd: here });
      for (const f of found.length || !/^\.\.?\//.test(name) ? found : [rel]) files.add(f);
    }
  }
  return [...files].sort();
}

test('the package has every file the app loads, and no others', () => {
  // i18n.js imports ../src/…/translate.js, which is beside app.asar in the packaged app.
  const beside = build.extraResources
    .filter((r) => r.to !== 'mod')
    .flatMap(({ from, to, filter = ['*'] }) => {
      if (from.endsWith('.js')) return `../${to}`;
      const not = filter.filter((f) => f.startsWith('!')).map((f) => f.slice(1));
      return fs.globSync(filter, { cwd: path.join(here, from), exclude: not }).map((f) => `../${to}/${f}`);
    });
  const packaged = [...fs.globSync(build.files, { cwd: here }), ...beside];
  assert.deepEqual(packaged.sort(), loaded());
});

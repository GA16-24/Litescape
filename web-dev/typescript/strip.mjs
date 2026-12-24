import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { basename, join, resolve } from 'node:path';

const [temp, ...outputs] = process.argv.slice(2);
const checked = new Set(
  readFileSync(join(temp, 'checked'), 'utf8')
    .split(/\r?\n/)
    .map((file) => resolve(file)),
);
for (const output of outputs) {
  const name = basename(output, '.js');
  const input = `web-dev/typescript/${name}.ts`;
  if (!checked.has(resolve(input))) throw new Error(`${input} was not checked by TypeScript`);
  const source = readFileSync(input, 'utf8');
  writeFileSync(join(temp, `${name}.js`), stripTypeScriptTypes(source));
}

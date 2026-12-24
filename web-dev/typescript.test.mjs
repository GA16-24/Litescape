import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('the compiler sees the physical path when the checkout is a symlink', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'checkout alias '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const alias = join(dir, 'repo');
  symlinkSync(join(import.meta.dirname, '..'), alias, 'junction');
  const script = join(alias, 'web-dev', 'typescript', 'check.sh');
  const probe = 'npx() { pwd -L; pwd -P; return 17; }; source "$0"';
  for (const args of [[], ['--write']]) {
    const run = spawnSync('bash', ['-c', probe, script, ...args], { encoding: 'utf8' });
    assert.equal(run.status, 17, run.stderr);
    const [logical, physical] = run.stderr.trim().split(/\r?\n/);
    assert.equal(logical, physical);
  }
});

test('an unchecked source cannot borrow the name of a checked module', (t) => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'strict modules ')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, 'web-dev', 'typescript');
  mkdirSync(dir, { recursive: true });
  const input = join(dir, 'hash.ts');
  const list = join(cwd, 'checked');
  const script = fileURLToPath(new URL('./typescript/strip.mjs', import.meta.url));
  const run = () => spawnSync(process.execPath, [script, cwd, 'viewer/hash.js'], { cwd, encoding: 'utf8' });
  writeFileSync(input, 'type Broken = Missing;\nexport const id = 1;');
  writeFileSync(list, `${join(cwd, 'elsewhere', 'hash.ts')}\n${input}.bak\n`);
  const refused = run();
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /hash\.ts was not checked/);
  writeFileSync(input, 'export const id: number = 1;');
  writeFileSync(list, `${input}\r\n`);
  const accepted = run();
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(readFileSync(join(cwd, 'hash.js'), 'utf8'), /export const id\s*= 1;/);
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./docs-only.sh', import.meta.url));

// Builds the merge commit a pull_request checkout sees: HEAD^1 is the base, HEAD merges a branch that changed `paths`.
function decide(paths, event = 'pull_request', remove = [], args = []) {
  const dir = mkdtempSync(join(tmpdir(), 'docs-only-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
    });
  const write = (p) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), `${Math.random()}`);
  };
  try {
    git('init', '-q', '-b', 'main');
    for (const p of ['README.md', 'src/Main.java', 'base.txt']) write(p);
    git('add', '-A');
    git('commit', '-qm', 'base');
    git('switch', '-qc', 'pr');
    for (const p of paths) write(p);
    for (const [from, to] of remove) {
      mkdirSync(dirname(join(dir, to)), { recursive: true });
      git('mv', from, to);
    }
    git('add', '-A');
    git('commit', '-qm', 'pr', '--allow-empty');
    git('switch', '-q', 'main');
    write('base.txt');
    git('commit', '-qam', 'main moved');
    git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
    return execFileSync(script, args, { cwd: dir, env: { ...process.env, GITHUB_EVENT_NAME: event } })
      .toString()
      .trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('docs-only pull requests skip code jobs', () => {
  assert.equal(decide(['README.md', 'README.zh-CN.md', '.github/pull_request_template.md']), 'code=false');
  assert.equal(
    decide(['.agents/skills/x/SKILL.md', 'docs/images/a.png', 'LICENSE', '.github/ISSUE_TEMPLATE/a.yml']),
    'code=false',
  );
});

test('anything off the allow-list, a rename out of code, a push or an empty diff counts as code', () => {
  for (const p of [
    'src/main/resources/x.md',
    'website/README.md',
    '.github/workflows/README.md',
    'LICENSE.txt',
    'build.gradle',
    '文档.md',
  ]) {
    assert.equal(decide(['README.md', p]), 'code=true', p);
  }
  assert.equal(decide([], 'pull_request', [['src/Main.java', 'docs/Main.java']]), 'code=true');
  assert.equal(decide(['README.md'], 'push'), 'code=true');
  assert.equal(decide([]), 'code=true');
});

test('only standalone app paths drop the game jobs while keeping code checks', () => {
  const scope = (paths, event, moves) => decide(paths, event, moves, ['--scope']);
  assert.equal(scope(['README.md']), 'scope=docs');
  for (const path of ['desktop/main.js', 'website/public/index.html', 'web-dev/export-opens.mjs']) {
    assert.equal(scope([path, 'README.md']), 'scope=app');
    assert.equal(decide([path]), 'code=true');
  }
  for (const path of ['src/client/resources/web/app.js', 'open-look/check.mjs', 'build.gradle', 'unknown']) {
    assert.equal(scope(['desktop/main.js', path]), 'scope=full');
  }
  assert.equal(scope([], 'pull_request', [['src/Main.java', 'desktop/Main.java']]), 'scope=full');
  assert.equal(scope([], 'pull_request', [['README.md', 'desktop/readme.txt']]), 'scope=app');
  for (const event of ['merge_group', 'push', 'workflow_dispatch']) {
    assert.equal(scope(['website/public/index.html'], event), 'scope=full');
  }
  assert.equal(scope([]), 'scope=full');
  const dir = mkdtempSync(join(tmpdir(), 'missing-diff-'));
  try {
    const env = { ...process.env, GITHUB_EVENT_NAME: 'pull_request' };
    assert.equal(execFileSync(script, ['--scope'], { cwd: dir, env, stdio: 'pipe' }).toString().trim(), 'scope=full');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

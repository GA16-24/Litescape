import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./docs-only.sh', import.meta.url));

// Builds the merge commit a pull_request checkout sees: HEAD^1 is the base, HEAD merges a branch that changed `paths`.
function decide(paths, event = 'pull_request', remove = []) {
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
    return execFileSync(script, { cwd: dir, env: { ...process.env, GITHUB_EVENT_NAME: event } })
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

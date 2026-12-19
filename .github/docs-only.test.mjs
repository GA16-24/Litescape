import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./docs-only.sh', import.meta.url));

// Each case merges a fresh PR into a detached copy of the same advanced main, without rebuilding the base history.
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'docs-only-'));
  test.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
    });
  const write = (p) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), `${Math.random()}`);
  };

  git('init', '-q', '-b', 'main');
  for (const p of ['README.md', 'src/Main.java', 'base.txt']) write(p);
  git('add', '-A');
  git('commit', '-qm', 'base');
  write('base.txt');
  git('commit', '-qam', 'main moved');

  return function decide(paths, event = 'pull_request', remove = [], args = []) {
    git('switch', '-qC', 'pr', 'main^');
    for (const p of paths) write(p);
    for (const [from, to] of remove) {
      if (!to) {
        git('rm', '-q', from);
        continue;
      }
      mkdirSync(dirname(join(dir, to)), { recursive: true });
      git('mv', from, to);
    }
    git('add', '-A');
    git('commit', '-qm', 'pr', '--allow-empty');
    git('switch', '-q', '--detach', 'main');
    git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
    return execFileSync(script, args, { cwd: dir, env: { ...process.env, GITHUB_EVENT_NAME: event } })
      .toString()
      .trim();
  };
}
const decide = fixture();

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

const scope = (paths, event, moves) => decide(paths, event, moves, ['--scope']);

test('standalone notes keep browser and security checks, including alongside website changes', () => {
  const notes = ['open-look/README.md', 'open-look/LICENSE', 'journeys/README.md'];
  for (const path of notes) assert.equal(scope([path]), 'scope=app', path);
  assert.equal(decide(notes), 'code=true');
  assert.equal(scope(['website/public/index.html', 'web-dev/glow.test.mjs', 'open-look/README.md']), 'scope=app');
  for (const path of [
    'open-look/LICENSE.txt',
    'open-look/README.md.bak',
    'journeys/nested/README.md',
    'journeys/Inputs.java',
    '.github/workflows/website.yml',
    'versions/26.3/gradle.properties',
  ]) {
    assert.equal(scope([...notes, path]), 'scope=full', path);
  }
  assert.equal(scope([], 'pull_request', [['src/Main.java', 'open-look/LICENSE']]), 'scope=full');
  assert.equal(scope(notes, 'pull_request', [['src/Main.java']]), 'scope=full');
});

test('only standalone app paths drop the game jobs while keeping code checks', () => {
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

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const retry = fileURLToPath(new URL('./retry-downloads.sh', import.meta.url));
const task = 'Set active project to 1.21.1';
const direct = `${task}|-Dorg.gradle.internal.repository.max.tentatives=3`;
const mirror = `${direct}|--init-script|.github/maven-mirror.init.gradle`;

function run(errors, preferMirror = '0', signal = '') {
  const dir = mkdtempSync(join(tmpdir(), 'litescape-retry-'));
  try {
    writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const gradle = `
      IFS='|'
      echo "$*" >> calls
      attempt=$(wc -l < calls)
      error=$(sed -n "$((attempt))p" errors)
      [ -n "$error" ] || exit 0
      printf '%b\\n' "$error" >&2
      case "$SIGNAL" in
        wrapper) kill -INT "$WRAPPER_PID" ;;
        INT|TERM) kill -s "$SIGNAL" "$$" ;;
      esac
      exit $((10 + attempt))
    `;
    writeFileSync(join(dir, 'errors'), `${errors.join('\n')}\n`);
    const env = join(dir, 'env');
    writeFileSync(env, '');
    const command = ['bash', '-c', gradle, 'gradlew', task];
    const result = spawnSync('bash', ['-c', 'export WRAPPER_PID=$$; exec "$@"', '_', retry, ...command], {
      cwd: dir,
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_ENV: env,
        LITESCAPE_MAVEN_MIRROR: preferMirror,
        SIGNAL: signal,
      },
      encoding: 'utf8',
    });
    const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n');
    return { status: result.status, calls, next: readFileSync(env, 'utf8').trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a Maven failure gets a new repository, then a fresh lookup on Central', () => {
  const download = 'Could not download lwjgl-shaderc-3.3.3.jar';
  const missing = 'Could not find gson-2.14.0.jar';
  const limited = 'Could not GET https://repo.maven.apache.org/maven2/ (429 Too Many Requests)';
  const calls = [direct, mirror, `${direct}|--refresh-dependencies`];
  assert.deepEqual(run([]), { status: 0, calls: [direct], next: '' });
  assert.deepEqual(run([download]), { status: 0, calls: [direct, mirror], next: 'LITESCAPE_MAVEN_MIRROR=1' });
  assert.deepEqual(run([limited, missing]), { status: 0, calls, next: 'LITESCAPE_MAVEN_MIRROR=0' });
  assert.deepEqual(run([download, missing, limited]), { status: 13, calls, next: '' });
});

test('the next step starts on the working mirror and can fall back to Central', () => {
  assert.deepEqual(run([], '1'), { status: 0, calls: [mirror], next: '' });
  assert.deepEqual(run(['Could not download gson-2.14.0.jar'], '1'), {
    status: 0,
    calls: [mirror, direct],
    next: 'LITESCAPE_MAVEN_MIRROR=0',
  });
});

test('build and test failures stop immediately even after a download retry', () => {
  assert.deepEqual(run(['Compilation failed']), { status: 11, calls: [direct], next: '' });
  const client = 'Could not download a skin\\n* What went wrong:\\nThe end-to-end test did not finish';
  assert.deepEqual(run([client]), { status: 11, calls: [direct], next: '' });
  assert.deepEqual(run(['Could not resolve io.netty:netty-buffer', 'The end-to-end test did not finish']), {
    status: 12,
    calls: [direct, mirror],
    next: '',
  });
});

test('a shader warning without a Gradle failure heading does not retry a failed client', () => {
  const shader = "Could not find vertex shader attribute 'Normal' to match BindAttributeLocation request.";
  assert.deepEqual(run([shader]), { status: 11, calls: [direct], next: '' });
  const download = `${shader}\\n* What went wrong:\\nCould not find gson-2.14.0.jar`;
  assert.deepEqual(run([download]), { status: 0, calls: [direct, mirror], next: 'LITESCAPE_MAVEN_MIRROR=1' });
});

test('an interrupted build stays failed even after a download error', () => {
  for (const [signal, status] of [
    ['INT', 130],
    ['TERM', 143],
    ['wrapper', 130],
  ]) {
    assert.deepEqual(run(['Connection reset'], '0', signal), { status, calls: [direct], next: '' });
  }
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const retry = fileURLToPath(new URL('./retry-downloads.sh', import.meta.url));
const task = 'Set active project to 1.21.1';
const mirror = `${task}|--init-script|.github/maven-mirror.init.gradle`;

function run(...errors) {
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
      exit $((10 + attempt))
    `;
    writeFileSync(join(dir, 'errors'), `${errors.join('\n')}\n`);
    const result = spawnSync(retry, ['bash', '-c', gradle, 'gradlew', task], {
      cwd: dir,
      env: { PATH: `${dir}:${process.env.PATH}` },
      encoding: 'utf8',
    });
    const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n');
    return { status: result.status, calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a Maven failure gets a new repository, then a fresh lookup on Central', () => {
  const download = 'Could not download lwjgl-shaderc-3.3.3.jar';
  const missing = 'Could not find gson-2.14.0.jar';
  const limited = 'Could not GET https://repo.maven.apache.org/maven2/ (429 Too Many Requests)';
  const calls = [task, mirror, `${task}|--refresh-dependencies`];
  assert.deepEqual(run(), { status: 0, calls: [task] });
  assert.deepEqual(run(download), { status: 0, calls: [task, mirror] });
  assert.deepEqual(run(limited, missing), { status: 0, calls });
  assert.deepEqual(run(download, missing, limited), { status: 13, calls });
});

test('build and test failures stop immediately even after a download retry', () => {
  assert.deepEqual(run('Compilation failed'), { status: 11, calls: [task] });
  const client = 'Could not download a skin\\n* What went wrong:\\nThe end-to-end test did not finish';
  assert.deepEqual(run(client), { status: 11, calls: [task] });
  assert.deepEqual(run('Could not resolve io.netty:netty-buffer', 'The end-to-end test did not finish'), {
    status: 12,
    calls: [task, mirror],
  });
});

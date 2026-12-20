import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { classify } from './ci-flakes.mjs';

const name = 'Test both releases in production clients and dedicated servers';
const workflow = readFileSync(new URL('./workflows/ci.yml', import.meta.url), 'utf8');
const command = workflow.split(name)[1].split('run: ')[1].split('\n')[0];
const gradle = `#!/bin/bash
set -eu
test "$2" = "-Ptest_minecraft=$MINECRAFT"
if [[ "$FAULT" == retry ]]; then
  if [[ ! -f "$RUNNER_TEMP/$MINECRAFT.ready" ]]; then
    touch "$RUNNER_TEMP/$MINECRAFT.ready"
    for ((i=0; i<200; i++)); do
      if [[ -f "$RUNNER_TEMP/$LINE.ready" && -f "$RUNNER_TEMP/$ALSO.ready" ]]; then
        echo 'Could not download dependency'
        exit 1
      fi
      /bin/sleep 0.01
    done
    exit 3
  fi
  python3 - "$RUNNER_TEMP/loom.lock" <<'PY'
import fcntl, sys
with open(sys.argv[1]) as lock:
    try:
        fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit(0)
    sys.exit("Retry lacks exclusive access")
PY
fi
build="versions/$LINE/build"
root="$build/production/$MINECRAFT"
mkdir -p "$build/libs" "$root/client/litweb-fixtures" "$root/server"
echo release > "$build/libs/test.jar"
if [[ "$FAULT" == "$MINECRAFT" || "$FAULT" == both ]]; then
  echo 'java.lang.AssertionError: Failed: planted'
  echo 'dev.ga16.litweb.test.EndToEndTest.check('
  exit 2
fi
echo "> Task :$LINE:productionClientTest"
echo 'BUILD SUCCESSFUL in 1s'
touch "$root/client/litweb-fixtures/passed" "$root/server/litweb-server-ok"
if [[ "$MINECRAFT" == "$ALSO" ]]; then
  case "$FAULT" in
    missing) rm "$root/server/litweb-server-ok" ;;
    mismatch) echo different > "$build/libs/test.jar" ;;
  esac
fi`;

function attempt(FAULT, id, mirror = '0', line = '1.21.6', other = '1.21.8') {
  const dir = mkdtempSync(join(tmpdir(), 'game-pair-'));
  try {
    for (const project of [dir, join(dir, 'litescape-sibling')]) {
      mkdirSync(join(project, '.github'), { recursive: true });
      copyFileSync(new URL('./retry-downloads.sh', import.meta.url), join(project, '.github/retry-downloads.sh'));
      writeFileSync(join(project, 'gradlew'), gradle, { mode: 0o755 });
    }
    mkdirSync(join(dir, 'build/libs'), { recursive: true });
    writeFileSync(join(dir, 'build/libs/test.jar'), 'release\n');
    writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    copyFileSync(new URL('./paired.py', import.meta.url), join(dir, '.github/paired.py'));
    const run = spawnSync('bash', ['-ec', command], {
      cwd: dir,
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        RUNNER_TEMP: dir,
        LINE: line,
        MINECRAFT: line,
        ALSO: other,
        LITESCAPE_MAVEN_MIRROR: mirror,
        FAULT,
      },
      encoding: 'utf8',
      timeout: 10000,
    });
    const failed = FAULT && FAULT !== 'retry';
    assert.equal(run.status, failed ? 1 : 0, run.stderr + run.stdout);
    for (const v of [line, other]) assert.ok(run.stdout.includes(`Minecraft ${v} exited `), run.stdout);
    const conclusion = failed ? 'failure' : 'success';
    const log = `timeZ ##[group]Run ${command}\n${run.stdout.replace(/^/gm, 'timeZ ')}`;
    return {
      id,
      name: `Minecraft ${line} + ${other}`,
      run_id: 1,
      head_sha: 'abc',
      run_attempt: id,
      log,
      conclusion,
      steps: [{ name, conclusion }],
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('first attempts overlap but simultaneous retries are exclusive in either repository order', () => {
  for (const [line, other, mirror] of [
    ['1.21.6', '1.21.8', '0'],
    ['1.21.6', '1.21.8', '1'],
    ['1.21.2', '1.21.3', '0'],
    ['26.1', '26.1.2', '1'],
  ]) {
    const { log } = attempt('retry', 1, mirror, line, other);
    for (const v of [line, other]) assert.ok(log.includes(`[${v}] Could not download dependency`));
  }
});

test('both targets finish, fail independently and only recover with their own complete evidence', async () => {
  const first = attempt('both', 1);
  const second = attempt('1.21.8', 2);
  const third = attempt('1.21.6', 3);
  const ok = attempt('', 4);
  const read = (job) => job.log;
  const mixed = await classify([first], (job) =>
    job.log.replace(
      '[1.21.8] java.lang.AssertionError: Failed: planted',
      "[1.21.8] Could not GET 'https://example.org'",
    ),
  );
  assert.deepEqual(mixed.incidents, [{ job: 1, type: 'infrastructure' }]);
  assert.deepEqual(
    mixed.failures.map((f) => f.id),
    ['EndToEndTest · Minecraft 1.21.6'],
  );
  const result = await classify([first, second, third, ok], read);
  const windows = await classify([first, second, third, ok], (job) => job.log.replaceAll('\n', '\r\n'));
  assert.deepEqual(windows, result);
  assert.deepEqual(
    result.failures.map((f) => [f.id, f.pass]),
    [
      ['EndToEndTest · Minecraft 1.21.6', 2],
      ['EndToEndTest · Minecraft 1.21.8', 3],
    ],
  );
  for (const invalid of [
    attempt('missing', 3),
    attempt('mismatch', 3),
    { ...ok, log: ok.log.replace('1.21.8 exited 0', '1.21.6 exited 0') },
    { ...ok, log: ok.log.replace('1.21.8 exited 0', '') },
  ]) {
    assert.equal((await classify([second, invalid], read)).failures[0].pass, null);
  }
});

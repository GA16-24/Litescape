import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const ci = readFileSync(new URL('./workflows/ci.yml', import.meta.url), 'utf8');
function step(name, workflow = ci) {
  const lines = workflow.split(name)[1].split('run: |\n')[1].split('\n');
  return lines
    .slice(
      0,
      lines.findIndex((line) => !line.startsWith('          ')),
    )
    .map((line) => line.slice(10))
    .join('\n');
}

test('only exact pairs on the same release line share a runner and every new target stays covered', () => {
  const dir = mkdtempSync(join(tmpdir(), 'minecraft-matrix-'));
  try {
    const line = '1.21.6';
    const path = join(dir, 'versions', line);
    mkdirSync(path, { recursive: true });
    const select = (...versions) => {
      writeFileSync(join(path, 'gradle.properties'), versions.map((v) => `test.${v}=api mod\n`).join(''));
      return spawnSync('bash', ['-ec', step('- id: list')], {
        cwd: dir,
        env: { PATH: process.env.PATH, GITHUB_OUTPUT: join(path, 'output') },
        encoding: 'utf8',
      });
    };
    const matrix = (...versions) => {
      const result = select(...versions);
      assert.equal(result.status, 0, result.stderr);
      const output = readFileSync(join(path, 'output'), 'utf8');
      rmSync(join(path, 'output'));
      return JSON.parse(output.replace(/^tests=/, ''));
    };
    const single = (minecraft) => ({ line, minecraft });
    assert.deepEqual(matrix('1.21.6', '1.21.7', '1.21.8', '1.21.9'), [
      { ...single(line), also: '1.21.8' },
      single('1.21.7'),
      single('1.21.9'),
    ]);
    for (const targets of [['1.21.6', '1.21.80'], ['1.21.8'], ['1.21.6']]) {
      assert.deepEqual(matrix(...targets), targets.map(single));
    }
    const addLine = (version, other) => {
      const folder = join(dir, 'versions', version);
      mkdirSync(folder);
      writeFileSync(join(folder, 'gradle.properties'), `test.${version}=x\ntest.${other}=x\n`);
    };
    addLine('1.21.2', '1.21.3');
    addLine('26.1', '26.1.2');
    const legacy = { line: '1.21.2', minecraft: '1.21.2', also: '1.21.3' };
    const recent = { line: '26.1', minecraft: '26.1', also: '26.1.2' };
    assert.deepEqual(matrix('1.21.6', '1.21.8'), [legacy, { ...single(line), also: '1.21.8' }, recent]);
    assert.deepEqual(matrix('1.21.6'), [legacy, single(line), recent]);
    assert.notEqual(select('1.21.3').status, 0);
    writeFileSync(join(dir, 'versions', '1.21.2', 'gradle.properties'), 'test.1.21.2=x\n');
    assert.deepEqual(matrix('1.21.3'), [{ line: '1.21.2', minecraft: '1.21.2' }, single('1.21.3'), recent]);
    assert.notEqual(select('1.21.6', '1.21.8', '1.21.8').status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('only known OpenGL versions with installed packages and a working display avoid apt', () => {
  const display = step('- name: Install virtual display and software Vulkan/GL');
  const mock = `dpkg-query() {
    shift 2
    for package in "$@"; do
      if [[ "$package" != "$FAULT" ]]; then echo 'install ok installed'; fi
    done
  }
  timeout() { [[ "$FAULT" != display ]]; }
  sudo() { echo "$@"; }`;
  function installs(MINECRAFT, FAULT = '') {
    const result = spawnSync('bash', ['-ec', `${mock}\n${display}`], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, MINECRAFT, FAULT },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.includes('apt-get install -y --no-install-recommends xvfb mesa-vulkan-drivers');
  }
  for (const version of ['1.21.1', '1.21.11', '26.1', '26.1.2']) assert.equal(installs(version), false);
  for (const version of ['1.21.12', '26.1.3', '26.2', '26.3', '']) assert.equal(installs(version), true);
  for (const fault of ['xvfb', 'xauth', 'libgl1', 'libglx-mesa0', 'libgl1-mesa-dri', 'display']) {
    assert.equal(installs('1.21.6', fault), true);
  }
});

test('version switches remember the working mirror and return to Central if the mirror fails', () => {
  const dir = mkdtempSync(join(tmpdir(), 'litescape-switch-'));
  try {
    const executable = (path, content) => writeFileSync(join(dir, path), content, { mode: 0o755 });
    mkdirSync(join(dir, '.github'));
    for (const line of ['1.21.1', '26.3']) mkdirSync(join(dir, 'versions', line), { recursive: true });
    executable('.github/retry-downloads.sh', readFileSync(new URL('./retry-downloads.sh', import.meta.url)));
    executable('sleep', '#!/bin/sh\nexit 0\n');
    executable('git', '#!/bin/sh\necho "$*" >> calls\n');
    executable(
      'gradlew',
      `#!/bin/bash
      route=central
      if [[ "$*" == *maven-mirror.init.gradle* ]]; then route=mirror; fi
      echo "$route $1" >> calls
      case "$route $1" in
        'central Set active project to 1.21.1'|'mirror Set active project to 26.3')
          echo 'Could not download artifact'; exit 1 ;;
      esac
      `,
    );
    const env = join(dir, 'env');
    writeFileSync(env, '');
    const result = spawnSync('bash', ['-ec', step('- name: Switch src/ to every Minecraft version and back')], {
      cwd: dir,
      env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_ENV: env },
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n'), [
      'central Set active project to 1.21.1',
      'mirror Set active project to 1.21.1',
      'mirror Reset active project',
      'diff --exit-code',
      'mirror Set active project to 26.3',
      'central Set active project to 26.3',
      'central Reset active project',
      'diff --exit-code',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const label = step(
  '- name: Label the author',
  readFileSync(new URL('./workflows/pr-size.yml', import.meta.url), 'utf8'),
);
const receipt = step('- id: receipt');
const required = step('- name: Require the verified Mac result');
const head = 'a'.repeat(40);
const merge = 'b'.repeat(40);
const status = {
  context: 'litescape/mac/12/345/2',
  creator: { id: 207302983 },
  description: `${merge}/456`,
  state: 'success',
};
const owner = { id: 207302983, type: 'User' };
const local = { name: 'vouch:local' };
const trusted = { name: 'vouch:trusted' };
const untrusted = { name: 'vouch:untrusted' };
const request = { event: 'labeled', id: 456, actor: owner, label: local };
const pr = {
  user: owner,
  state: 'open',
  merge_commit_sha: merge,
  head: { sha: head },
  base: { ref: 'main' },
  labels: [trusted, local],
};

function changes(pull, attempt = '1', hadRequest = 'true') {
  const mock = `gh() {
    case "$2" in
      "repos/GA16-24/Litescape/pulls/12") echo "$PULL" ;;
      "-X") echo "$@" ;;
      *) exit 1 ;;
    esac
  }`;
  const result = spawnSync('bash', ['-c', `${mock}\n${label}`], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HEAD_SHA: head,
      REPO: 'GA16-24/Litescape',
      PR: '12',
      GITHUB_RUN_ATTEMPT: attempt,
      HAD_REQUEST: hadRequest,
      PULL: JSON.stringify(pull),
    },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim().split('\n').filter(Boolean);
}

test('only the verified PR author sets visible trust, including fork and workflow changes', () => {
  const endpoint = 'repos/GA16-24/Litescape/issues/12/labels';
  const remove = (name) => `api -X DELETE ${endpoint}/vouch:${name} --silent`;
  const add = (name) => `api -X POST ${endpoint} -f labels[]=vouch:${name} --silent`;
  const fork = { ...pr, head: { sha: head, repo: { fork: true } }, labels: [untrusted] };
  assert.deepEqual(changes(fork), [remove('untrusted'), add('trusted')]);
  assert.deepEqual(changes({ ...pr, labels: [] }), [add('trusted')]);
  assert.deepEqual(changes({ ...pr, labels: [trusted, untrusted] }), [remove('untrusted')]);
  assert.deepEqual(changes({ ...pr, labels: [trusted] }), []);
  for (const user of [{ login: 'GA16-24', type: 'User', id: 1 }, { ...owner, type: 'Bot' }, null]) {
    assert.deepEqual(changes({ ...pr, user, labels: [trusted] }), [remove('trusted'), add('untrusted')]);
    assert.deepEqual(changes({ ...pr, user, labels: [untrusted] }), []);
  }
  assert.deepEqual(changes(pr), [remove('local')]);
  assert.deepEqual(changes(pr, '2'), []);
  assert.deepEqual(changes(pr, '1', 'false'), []);
  assert.deepEqual(changes({ ...pr, head: { sha: merge } }), []);
  assert.deepEqual(changes({ ...pr, state: 'closed' }), []);
});

function route(statuses, pull = pr, events = [request]) {
  const mock = `gh() {
    case "$2" in
      --paginate)
        [[ "$3" == "repos/GA16-24/Litescape/issues/12/events?per_page=100" ]] || exit 1
        [[ -f "$GITHUB_OUTPUT.read" ]] || exit 1
        echo "$EVENTS" ;;
      "repos/GA16-24/Litescape/commits/$HEAD_SHA/statuses?per_page=100") echo "$STATUSES" ;;
      "repos/GA16-24/Litescape/pulls/12") touch "$GITHUB_OUTPUT.read"; echo "$PULL" ;;
      *) exit 1 ;;
    esac
  }`;
  const dir = mkdtempSync(join(tmpdir(), 'litescape-ci-'));
  try {
    const output = join(dir, 'output');
    writeFileSync(output, '');
    const result = spawnSync('bash', ['-c', `${mock}\n${receipt}`], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HEAD_SHA: head,
        GITHUB_SHA: merge,
        PR: '12',
        GITHUB_RUN_ID: '345',
        GITHUB_RUN_ATTEMPT: '2',
        GITHUB_REPOSITORY: 'GA16-24/Litescape',
        GITHUB_OUTPUT: output,
        STATUSES: JSON.stringify(statuses),
        EVENTS: JSON.stringify(events),
        PULL: JSON.stringify(pull),
      },
    });
    assert.equal(result.stderr, '');
    if (result.status !== 0) return 'failed';
    return readFileSync(output, 'utf8').trim() === 'mac_attempt=2' ? 'mac' : 'hosted';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('only the owner result for this head, merge, PR, run and attempt selects the Mac', () => {
  assert.equal(route([status]), 'mac');
  assert.equal(route([]), 'hosted');
  for (const context of ['litescape/mac/13/345/2', 'litescape/mac/12/346/2', 'litescape/mac/12/345/1']) {
    assert.equal(route([{ ...status, context }]), 'hosted');
  }
  for (const change of [{ creator: { id: 1 } }, { description: head }, { state: 'failure' }, { state: 'pending' }]) {
    assert.equal(route([{ ...status, ...change }, status]), 'failed');
  }
  for (const change of [
    { state: 'closed' },
    { head: { sha: merge } },
    { merge_commit_sha: head },
    { labels: [] },
    { labels: [trusted] },
  ]) {
    assert.equal(route([status], { ...pr, ...change }), 'failed');
  }
});

test('author labels cannot authorize a run or revive a revoked local request', () => {
  assert.equal(route([], { ...pr, labels: [trusted] }), 'hosted');
  assert.equal(route([status], { ...pr, labels: [untrusted, local] }), 'mac');
  assert.equal(route([{ ...status, description: merge }]), 'failed');
  assert.equal(route([status], pr, []), 'failed');
  assert.equal(route([status], pr, [{ ...request, actor: { id: 1 } }]), 'failed');
  for (const event of ['closed', 'reopened', 'head_ref_force_pushed', 'unlabeled', 'labeled']) {
    const label = ['labeled', 'unlabeled'].includes(event) ? local : undefined;
    assert.equal(route([status], pr, [request, { event, label, id: 457, actor: owner }]), 'failed');
  }
  assert.equal(route([status], pr, [request, { ...request, label: trusted, id: 458 }]), 'mac');
});

test('the required checks reject missing, failed or cancelled work on either route', () => {
  function passes(macAttempt, scope, patch = {}, attempt = '2') {
    const jobs = { changes: { result: 'success', outputs: { scope, mac_attempt: macAttempt } } };
    jobs.typescript = { result: 'success' };
    for (const name of ['minecraft', 'stonecutter', 'web', 'secrets', 'workflows']) {
      const skip = macAttempt !== '' || (scope !== 'full' && ['minecraft', 'stonecutter'].includes(name));
      jobs[name] = { result: skip ? 'skipped' : 'success' };
    }
    jobs.web.outputs = { browser_route: scope === 'docs' ? 'none' : 'hosted', browser_attempt: attempt };
    return (
      spawnSync('bash', ['-ec', required], {
        env: { PATH: process.env.PATH, GITHUB_RUN_ATTEMPT: attempt, RESULTS: JSON.stringify({ ...jobs, ...patch }) },
      }).status === 0
    );
  }
  assert.ok(passes('2', ''));
  assert.ok(!passes('1', ''), 'partial rerun inherited an earlier verified attempt');
  assert.ok(!passes('2', '', { minecraft: undefined }), 'missing job');
  assert.ok(passes('', 'full'));
  for (const scope of ['app', 'full']) {
    assert.ok(!passes('', scope, { web: { result: 'success' } }), 'missing browser evidence');
    assert.ok(!passes('', scope, { web: { result: 'success', outputs: { browser_route: 'none' } } }));
  }
  const missing = { web: { result: 'success', outputs: { browser_route: 'hosted' } } };
  assert.ok(!passes('', 'full', missing), 'lost browser attempt');
  const browser = { web: { result: 'success', outputs: { browser_route: 'mac', browser_attempt: '1' } } };
  assert.ok(passes('', 'full', browser, '1'));
  assert.ok(passes('', 'app', browser, '1'));
  for (const result of ['failure', 'cancelled', 'skipped', undefined]) {
    const patch = { typescript: result && { result } };
    assert.ok(!passes('', 'app', patch));
    assert.ok(!passes('', 'full', { ...browser, ...patch }, '1'));
    assert.ok(!passes('2', '', patch));
  }
  assert.ok(!passes('', 'docs', browser, '1'));
  assert.ok(!passes('', 'full', browser), 'a partial rerun cannot inherit a browser receipt');
  for (const scope of ['docs', 'app']) {
    assert.ok(passes('', scope));
    for (const name of ['minecraft', 'stonecutter']) {
      for (const result of ['success', 'failure', 'cancelled']) {
        assert.ok(!passes('', scope, { [name]: { result } }));
      }
    }
    assert.ok(!passes('', scope, { web: { result: 'skipped' } }));
  }
  for (const scope of ['', undefined, 'unknown']) assert.ok(!passes('', scope));
  for (const name of ['changes', 'minecraft', 'stonecutter', 'web', 'secrets', 'workflows']) {
    for (const result of ['failure', 'cancelled', 'skipped']) {
      assert.ok(!passes('', 'full', { [name]: { result } }), name);
    }
  }
  assert.ok(!passes('2', '', { changes: { result: 'failure', outputs: { mac_attempt: '2' } } }));
  assert.ok(!passes('2', '', { web: { result: 'failure' } }));
});

test('failed-jobs reruns recheck inherited first-attempt hosted results for late failures', () => {
  const gate = ci.split('- name: Revalidate the Mac browser result')[1].split('env: *browser-env')[0];
  assert.match(gate, /needs.web.outputs.browser_attempt == '1'/);
  assert.doesNotMatch(gate, /github.run_attempt|browser_route/);
  assert.match(ci, /browser_attempt: .+github\.run_attempt/);
});

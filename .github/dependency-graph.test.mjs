import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const retry = fileURLToPath(new URL('./retry-downloads.sh', import.meta.url));
const generate = fileURLToPath(new URL('./dependency-graph.sh', import.meta.url));
const workflow = readFileSync(new URL('./workflows/dependencies.yml', import.meta.url), 'utf8');
const publish = workflow.split('Submit the snapshot for this run and commit')[1].split('run: |\n')[1].split('\n\n')[0];
const name = 'dependencies-snapshot';
const snapshot = {
  sha: 'head',
  ref: 'refs/pull/12/merge',
  job: { id: '123', correlator: name },
  detector: { name: 'GitHub Dependency Graph Gradle Plugin' },
  manifests: {
    [name]: {
      resolved: {
        'maven.modrinth:litematica:one': { package_url: 'pkg:maven/a', dependencies: ['shared'] },
        'maven.modrinth:litematica:two': { package_url: 'pkg:maven/b', dependencies: [] },
        shared: { package_url: 'pkg:maven/c?repository_url=https%3A%2F%2Fmaven.fabricmc.net', dependencies: [] },
      },
    },
  },
};

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gradle-graph-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = {
    PATH: `${dir}:${process.env.PATH}`,
    GITHUB_OUTPUT: join(dir, 'output'),
    GITHUB_REPOSITORY: 'owner/repo',
    EXPECTED_SHA: snapshot.sha,
    GITHUB_REF: snapshot.ref,
    GITHUB_RUN_ID: snapshot.job.id,
    RUNNER_TEMP: dir,
  };
  const write = (path, data) => writeFileSync(join(dir, path), data, { mode: 0o755 });
  const read = (path) => readFileSync(join(dir, path), 'utf8');
  for (const version of ['one', 'two']) {
    mkdirSync(join(dir, 'versions', version), { recursive: true });
    write(`versions/${version}/gradle.properties`, `litematica_version=${version}\n`);
  }
  write('sleep', '#!/bin/sh\nexit 0\n');
  write('good', JSON.stringify(snapshot));
  const run = (script) => {
    write(
      'gradlew',
      `#!/bin/bash
      echo "$DEPENDENCY_GRAPH_REPORT_DIR $*" >> calls
      report="$DEPENDENCY_GRAPH_REPORT_DIR/${name}.json"
      ${script}`,
    );
    return spawnSync(retry, [generate], { cwd: dir, env, encoding: 'utf8' });
  };
  return { dir, env, run, read, write };
}

test('a failed download leaves no report and the mirror produces the same graph as Central', (t) => {
  const { run, read, write } = fixture(t);
  const mirror = structuredClone(snapshot);
  const url = 'https://maven-central.storage-download.googleapis.com/maven2';
  mirror.manifests[name].resolved['maven.modrinth:litematica:one'].package_url +=
    `?repository_url=${encodeURIComponent(url)}`;
  write('mirror', JSON.stringify(mirror));
  const result = run(`
    if [ "$(wc -l < calls)" -eq 1 ]; then
      echo stale > "$report"
      echo 'Could not find lwjgl-shaderc-3.4.1.jar'
      exit 1
    fi
    cp mirror "$report"`);
  assert.equal(result.status, 0, result.stderr);
  const calls = read('calls').trim().split('\n');
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.match(call, /:ForceDependencyResolutionPlugin_resolveAllDependencies/);
    assert.match(call, /-Dorg.gradle.internal.repository.max.tentatives=3/);
  }
  assert.match(calls[1], /--init-script .github\/maven-mirror.init.gradle/);
  const [first, second] = calls.map((line) => line.split(' ')[0]);
  assert.notEqual(first, second);
  assert.equal(existsSync(first), false);
  assert.equal(read('output'), `snapshot=${second}/${name}.json\n`);
  assert.deepEqual(JSON.parse(readFileSync(`${second}/${name}.json`, 'utf8')), snapshot);
  rmSync(second, { recursive: true });
});

test('absent, duplicate, partial and failed output cannot be uploaded', (t) => {
  const { dir, run, write } = fixture(t);
  for (const missing of ['shared', 'maven.modrinth:litematica:two']) {
    const partial = structuredClone(snapshot);
    delete partial.manifests[name].resolved[missing];
    write('partial', JSON.stringify(partial));
    assert.notEqual(run('cp partial "$report"').status, 0);
  }
  for (const script of [
    'exit 0',
    'cp good "$report"; cp good "$report.extra.json"',
    'cat good good > "$report"',
    'echo broken > "$report"',
    'cp good "$report"; exit 1',
    'cp good "$report"; echo "Could not GET artifact"; exit 1',
  ]) {
    assert.notEqual(run(script).status, 0);
  }
  assert.equal(existsSync(join(dir, 'output')), false);
});

test('the publisher makes one request for the expected run, ref and head only', (t) => {
  const { dir, env, write, read } = fixture(t);
  mkdirSync(join(dir, 'graph'));
  write('gh', '#!/bin/sh\necho "$@" >> requests\nexit "$API_STATUS"\n');
  const submit = (data, status = '0') => {
    write(`graph/${name}.json`, JSON.stringify(data));
    return spawnSync('bash', ['-ec', publish], { cwd: dir, env: { ...env, API_STATUS: status } }).status;
  };
  for (const change of [
    { sha: 'merge' },
    { ref: 'refs/heads/main' },
    { job: { ...snapshot.job, id: '122' } },
    { job: { ...snapshot.job, correlator: 'dependencies-snapshot-1' } },
    { detector: { name: 'other' } },
    { manifests: { [name]: { resolved: {} } } },
  ]) {
    assert.notEqual(submit({ ...snapshot, ...change }), 0);
  }
  assert.equal(submit(snapshot), 0);
  const request = `api --method POST repos/owner/repo/dependency-graph/snapshots --input ${dir}/graph/${name}.json\n`;
  assert.equal(read('requests'), request);
  assert.equal(submit(snapshot, '1'), 1);
  write('graph/stale.json', '{}');
  assert.notEqual(submit(snapshot), 0);
  assert.equal(read('requests'), request.repeat(2));
});

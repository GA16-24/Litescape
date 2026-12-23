import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { merge, route } from './merge-dependency.mjs';

const sha = 'a'.repeat(40);
const base = 'b'.repeat(40);
const body = `Bumps the Gradle wrapper.
[![Dependabot compatibility score](https://dependabot-badges.githubapp.com/badges/compatibility_score?dependency-name=gradle-wrapper&package-manager=gradle&previous-version=9.9.3&new-version=9.9.4)](https://docs.github.com/en/github/managing-security-vulnerabilities/about-dependabot-security-updates#about-compatibility-scores)`;
const digest = createHash('sha256').update(body).digest('hex');
const args = ['--reviewed', '42', sha, digest, '77'];
const distribution = 'distributionUrl=https\\://services.gradle.org/distributions/gradle-9.9.3-bin.zip';

function file(filename, line, replacement) {
  return { filename, status: 'modified', additions: 1, deletions: 1, patch: `@@ -1 +1 @@\n-${line}\n+${replacement}` };
}
const wrapper = file('gradle/wrapper/gradle-wrapper.properties', distribution, distribution.replace('9.9.3', '9.9.4'));
const action = file(
  '.github/workflows/ci.yml',
  '      - uses: actions/checkout@v7.0.1',
  '      - uses: actions/checkout@v7.0.2',
);

test('a single patch can use the reviewed route, including a matching action lock', () => {
  assert.equal(route([wrapper]), '--reviewed');
  const lock = file(
    '.github/workflows/actions.lock',
    "        - 'actions/checkout@v7.0.1'",
    "        - 'actions/checkout@v7.0.2'",
  );
  const pin = file(
    lock.filename,
    `        commit: 'sha1-${'a'.repeat(40)}'`,
    `        commit: 'sha1-${'b'.repeat(40)}'`,
  );
  lock.patch += `\n@@ -58,3 +58,3 @@
-    'actions/checkout@v7.0.1':
-        ref: 'v7.0.1'
-        commit: 'sha1-${'a'.repeat(40)}'
+    'actions/checkout@v7.0.2':
+        ref: 'v7.0.2'
+        commit: 'sha1-${'b'.repeat(40)}'`;
  lock.additions = lock.deletions = 4;
  assert.equal(route([action, lock]), '--reviewed');
  for (const files of [
    [wrapper, action, lock],
    [action],
    [action, pin],
    [action, { ...lock, patch: lock.patch.replace("ref: 'v7.0.2'", "ref: 'v8.0.0'") }],
    [action, { ...lock, patch: lock.patch.replace('+        commit:', ' unrelated\n+        commit:') }],
    [lock],
    [action, { ...lock, patch: lock.patch.replaceAll('checkout', 'setup-node') }],
    [
      { ...action, patch: action.patch.replace('7.0.2', '7.1.0') },
      { ...lock, patch: lock.patch.replace('7.0.2', '7.1.0') },
    ],
    [{ ...wrapper, patch: wrapper.patch.replace('9.9.4', '10.0.0') }],
    [{ ...action, status: 'renamed' }],
    [{ ...action, additions: 2 }],
    [{ ...action, patch: action.patch.replace('7.0.2', '7.0.2 # extra') }],
    [{ ...wrapper, filename: 'build.gradle' }],
  ])
    assert.throws(() => route(files));
});

test('only explicitly listed stand-alone tools qualify and the real allowlist is empty', () => {
  const allowed = new Map([
    ['fmt', 'format'],
    ['lint', 'lint'],
    ['unit', 'test'],
  ]);
  const bump = (name, to) => [file('web-dev/package.json', `    "${name}": "1.0.0"`, `    "${name}": "${to}"`)];
  for (const name of allowed.keys()) {
    assert.equal(route(bump(name, '1.0.1'), allowed), '--routine');
    assert.throws(() => route(bump(name, '2.0.0'), allowed));
    assert.throws(() => route(bump(name, '1.0.1')));
  }
  for (const name of ['fmt', 'lint']) assert.equal(route(bump(name, '1.1.0'), allowed), '--routine');
  assert.throws(() => route(bump('unit', '1.1.0'), allowed));
  for (const name of ['electron', 'electron-builder', 'playwright-core', 'three', 'unknown'])
    assert.throws(() => route(bump(name, '1.0.1'), allowed));
});

function check(name, path, event, displayTitle) {
  return {
    name,
    isRequired: true,
    conclusion: 'SUCCESS',
    checkSuite: {
      app: { databaseId: 15368 },
      workflowRun: { file: { path: `.github/workflows/${path}.yml` }, event, displayTitle },
    },
  };
}

function fixture() {
  const pr = {
    number: 42,
    state: 'open',
    draft: false,
    auto_merge: null,
    base: { sha: base, ref: 'main' },
    head: { sha, ref: 'dependabot/gradle/wrapper', repo: { id: 1470984325 } },
    user: { id: 49699333, type: 'Bot' },
    commits: 1,
    changed_files: 1,
    additions: 1,
    deletions: 1,
    labels: [{ name: 'size:XS' }],
    body,
  };
  const head = {
    sha,
    author: pr.user,
    committer: { id: 19864447 },
    commit: { verification: { verified: true } },
    parents: [{ sha: base }],
  };
  const nodes = [
    check('PR evidence', 'pr-size', 'pull_request_target', `PR 42 head ${sha}`),
    check('Web lint, format and tests', 'ci', 'pull_request', 'PR 42 merge current'),
    check('Secret scan (full history)', 'ci', 'pull_request', 'PR 42 merge current'),
    check('Build, lint (-Werror) and client game test', 'ci', 'pull_request', 'PR 42 merge current'),
    check('Workflow lint, lockfile and security audit', 'ci', 'pull_request', 'PR 42 merge current'),
    check('Dependency review', 'dependencies', 'pull_request', 'Dependencies'),
    check('Analyze (java-kotlin)', 'codeql', 'pull_request', 'CodeQL'),
    check('Analyze (javascript-typescript)', 'codeql', 'pull_request', 'CodeQL'),
    check('Analyze (actions)', 'codeql', 'pull_request', 'CodeQL'),
  ];
  const rollup = { state: 'SUCCESS', contexts: { totalCount: 9, nodes } };
  const p = {
    headRefOid: sha,
    baseRefOid: base,
    mergeStateStatus: 'CLEAN',
    reviewDecision: null,
    autoMergeRequest: null,
    potentialMergeCommit: { oid: 'current' },
    comments: {
      nodes: [
        {
          author: { databaseId: 207302983 },
          lastEditedAt: null,
          isMinimized: false,
          body: `Approved dependency #77 at ${sha}, description ${digest}`,
        },
      ],
    },
    reviewThreads: { totalCount: 0, nodes: [] },
    commits: { nodes: [{ commit: { oid: sha, statusCheckRollup: rollup } }] },
  };
  const repository = {
    viewerPermission: 'ADMIN',
    defaultBranchRef: { name: 'main', target: { oid: base } },
    pullRequest: p,
  };
  const data = {
    'pulls/42': pr,
    'pulls/42/commits': [head],
    'pulls/42/files?per_page=100': [wrapper],
    'issues/77': { state: 'open', number: 77 },
    'actions/variables?per_page=100': { total_count: 0, variables: [] },
    graphql: { data: { repository } },
  };
  const writes = [];
  function api(path, ...params) {
    if (path === 'pulls/42/merge') {
      writes.push(params);
      return { merged: true, sha: 'merged' };
    }
    return structuredClone(data[path]);
  }
  return { data, pr, head, p, repository, rollup, nodes, api, writes };
}

test('squash immediately with the reviewed head and agreed issue', () => {
  const { api, writes } = fixture();
  assert.equal(merge(args, api), 'merged');
  assert.deepEqual(writes, [
    ['-X', 'PUT', '-f', 'merge_method=squash', '-f', `sha=${sha}`, '-f', 'commit_message=Fixes #77'],
  ]);
});

test('no writes on stale, frozen, untrusted or review-first updates', () => {
  for (const reject of [
    (f) => (f.data['actions/variables?per_page=100'] = { total_count: 1, variables: [{ name: 'DEPENDENCY_FREEZE' }] }),
    (f) => (f.p.autoMergeRequest = {}),
    (f) => (f.p.mergeStateStatus = 'BEHIND'),
    (f) => (f.repository.viewerPermission = 'WRITE'),
    (f) => (f.p.reviewDecision = 'CHANGES_REQUESTED'),
    (f) => (f.p.reviewThreads.totalCount = 1),
    (f) => (f.p.comments.nodes[0].author.databaseId = 1),
    (f) => (f.p.comments.nodes[0].lastEditedAt = '2026-12-22T00:00:00Z'),
    (f) => (f.p.comments.nodes[0].isMinimized = true),
    (f) => (f.p.comments.nodes[0].body = 'Reviewed old revision'),
    (f) => (f.p.comments.nodes[0].body += '\nVerdict BLOCK'),
    (f) => f.p.comments.nodes.push({ author: { databaseId: 207302983 }, body: 'Withdrawn' }),
    (f) => (f.pr.head.repo.id = 1),
    (f) => (f.pr.head.ref = 'fake'),
    (f) => (f.pr.user.type = 'User'),
    (f) => (f.head.author = { id: 1 }),
    (f) => (f.head.commit.verification.verified = false),
    (f) => (f.head.parents[0].sha = 'old'),
    (f) => (f.pr.commits = 2),
    (f) => (f.p.headRefOid = 'new'),
    (f) => (f.repository.defaultBranchRef.target.oid = 'new'),
    (f) => (f.pr.labels = []),
    (f) => (f.pr.labels[0].name = 'size:L'),
    (f) => (f.pr.additions = 100),
    (f) => f.pr.labels.push({ name: 'security' }),
    (f) => (f.data['issues/77'].state = 'closed'),
    (f) => (f.pr.body = 'edited'),
    (f) => (f.pr.changed_files = 2),
    (f) => (f.rollup.state = 'PENDING'),
    (f) => (f.nodes[0].checkSuite.app.databaseId = 1),
    (f) => (f.nodes[5].checkSuite.app.databaseId = 1),
    (f) => (f.nodes[6].checkSuite.workflowRun.file.path = '.github/workflows/ci.yml'),
    (f) => (f.nodes[7].checkSuite.workflowRun.event = 'push'),
    (f) => (f.nodes[8].name = f.nodes[7].name),
    (f) => (f.nodes[2].checkSuite.workflowRun.displayTitle = 'PR 42 merge stale'),
    (f) => (f.nodes[3].checkSuite.workflowRun.displayTitle = 'PR 42 merge stale'),
    (f) => (f.nodes[4].checkSuite.workflowRun.displayTitle = 'PR 42 merge stale'),
    (f) => (f.nodes[1].conclusion = 'SKIPPED'),
    (f) => (f.nodes[0].checkSuite.workflowRun.displayTitle = 'old'),
    (f) => (f.p.potentialMergeCommit.oid = 'new'),
  ]) {
    const f = fixture();
    reject(f);
    assert.throws(() => merge(args, f.api), String(reject));
    assert.deepEqual(f.writes, []);
  }
});

test('hold if the last read finds a new base, changed evidence or a newly armed request', () => {
  for (const change of [{ base: { sha: 'moved', ref: 'main' } }, { body: 'edited' }, { auto_merge: {} }]) {
    const f = fixture();
    let reads = 0;
    assert.throws(() =>
      merge(args, (path, ...params) => {
        const response = f.api(path, ...params);
        return path === 'pulls/42' && ++reads === 2 ? { ...response, ...change } : response;
      }),
    );
    assert.deepEqual(f.writes, []);
  }
});

test('reject typos, extra arguments and unsupported dry runs before contacting GitHub', () => {
  let calls = 0;
  for (const input of [[...args, '--dry-run'], ['--unknown', ...args.slice(1)], args.slice(0, 4)]) {
    assert.throws(() => merge(input, () => calls++), /Expected MODE/);
  }
  assert.equal(calls, 0);
});

test('a compatibility badge cannot hide an advisory or another closing reference', () => {
  for (const extra of ['Security update', 'GHSA-1234', 'Fixes #88', 'Resolves GA16-24/Litescape#88']) {
    const f = fixture();
    f.pr.body += `\n${extra}`;
    const updated = createHash('sha256').update(f.pr.body).digest('hex');
    f.p.comments.nodes[0].body = f.p.comments.nodes[0].body.replace(digest, updated);
    assert.throws(
      () =>
        merge(
          args.map((value) => (value === digest ? updated : value)),
          f.api,
        ),
      /Security review|Check PR template/,
    );
    assert.deepEqual(f.writes, []);
  }
});

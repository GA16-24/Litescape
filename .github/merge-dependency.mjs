import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { evidence } from './pr-evidence.mjs';

// No standalone low-risk tools today. Add exact web-dev package names with lockfile tests.
const tools = new Map();
const wrapper = 'gradle/wrapper/gradle-wrapper.properties';
const lock = '.github/workflows/actions.lock';

function changes(file, sign) {
  const lines = file.patch.split('\n').filter((line) => line.startsWith(sign));
  assert.equal(lines.length, sign === '+' ? file.additions : file.deletions, 'Incomplete patch');
  return lines.map((line) => line.slice(1));
}

function parse(path, line) {
  if (path === wrapper)
    return /^distributionUrl=https\\:\/\/services\.gradle\.org\/distributions\/(gradle)-(\d+\.\d+\.\d+)-bin\.zip$/.exec(
      line,
    );
  if (path === 'web-dev/package.json') return /^ +"([^"]+)": "(\d+\.\d+\.\d+)",?$/.exec(line);
  if (/^\.github\/workflows\/[\w-]+\.ya?ml$/.test(path))
    return /^ +(?:- )?uses: ([\w.-]+\/[\w.-]+)(?:\/[\w./-]+)?@v(\d+\.\d+\.\d+)$/.exec(line);
}

function checkLock(file, sign, name, version, workflows) {
  const lines = changes(file, sign);
  const key = `'${name}@v${version}'`;
  const record = [`    ${key}:`, `        ref: 'v${version}'`, lines.at(-1)];
  assert.match(record[2], /^ {8}commit: 'sha1-[a-f0-9]{40}'$/);
  assert(file.patch.includes(record.map((line) => sign + line).join('\n')), 'Detached action pin');
  assert.deepEqual(lines, [...Array(workflows).fill(`        - ${key}`), ...record], 'Unexpected action lock');
  return record[2];
}

export function route(files, allowed = tools) {
  const updates = new Set();
  const manifests = files.filter((f) => f.filename !== lock);
  for (const file of files) {
    assert(file.status === 'modified' && file.additions > 0 && file.additions === file.deletions, 'Unexpected diff');
    if (file.filename === lock) continue;
    const before = changes(file, '-');
    const after = changes(file, '+');
    for (const [i, line] of before.entries()) {
      const old = parse(file.filename, line);
      const next = parse(file.filename, after[i]);
      assert(
        old && next && line.replace(old[2], next[2]) === after[i] && old[1] === next[1],
        'Review unexpected edits',
      );
      updates.add(`${old[1]} ${old[2]} ${next[2]}`);
    }
  }
  assert(updates.size === 1, 'Review mixed or unknown updates');
  const [change] = updates;
  const [name, from, to] = change.split(' ');
  const [major, minor, patch] = from.split('.').map(Number);
  const [x, y, z] = to.split('.').map(Number);
  const tool = files.length === 1 && files[0].filename === 'web-dev/package.json';
  const kind = tool && allowed.get(name);
  if (tool) assert(['lint', 'format', 'test'].includes(kind), 'Tool outside allowlist');
  else if (name === 'gradle' && files.length === 1) assert.equal(files[0].filename, wrapper);
  else {
    const pins = files.filter((f) => f.filename === lock);
    assert(
      pins.length === 1 && manifests.every((f) => f.filename.startsWith('.github/workflows/')),
      'Check action lock',
    );
    assert.notEqual(
      checkLock(pins[0], '-', name, from, manifests.length),
      checkLock(pins[0], '+', name, to, manifests.length),
    );
  }
  assert(
    major === x && ((minor === y && z > patch) || (y > minor && ['lint', 'format'].includes(kind))),
    'Review version',
  );
  return tool ? '--routine' : '--reviewed';
}

const query = `query($n:Int!) {
  repository(owner:"GA16-24",name:"Litescape") {
    viewerPermission defaultBranchRef { name target { oid } }
    pullRequest(number:$n) {
      headRefOid baseRefOid mergeStateStatus reviewDecision autoMergeRequest { enabledAt }
      potentialMergeCommit { oid }
      comments(last:30) { nodes { author { ... on User { databaseId } } body lastEditedAt isMinimized } }
      reviewThreads(first:100) { totalCount nodes { isResolved } }
      commits(last:1) { nodes { commit { oid statusCheckRollup { state contexts(first:100) {
        totalCount nodes { ... on CheckRun { name conclusion isRequired(pullRequestNumber:$n)
          checkSuite { app { databaseId } workflowRun { displayTitle event file { path } } }
        } }
      } } } } }
    }
  }
}`;

function ready(repo, pr, approval) {
  const p = repo.pullRequest;
  const main = repo.defaultBranchRef;
  assert(['ADMIN', 'MAINTAIN'].includes(repo.viewerPermission), 'Maintainer only');
  assert(main.name === 'main' && main.target.oid === pr.base.sha && p.baseRefOid === pr.base.sha, 'Stale base');
  assert(
    p.headRefOid === pr.head.sha && p.mergeStateStatus === 'CLEAN' && p.autoMergeRequest === null,
    'PR changed or blocked',
  );
  assert([null, 'APPROVED'].includes(p.reviewDecision), 'Review pending');
  if (approval) {
    const latest = p.comments.nodes.findLast((c) => c.author?.databaseId === 207302983);
    assert(
      latest?.body === approval && latest.lastEditedAt === null && latest.isMinimized === false,
      'Missing current owner approval of independent review',
    );
  }
  const threads = p.reviewThreads;
  assert(
    threads.totalCount === threads.nodes.length && threads.nodes.every((t) => t.isResolved),
    'Review threads open',
  );
  const { oid, statusCheckRollup: rollup } = p.commits.nodes[0].commit;
  assert(oid === pr.head.sha && rollup.state === 'SUCCESS', 'Checks incomplete');
  const { nodes, totalCount } = rollup.contexts;
  assert(nodes.length === totalCount, 'Incomplete checks');
  assert.equal(nodes.filter((c) => c.isRequired).length, 9, 'Required checks changed');
  function run(name, path, event = 'pull_request') {
    const matches = nodes.filter((c) => c.name === name);
    assert.equal(matches.length, 1, `Missing or ambiguous check: ${name}`);
    const [check] = matches;
    assert(
      check.isRequired && check.conclusion === 'SUCCESS' && check.checkSuite.app.databaseId === 15368,
      `Check ${name}`,
    );
    const workflow = check.checkSuite.workflowRun;
    assert(workflow.file.path === `.github/workflows/${path}.yml` && workflow.event === event, 'Unexpected workflow');
    return workflow.displayTitle;
  }
  const title = run('PR evidence', 'pr-size', 'pull_request_target');
  assert.equal(title.replace(/^Evidence for /, ''), `PR ${pr.number} head ${oid}`, 'Stale evidence');
  run('Dependency review', 'dependencies');
  for (const language of ['java-kotlin', 'javascript-typescript', 'actions']) run(`Analyze (${language})`, 'codeql');
  for (const name of [
    'Build, lint (-Werror) and client game test',
    'Web lint, format and tests',
    'Secret scan (full history)',
    'Workflow lint, lockfile and security audit',
  ])
    assert.equal(run(name, 'ci'), `PR ${pr.number} merge ${p.potentialMergeCommit.oid}`, 'Stale CI');
}

export function merge(args, api) {
  const [mode, number, sha, digest, issue] = args;
  assert(
    args.length === 5 &&
      ['--routine', '--reviewed'].includes(mode) &&
      /^[1-9]\d*$/.test(number) &&
      /^[1-9]\d*$/.test(issue) &&
      /^[a-f0-9]{40}$/.test(sha) &&
      /^[a-f0-9]{64}$/.test(digest),
    'Expected MODE PR HEAD BODY_SHA256 ISSUE',
  );
  const path = `pulls/${number}`;
  const pr = api(path);
  assert(pr.number === Number(number) && pr.state === 'open' && pr.draft === false && pr.base.ref === 'main');
  assert(
    pr.user.id === 49699333 &&
      pr.user.type === 'Bot' &&
      pr.head.repo?.id === 1470984325 &&
      pr.head.ref.startsWith('dependabot/'),
    'Dependabot only',
  );
  const commits = api(`${path}/commits`);
  const [head] = commits;
  assert(pr.commits === 1 && commits.length === 1 && head.sha === sha && pr.head.sha === sha, 'Unexpected head');
  assert(
    head.author?.id === pr.user.id && head.committer?.id === 19864447 && head.commit.verification.verified === true,
    'Unverified commit',
  );
  assert(head.parents.length === 1 && head.parents[0].sha === pr.base.sha, 'Update against main first');
  const sizes = pr.labels.filter((l) => l.name.startsWith('size:'));
  assert(
    sizes.length === 1 && /^size:(XS|S|M)$/.test(sizes[0].name) && pr.additions + pr.deletions < 100,
    'Check size and council',
  );
  const compatibility =
    'https://docs.github.com/en/github/managing-security-vulnerabilities/about-dependabot-security-updates#about-compatibility-scores';
  assert(
    !/security|vulnerab|CVE-|GHSA-/i.test(
      [pr.title, pr.body.replaceAll(compatibility, ''), head.commit.message, ...pr.labels.map((l) => l.name)].join(' '),
    ),
    'Security review',
  );
  const files = api(`${path}/files?per_page=100`);
  assert.equal(files.length, pr.changed_files);
  assert.equal(route(files), mode, 'Check update and review type');
  assert(pr.body?.trim(), 'Missing description');
  assert.equal(createHash('sha256').update(pr.body).digest('hex'), digest, 'Description changed');
  const linked = api(`issues/${issue}`);
  assert(linked.number === Number(issue) && !linked.pull_request && linked.state === 'open', 'Need an open issue');
  const closing =
    /\b(?:fix(?:es|ed)?|close[sd]?|resolve[sd]?):?\s+(?:(?:[\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/)\d+/i;
  assert(!closing.test(pr.title), 'Closing reference in title');
  if (
    mode === '--routine' ||
    closing.test(pr.body) ||
    /^ {0,3}(?:## Verification|Motion, timing or camera:|Recording:)/im.test(pr.body)
  ) {
    const report = evidence(
      pr.body,
      files.map((f) => f.filename),
    );
    assert(report.issue === issue && !report.warnings.length, 'Check PR template');
  }
  const approval = mode === '--reviewed' && `Approved dependency #${issue} at ${sha}, description ${digest}`;
  ready(api('graphql', '-f', `query=${query}`, '-F', `n=${number}`).data.repository, pr, approval);
  const vars = api('actions/variables?per_page=100');
  assert(
    vars.total_count === vars.variables.length && !vars.variables.some((v) => v.name === 'DEPENDENCY_FREEZE'),
    'Release freeze',
  );
  const current = api(path);
  assert(current.state === 'open' && current.draft === false && current.auto_merge === null, 'Check current PR');
  assert(
    current.head.sha === sha && current.base.sha === pr.base.sha && current.base.ref === 'main',
    'Revision changed',
  );
  for (const key of ['body', 'title', 'labels']) assert.deepEqual(current[key], pr[key], 'PR metadata changed');
  const result = api(
    `${path}/merge`,
    '-X',
    'PUT',
    '-f',
    'merge_method=squash',
    '-f',
    `sha=${sha}`,
    '-f',
    `commit_message=Fixes #${issue}`,
  );
  assert.equal(result.merged, true);
  return result.sha;
}

if (import.meta.main) {
  const result = merge(process.argv.slice(2), (path, ...args) => {
    const endpoint = path === 'graphql' ? path : `repos/GA16-24/Litescape/${path}`;
    return JSON.parse(execFileSync('gh', ['api', endpoint, ...args], { encoding: 'utf8' }));
  });
  process.stdout.write(`Merged ${result}\n`);
}

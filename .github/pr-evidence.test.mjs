import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { evidence, inspect } from './pr-evidence.mjs';

const template = readFileSync(new URL('./pull_request_template.md', import.meta.url), 'utf8');
const body = template
  .replace('## Problem', '## Problem\n\nOpening the cottage lost the layer.')
  .replace('## Change', '## Change\n\nRestore the layer on open.')
  .replace('Fixes #\n', 'Fixes #507\n')
  .replace('Tried:\n', 'Tried: Opened the same cottage twice.\n')
  .replace('Observed:\n', 'Observed: Both windows showed the first layer.\n')
  .replace('yes/no', 'no');
const web = 'src/client/resources/web/a.js';
const desktop = 'desktop/b.js';
const asset = (n) => `https://github.com/user-attachments/assets/a7f931da-7d91-4397-ae65-1869eca944d${n}`;
const table = `
| Surface | Before | After |
| --- | --- | --- |
| Web | ![Before](${asset(1)}) | ![After](${asset(2)}) |
| Desktop | ![Before](${asset(3)}) | ![After](${asset(4)}) |`;
const recorded = `${body.replace('camera: no', 'camera: yes')}\nRecording: ${asset(5)}\n`;
const warnings = (text, paths = []) => evidence(text, paths).warnings;

test('published template needs one issue, specific actions and outcomes, and an explicit motion answer', () => {
  assert.equal(warnings(template).length, 6);
  assert.deepEqual(evidence(body, ['desktop-old/a']), { issue: '507', warnings: [] });
  for (const value of ['Fixes #0', 'Fixes #507\nCloses #508', '    Fixes #507', '<!-- Fixes #507 -->']) {
    assert.match(warnings(body.replace('Fixes #507', value))[0], /issue/);
  }
  for (const value of [
    'Tests pass.',
    '**Tests pass**',
    'TODO',
    'N/A',
    'Fill in results',
    'Insert results here',
    '[Add results here]',
    'All checks passed.',
    '**Opened the same cottage twice.**',
    'Opened the same cottage twice.',
    'Not tested',
    'Not tested yet.',
    'Not yet tested',
    'Tests passed successfully.',
    'Tests pass. Works as expected.',
    'Tests passed. Opened the same cottage twice.',
    'It works.',
    asset(1),
    'Works as expected',
    '...',
    '',
  ]) {
    assert.match(warnings(body.replace(/Observed:.+/, `Observed: ${value}`))[0], /Observed/);
  }
  assert.deepEqual(
    warnings(body.replace(/Observed:.+/, 'Observed: Tests passed. The label stayed centered after reopening.')),
    [],
  );
  assert.match(warnings(`${body}\nMotion, timing or camera: yes`)[0], /camera/);
});

test('a non-result needs a concrete follow-up on the same line', () => {
  const check = (value) => warnings(body.replace(/Observed:.+/, `Observed: ${value}`));
  for (const generic of [
    'Not run.',
    'No tests run.',
    'No results yet.',
    'All tests are passing.',
    'No issues found.',
  ]) {
    assert.match(check(generic)[0], /Observed/);
    assert.deepEqual(check(`${generic} The label stayed centered when I reopened the window.`), []);
  }
  assert.match(warnings(body.replace(/Tried:.+/, 'Tried: Not run.'))[0], /Tried/);
  assert.deepEqual(check('The server did not run the rejected command.'), []);
});

test('scope rejects other closing keywords and direct issue links', () => {
  for (const extra of [
    'Closes: #508',
    'Resolves GA16-24/Litescape#508',
    'Closes https://github.com/GA16-24/Litescape/issues/508',
  ]) {
    assert.match(warnings(`${body}\n${extra}`)[0], /issue/);
  }
});

test('evidence remains hidden until the outer details or a valid closing fence', () => {
  for (const opening of ['<details>\n<details>inner</details>', '~~~js\n    ~~~', '```\n\t```']) {
    assert.equal(warnings(`${opening}\n${body}`).length, 6);
  }
  assert.deepEqual(warnings(`<details><details>inner</details></details>\n~~~js\n   ~~~~\n${body}`), []);
});

test('every affected surface has a matched pair, with two-column tables allowed for one surface', () => {
  assert.deepEqual(warnings(body + table, [web, desktop]), []);
  const legacy = table
    .split('\n')
    .slice(0, 4)
    .join('\n')
    .replace(' Surface |', '')
    .replace(' --- |', '')
    .replace(' Web |', '');
  assert.deepEqual(warnings(body.replace('Fixes #507', 'Fixes #507. Only this issue.') + legacy, [web]), []);
  assert.equal(warnings(body + legacy, [web, desktop]).length, 2);
  assert.equal(warnings(body + table.replace(asset(3), asset(2)), [web, desktop]).length, 1);
  assert.equal(warnings(body + table.replace('Before | After', 'After | Before'), [web]).length, 1);
});

test('all rows need distinct uploads, including additional views of the same surface', () => {
  const extra = (after) => `${recorded}${table}\n| Web | ![Before](${asset(6)}) | ![After](${after}) |`;
  assert.deepEqual(warnings(extra(asset(7)), [web, desktop]), []);
  assert.match(warnings(`${recorded}${table}\n${table.split('\n').at(-1)}`, [web, desktop])[0], /Desktop/);
  for (const after of [asset(2), asset(5), asset(6), '...']) {
    assert.match(warnings(extra(after), [web, desktop])[0], /Web/);
  }
});

test('Markdown tables allow optional outer pipes and still check each row', () => {
  const webRow = table.split('\n')[3];
  for (const trim of [/^\|/gm, /\|$/gm, /^\||\|$/gm]) {
    assert.deepEqual(warnings(body + table.replace(trim, ''), [web, desktop]), []);
    assert.match(warnings(`${body}${table}\n${webRow.replace(trim, '')}`, [web, desktop])[0], /Web/);
  }
  const extra = `${body}${table}\n| Web | ... |`;
  assert.match(warnings(extra, [web, desktop])[0], /Web/);
  assert.equal(warnings(`${extra}\n${table.split('\n').at(-1)}`, [web, desktop]).length, 2);
  assert.match(warnings(`${body}${table}\n${webRow.replace('Web', 'Web (second view)')}`, [web, desktop])[0], /Web/);
});

test('a one-cell row does not end a screenshot table or hide a later duplicate', () => {
  const pair = (n) => `![Before](${asset(n)}) | ![After](${asset(2)})`;
  const webTable = `${body}\nSurface | Before | After\n--- | --- | ---\nWeb | ${pair(1)}`;
  const single = `${body}\nBefore | After\n--- | ---\n${pair(1)}`;
  assert.match(warnings(`${webTable}\nWeb\nWeb | ${pair(3)}`, [web])[0], /Web/);
  assert.match(warnings(`${single}\n![Before](${asset(4)})\n${pair(3)}`, [web])[0], /Web/);
  const after = `${body}${table}\nWeb\n${table.split('\n').at(-1)}`;
  assert.equal(warnings(after, [web, desktop]).length, 2);
  for (const ending of ['\nWeb', '## Council review', '- Tested on Linux', '> Recheck desktop.']) {
    assert.deepEqual(warnings(`${webTable}\n${ending}`, [web]), []);
    assert.deepEqual(warnings(`${single}\n${ending}`, [web]), []);
  }
});

test('inline code cannot open or close a collapsed section', () => {
  const example = '<details>\n\nUse `</details>` to close the logs.';
  assert.match(warnings(`${body}\n${example}\n${table}\n</details>`, [web])[0], /Web/);
  const instruction = 'Use `<details>` for logs.';
  assert.deepEqual(warnings(`${body}\n${instruction}\n${table}`, [web]), []);
  assert.deepEqual(warnings(`${body}\n${example}\n</details>\n${table}`, [web]), []);
});

test('examples, local paths, lookalikes and reused assets do not count', () => {
  for (const hidden of [
    `<!--${table}-->`,
    `<details><details>logs</details>${table}\n</details>`,
    `<details
  class="extra">${table}\n</details>`,
    `<details>${table}\n</details>`,
    `~~~md${table}\n~~~`,
    `\`\`\`\`\n${table}\n\`\`\`\``,
  ]) {
    assert.equal(warnings(`${body}\n${hidden}`, [desktop]).length, 1);
  }
  for (const value of [
    'before.png',
    '...',
    asset(2).toUpperCase(),
    asset(1).replace('github.com', 'github.com.example.org'),
    asset(1).replace(/assets\/.+/, 'assets/00000000-0000-0000-0000-000000000000'),
  ]) {
    assert.equal(warnings(body + table.replace(asset(1), value), [web]).length, 1);
  }
});

test('a motion change anywhere needs its own recording', () => {
  assert.deepEqual(warnings(recorded + table, [web, desktop]), []);
  assert.match(warnings(recorded.replace(asset(5), 'video.mp4'))[0], /Recording/);
  assert.equal(warnings(recorded.replace(asset(5), asset(3)) + table, [desktop]).length, 1);
});

const pr = {
  number: 12,
  state: 'open',
  head: { sha: 'a'.repeat(40) },
  base: { sha: 'b'.repeat(40), ref: 'main', repo: { id: 42 } },
  body,
  changed_files: 1,
};
const file = { filename: 'README.md', status: 'modified' };
function mock({
  initial = pr,
  current = initial,
  open = [initial],
  commits = [],
  pages = [[file]],
  linked = { number: 507, state: 'open' },
} = {}) {
  let reads = 0;
  return (path) => {
    if (path === 'pulls/12') return reads++ ? current : initial;
    if (path === 'issues/507') return linked;
    if (path === 'pulls/12/commits') return commits;
    if (path === 'pulls?state=open&per_page=100&page=1') return open.slice(0, 100);
    if (path === 'pulls?state=open&per_page=100&page=2') return open.slice(100);
    const page = /^pulls\/12\/files\?per_page=100&page=(\d+)$/.exec(path);
    assert.ok(page, 'requests are confined to metadata');
    return pages[Number(page[1]) - 1] ?? [];
  };
}

test('uses both sides of a rename on page three, and only GitHub metadata', async () => {
  const files = Array.from({ length: 200 }, (_, i) => ({ filename: `src/${i}`, status: 'added' }));
  const rename = { filename: web, previous_filename: desktop, status: 'renamed' };
  const run = (description) =>
    inspect(
      { ...pr, body: description },
      mock({
        initial: { ...pr, body: description, changed_files: 201 },
        pages: [files.slice(0, 100), files.slice(100), [rename]],
      }),
    );
  assert.equal((await run(body)).warnings.length, 2);
  assert.deepEqual((await run(recorded + table)).warnings, []);
});

test('edits at the same head get a fresh report and cannot reuse the earlier evidence', async () => {
  const ready = await inspect(pr, mock());
  const missing = { ...pr, body: body.replace(/Observed:.+/, 'Observed:') };
  const edited = await inspect(missing, mock({ initial: missing }));
  await assert.rejects(inspect(pr, mock({ initial: missing })), /Stale/);
  await assert.rejects(inspect(missing, mock()), /Stale/);
  assert.deepEqual(await inspect(pr, mock()), ready);
  assert.notEqual(ready.revision, edited.revision);
  assert.deepEqual(ready.warnings, []);
  assert.match(edited.warnings[0], /Observed/);
});

test('discard partial, duplicated, stale and closed snapshots', async () => {
  for (const current of [
    { body: `${body} edit` },
    { head: { sha: 'c' } },
    { base: { sha: 'c' } },
    { state: 'closed' },
    { changed_files: 2 },
  ]) {
    await assert.rejects(inspect(pr, mock({ current: { ...pr, ...current } })), /changed/);
  }
  for (const pages of [
    [[file]],
    [[file, { filename: web }]],
    [[file, file]],
    [[file, { filename: web, status: 'renamed' }]],
  ]) {
    await assert.rejects(inspect(pr, mock({ initial: { ...pr, changed_files: 2 }, pages })), /Incomplete/);
  }
  for (const linked of [
    null,
    { number: 508, state: 'open' },
    { number: 507, state: 'open', pull_request: {} },
    { number: 507, state: 'closed' },
  ]) {
    assert.match((await inspect(pr, mock({ linked }))).warnings[0], /open issue/);
  }
});

test('description edits run only independent read-only validation from the trusted revision', () => {
  const workflow = readFileSync(new URL('./workflows/pr-size.yml', import.meta.url), 'utf8');
  const [labels, job] = workflow.split('\n  evidence:');
  assert.match(labels, /types: \[opened, reopened, synchronize, edited\]/);
  assert.match(labels, /label:\n {4}if: github.event.action != 'edited'/);
  assert.doesNotMatch(workflow.split('jobs:')[0], /concurrency:/);
  assert.match(job, /pr-evidence\.mjs\?ref=\$GITHUB_WORKFLOW_SHA/);
  assert.ok(job.includes('test -s "$GITHUB_STEP_SUMMARY"'));
  assert.match(job, /name: PR evidence\n/);
  assert.match(job, /group: pr-evidence-\$\{\{ github.event.pull_request.head.sha \}\}\n +cancel-in-progress: false/);
  assert.doesNotMatch(job, /checkout|write|needs:|pull_request\.body|exit 0|continue-on-error|if:/);
});

test('reject stale events, shared heads across pages and missing or excessive metadata', async () => {
  for (const patch of [
    { number: 13 },
    { head: { sha: 'c'.repeat(40) } },
    { base: { ...pr.base, ref: 'release' } },
    { changed_files: 3001 },
    { changed_files: 0 },
    { state: 'closed' },
  ]) {
    await assert.rejects(inspect(pr, mock({ initial: { ...pr, ...patch } })));
  }
  const others = Array.from({ length: 99 }, (_, i) => ({ number: 100 + i, head: { sha: 'other' } }));
  await assert.rejects(inspect(pr, mock({ open: [] })), /missing/);
  await assert.rejects(inspect(pr, mock({ open: [pr, ...others, { ...pr, number: 13 }] })), /Shared/);
  await assert.rejects(
    inspect(pr, () => Promise.reject(new Error('offline'))),
    /offline/,
  );
});

test('only verified same-repo Dependabot updates on non-UI dependency paths get a generated description', async () => {
  const bot = {
    ...pr,
    user: { id: 49699333, type: 'Bot' },
    head: { ...pr.head, repo: pr.base.repo, ref: 'dependabot/gradle/library' },
    body: 'Bumps a dependency.',
    commits: 1,
  };
  const signed = {
    sha: bot.head.sha,
    author: bot.user,
    committer: { id: 19864447 },
    commit: { verification: { verified: true } },
  };
  const run = (patch = {}, change = { filename: 'settings.gradle' }, commit = signed) => {
    const initial = { ...bot, ...patch };
    return inspect(initial, mock({ initial, pages: [[{ status: 'modified', ...change }]], commits: [commit] }));
  };
  for (const patch of [
    { sha: 'other' },
    { author: { id: 1 } },
    { committer: { id: 1 } },
    { commit: { verification: { verified: false } } },
  ]) {
    assert.ok((await run({}, undefined, { ...signed, ...patch })).warnings.length);
  }
  assert.equal((await run()).automated, true);
  assert.equal((await run({}, { filename: '.github/workflows/ci.yml' })).automated, true);
  for (const patch of [
    { commits: 2 },
    { user: { ...bot.user, type: 'User' } },
    { user: { ...bot.user, id: 1 } },
    { head: { ...bot.head, repo: { id: 43 } } },
    { head: { ...bot.head, ref: 'other' } },
    { body: body.replace('camera: no', 'camera: yes') },
  ]) {
    assert.ok((await run(patch)).warnings.length);
  }
  for (const change of [
    { filename: 'desktop/package-lock.json' },
    { filename: 'build.gradle', status: 'renamed', previous_filename: web },
    { filename: 'src/main/Example.java' },
  ]) {
    assert.ok((await run({}, change)).warnings.length);
  }
});

test('the actual job fails on omissions and API errors, then passes a repaired edit at the same head', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'evidence-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const event = join(dir, 'event.json');
  const stub = join(dir, 'fetch.mjs');
  writeFileSync(
    stub,
    `
    import { readFileSync } from 'node:fs';
    const {pull_request: pr} = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH));
    const data = {
      'pulls/12': pr,
      'pulls/12/files?per_page=100&page=1': [{ filename: 'desktop/main.js', status: 'modified' }],
      'pulls?state=open&per_page=100&page=1': [pr],
      'issues/507': { number: 507, state: 'open' },
    };
    globalThis.fetch = async (url, options) => {
      const root = 'https://api.github.com/repos/example/test/';
      const path = url.slice(root.length);
      if (!url.startsWith(root) || options.redirect !== 'error' || !Object.hasOwn(data, path)) throw Error('unexpected request');
      if (process.env.OFFLINE) return new Response('', {status: 503});
      return Response.json(data[path]);
    };`,
  );
  const run = (description, offline = '') => {
    writeFileSync(event, JSON.stringify({ pull_request: { ...pr, body: description } }));
    return spawnSync(
      process.execPath,
      ['--import', stub, fileURLToPath(new URL('./pr-evidence.mjs', import.meta.url))],
      {
        encoding: 'utf8',
        env: { GITHUB_EVENT_PATH: event, GITHUB_REPOSITORY: 'example/test', OFFLINE: offline },
      },
    );
  };
  const missing = run(body.replace('camera: no', 'camera: yes'));
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /::error::.*Recording/);
  assert.match(missing.stdout, /::error::.*Desktop/);
  const fixed = run(recorded + table);
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.match(fixed.stdout, /#12 at a{40}, description [a-f0-9]{64}/);
  assert.equal(run(recorded + table, 'true').status, 1);
});

test('one visible motion answer in Verification, even with other sections and Markdown indentation', () => {
  for (const prefix of ['## More\n', ' ', '   ', '## More\n ']) {
    assert.match(warnings(`${body}\n${prefix}Motion, timing or camera: yes`)[0], /camera/);
  }
  assert.deepEqual(warnings(`${body}\n    Motion, timing or camera: yes`), []);
  assert.deepEqual(warnings(`${body}\nSurface | Before | After\n--- | --- | ---\nCI | 3m | 2m`), []);
});

test('open PR list must agree with both individual reads', async () => {
  for (const patch of [
    { body: '' },
    { base: { ...pr.base, ref: 'release' } },
    { base: { ...pr.base, sha: 'c'.repeat(40) } },
    { head: { sha: 'd'.repeat(40) } },
  ]) {
    await assert.rejects(inspect(pr, mock({ open: [{ ...pr, ...patch }] })), /changed/);
  }
});

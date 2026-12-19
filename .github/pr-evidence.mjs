import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const surfaces = { Web: 'src/client/resources/web/', Desktop: 'desktop/' };
const attachment = /^https:\/\/github\.com\/user-attachments\/assets\/([a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i;

function upload(url) {
  const id = attachment.exec(url)?.[1].toLowerCase();
  return id && !/^(.)\1+$/.test(id.replaceAll('-', '')) ? id : null;
}

// Only count top-level template lines. Examples in comments, code or collapsed details aren't evidence.
function visibleLines(body) {
  const lines = [];
  let fence;
  const hidden = [];
  for (const line of body.replace(/<!--[\s\S]*?(?:-->|$)/g, '\n').split(/\r?\n/)) {
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
      if (close?.startsWith(fence)) fence = null;
      continue;
    }
    fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      lines.push('');
      continue;
    }
    let skip = hidden.length > 0;
    const markup = line.toLowerCase().replace(/`+[^`]*`+/g, '');
    for (const [, slash, tag] of markup.matchAll(/<(\/?)(details|pre|code)(?=[\s>]|$)/g)) {
      skip = true;
      if (!slash) hidden.push(tag);
      else if (hidden.at(-1) === tag) hidden.pop();
    }
    lines.push(skip ? '' : line.trimEnd());
  }
  return lines;
}

function section(lines, name) {
  const heading = `## ${name}`;
  const start = lines.indexOf(heading);
  if (start < 0 || start !== lines.lastIndexOf(heading)) return [];
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

function field(lines, name) {
  const values = lines.filter((line) => line.startsWith(name));
  return values.length === 1 ? values[0].slice(name.length).trim() : '';
}

function cells(line = '') {
  // A single cell with no pipes is still a table row until a blank line or another block.
  if (!line || /^(?: {4}| *\t)/.test(line)) return [];
  const text = line.trim();
  if (/^(?:#{1,6}(?:\s|$)|>|(?:[-+*]|\d+[.)])\s|(?:-{3,}|_{3,}|\*{3,})$)/.test(text)) return [];
  return text
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
}

function screenshots(lines, required, warnings) {
  const images = new Map();
  let columns = 0;
  let unknown = false;
  for (let i = 0; i < lines.length; i++) {
    const row = cells(lines[i]);
    const labels = row.join('|');
    if (labels === 'Surface|Before|After' || (required.length === 1 && labels === 'Before|After')) {
      const divider = cells(lines[i + 1]);
      columns = divider.length === row.length && divider.every((cell) => /^:?-{3,}:?$/.test(cell)) ? row.length : 0;
      if (columns) i++;
      continue;
    }
    if (!row.length) columns = 0;
    if (!columns) continue;
    const surface = columns === 3 ? row.shift() : required[0];
    if (!Object.hasOwn(surfaces, surface)) {
      unknown = true;
      continue;
    }
    if (!images.has(surface)) images.set(surface, []);
    const ids = images.get(surface);
    if (row.length !== 2) ids.push(null);
    for (const cell of row) ids.push(upload(/^!\[[^\]]*\]\(([^)]+)\)$/.exec(cell)?.[1]));
  }
  if (unknown) warnings.push('Use Web or Desktop in every Surface cell, including additional views.');
  return images;
}

function normalized(value) {
  const words = value
    .replace(/https?:\/\/\S+/gi, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu);
  return (words ?? [])
    .join(' ')
    .replace(/\b(?:all )?(?:tests?|checks?) (?:(?:are |is )?passing|pass(?:ed)?)(?: successfully)?\b/g, '')
    .replace(/\b(?:not run|no (?:tests? (?:were )?run|results? yet|issues? found))\b/g, '')
    .replace(/\b(?:it )?works(?: now| as expected)?\b|\ball green\b|\beverything passed\b/g, '')
    .replace(/ +/g, ' ')
    .trim();
}

function concrete(value) {
  const text = normalized(value);
  return (
    text.includes(' ') &&
    !/^(?:todo|tbd|to do|placeholder|fill in|(?:add|insert) .* here|not (?:applicable|tested|yet)|n a|coming soon)\b/.test(
      text,
    )
  );
}

export function evidence(body, paths) {
  const lines = visibleLines(body);
  const warnings = [];
  const fixes = lines
    .join('\n')
    .match(
      /\b(?:fix(?:es|ed)?|close[sd]?|resolve[sd]?):?\s+(?:(?:[\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/)\d+/gi,
    );
  for (const name of ['Problem', 'Change']) {
    if (!section(lines, name).some(concrete)) warnings.push(`Describe the ${name} in the template.`);
  }
  const link = section(lines, 'Scope').find((line) => line.startsWith('Fixes #'));
  const issue = fixes?.length === 1 ? /^Fixes #([1-9]\d*)(?:\.|$)/.exec(link)?.[1] : null;
  if (!issue) warnings.push('Link one agreed issue with Fixes #123 under Scope.');

  const checks = section(lines, 'Verification');
  const tried = field(checks, 'Tried:');
  const observed = field(checks, 'Observed:');
  if (!concrete(tried)) warnings.push('Give concrete steps on the Tried: line.');
  if (!concrete(observed) || normalized(observed) === normalized(tried))
    warnings.push('Give the actual outcome on the Observed: line.');

  const answers = lines.filter((line) => /^ {0,3}Motion, timing or camera:/i.test(line));
  const motion = answers.length === 1 ? field(checks, 'Motion, timing or camera:').toLowerCase() : '';
  const used = new Set();
  if (motion === 'yes') {
    const recording = upload(field(checks, 'Recording:'));
    if (recording) used.add(recording);
    else warnings.push('Add a short GitHub video upload on the Recording: line.');
  } else if (motion !== 'no') warnings.push('Answer Motion, timing or camera: once in Verification with yes or no.');

  const required = Object.keys(surfaces).filter((surface) => paths.some((path) => path.startsWith(surfaces[surface])));
  if (!required.length) return { issue, warnings };
  const images = screenshots(lines, required, warnings);
  for (const surface of new Set([...required, ...images.keys()])) {
    const ids = images.get(surface) ?? [];
    if (!ids.length || ids.some((id) => !id || used.has(id)) || new Set(ids).size !== ids.length) {
      warnings.push(`Use distinct GitHub image uploads in the ${surface} row of the Surface | Before | After table.`);
    }
    for (const id of ids) used.add(id);
  }
  return { issue, warnings };
}

function dependencyFile(path) {
  return (
    ['build.gradle', 'settings.gradle', 'gradle.properties'].includes(path) ||
    /^versions\/[^/]+\/gradle\.properties$/.test(path) ||
    /^gradle\/wrapper\/gradle-wrapper\.(?:jar|properties)$/.test(path) ||
    /^\.github\/workflows\/(?:[^/]+\.ya?ml|actions\.lock)$/.test(path)
  );
}

async function dependencyUpdate(pr, paths, get) {
  if (
    pr.user?.id !== 49699333 ||
    pr.user.type !== 'Bot' ||
    !pr.head.repo?.id ||
    pr.head.repo.id !== pr.base.repo.id ||
    !pr.head.ref.startsWith('dependabot/') ||
    !pr.body ||
    /^ {0,3}(?:## Verification|Motion, timing or camera:|Recording:)/im.test(pr.body) ||
    !paths.every(dependencyFile) ||
    pr.commits !== 1
  )
    return false;

  // A person can push to a Dependabot branch after the bot opens the PR.
  const commits = await get(`pulls/${pr.number}/commits`);
  const [head] = commits;
  return (
    commits.length === 1 &&
    head.sha === pr.head.sha &&
    head.author?.id === pr.user.id &&
    head.committer?.id === 19864447 &&
    head.commit.verification.verified === true
  );
}

function sameRevision(pr, other) {
  return (
    other.number === pr.number &&
    other.state === 'open' &&
    other.head.sha === pr.head.sha &&
    other.base.sha === pr.base.sha &&
    other.base.ref === pr.base.ref &&
    other.body === pr.body
  );
}

// Required checks belong to commits. Don't let one open PR supply another's evidence.
async function uniqueHead(pr, get) {
  let found = false;
  for (let page = 1; ; page++) {
    const batch = await get(`pulls?state=open&per_page=100&page=${page}`);
    for (const other of batch) {
      if (other.number === pr.number) {
        if (found || !sameRevision(pr, other)) throw new Error('PR changed in the open requests list. Retry.');
        found = true;
      } else if (other.head.sha === pr.head.sha) {
        throw new Error('Shared head. Push a distinct commit to each PR.');
      }
    }
    if (batch.length < 100) break;
  }
  if (!found) throw new Error('PR head missing from open requests. Retry the latest run.');
}

export async function inspect(event, get) {
  const { number } = event;
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Invalid PR number.');
  const endpoint = `pulls/${number}`;
  const pr = await get(endpoint);
  if (
    pr.state !== 'open' ||
    pr.number !== number ||
    !/^[a-f0-9]{40}$/.test(pr.base.sha) ||
    !/^[a-f0-9]{40}$/.test(pr.head.sha) ||
    pr.head.sha !== event.head.sha ||
    pr.body !== event.body ||
    pr.base.ref !== event.base.ref
  )
    throw new Error('Stale PR event. Check the latest run.');
  if (!Number.isSafeInteger(pr.changed_files) || pr.changed_files < 1 || pr.changed_files > 3000)
    throw new Error('Cannot verify the complete file list.');
  const paths = [];
  const files = new Set();
  for (let page = 1; files.size < pr.changed_files; page++) {
    const batch = await get(`${endpoint}/files?per_page=100&page=${page}`);
    if (!batch.length) throw new Error('Incomplete file list.');
    for (const { filename, previous_filename, status } of batch) {
      if (!filename || files.has(filename) || !status || (status === 'renamed' && !previous_filename)) {
        throw new Error('Incomplete or inconsistent file list.');
      }
      files.add(filename);
      paths.push(filename);
      if (previous_filename) paths.push(previous_filename);
    }
  }
  if (!files.size || files.size !== pr.changed_files) throw new Error('File count mismatch.');
  const automated = await dependencyUpdate(pr, paths, get);
  const { issue, warnings } = automated ? { warnings: [] } : evidence(pr.body ?? '', paths);
  if (issue) {
    const linked = await get(`issues/${issue}`);
    if (linked?.number !== Number(issue) || linked.pull_request || linked.state !== 'open')
      warnings.push('Link an open issue in this repository.');
  }

  await uniqueHead(pr, get);
  const current = await get(endpoint);
  if (!sameRevision(pr, current) || current.changed_files !== pr.changed_files || current.commits !== pr.commits) {
    throw new Error('PR changed during validation. Discard this report.');
  }
  const digest = createHash('sha256')
    .update(pr.body ?? '')
    .digest('hex');
  return { revision: `#${number} at ${pr.head.sha}, description ${digest}`, automated, warnings };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GH_TOKEN, GITHUB_REPOSITORY, GITHUB_STEP_SUMMARY, GITHUB_EVENT_PATH } = process.env;
  const event = JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8')).pull_request;
  const report = await inspect(event, async (path) => {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${path}`, {
      headers: { Authorization: `Bearer ${GH_TOKEN}` },
      redirect: 'error',
    });
    if (response.status === 404 && path.startsWith('issues/')) return null;
    if (!response.ok) throw new Error(`GitHub metadata unavailable (HTTP ${response.status}).`);
    return response.json();
  });
  const lines = [`### PR evidence for ${report.revision}`, ''];
  if (report.automated) lines.push('Dependabot dependency update. Confirm dependency-only scope before merging.');
  for (const warning of report.warnings) {
    process.stdout.write(`::error::${warning}\n`);
    lines.push(`- ${warning}`);
  }
  if (report.warnings.length) {
    process.exitCode = 1;
    lines.push('', 'Edit the PR description to run the check again.');
  }
  lines.push('', 'Review agreement, scope, outcomes, media and independent UX findings before merge.');
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, lines.join('\n'));
  process.stdout.write(`${lines.join('\n')}\n`);
}

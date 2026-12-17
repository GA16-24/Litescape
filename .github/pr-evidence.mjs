import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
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

  const motion = field(checks, 'Motion, timing or camera:').toLowerCase();
  const used = new Set();
  if (motion === 'yes') {
    const recording = upload(field(checks, 'Recording:'));
    if (recording) used.add(recording);
    else warnings.push('Add a short GitHub video upload on the Recording: line.');
  } else if (motion !== 'no') warnings.push('Answer Motion, timing or camera: with yes or no.');

  const required = Object.keys(surfaces).filter((surface) => paths.some((path) => path.startsWith(surfaces[surface])));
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

export async function inspect(number, get) {
  const endpoint = `pulls/${number}`;
  const pr = await get(endpoint);
  if (pr.state !== 'open') throw new Error('PR is no longer open.');
  const paths = [];
  const files = new Set();
  for (let page = 1; files.size < pr.changed_files; page++) {
    const batch = await get(`${endpoint}/files?per_page=100&page=${page}`);
    if (!batch.length) throw new Error('Incomplete file list.');
    for (const { filename, previous_filename, status } of batch) {
      if (!filename || files.has(filename) || (status === 'renamed' && !previous_filename)) {
        throw new Error('Incomplete or inconsistent file list.');
      }
      files.add(filename);
      paths.push(filename);
      if (previous_filename) paths.push(previous_filename);
    }
  }
  if (!files.size || files.size !== pr.changed_files) throw new Error('File count mismatch.');
  const { issue, warnings } = evidence(pr.body ?? '', paths);
  if (issue) {
    const linked = await get(`issues/${issue}`);
    if (!linked || linked.pull_request || linked.state !== 'open')
      warnings.push('Link an open issue in this repository.');
  }

  const current = await get(endpoint);
  if (
    current.state !== 'open' ||
    current.head.sha !== pr.head.sha ||
    current.base.sha !== pr.base.sha ||
    current.body !== pr.body ||
    current.changed_files !== pr.changed_files
  ) {
    throw new Error('PR changed during validation. Discard this report.');
  }
  const digest = createHash('sha256')
    .update(pr.body ?? '')
    .digest('hex')
    .slice(0, 12);
  return { revision: `#${number} at ${pr.head.sha}, description ${digest}`, warnings };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GH_TOKEN, GITHUB_REPOSITORY, GITHUB_STEP_SUMMARY } = process.env;
  const report = await inspect(process.argv[2], async (path) => {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${path}`, {
      headers: { Authorization: `Bearer ${GH_TOKEN}` },
      redirect: 'error',
    });
    if (response.status === 404 && path.startsWith('issues/')) return null;
    if (!response.ok) throw new Error(`GitHub metadata unavailable (HTTP ${response.status}).`);
    return response.json();
  }).catch(() => ({
    revision: 'No current result',
    warnings: ['Check current PR, issue and file metadata manually.'],
  }));
  const lines = [`### Advisory evidence review for ${report.revision}`, ''];
  for (const warning of report.warnings) {
    process.stdout.write(`::warning::${warning}\n`);
    lines.push(`- ${warning}`);
  }
  lines.push('', 'Review agreement, scope, outcomes, media and independent UX findings before merge.');
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, lines.join('\n'));
  else process.stdout.write(`${lines.join('\n')}\n`);
}

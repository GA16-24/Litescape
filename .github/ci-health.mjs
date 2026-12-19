import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, flakeMarkdown, flakeSummary } from './ci-flakes.mjs';

const repo = 'GA16-24/Litescape';
const actions = `https://github.com/${repo}/actions/runs`;
const workflows = ['ci', 'dependencies', 'codeql', 'pr-size', 'desktop', 'multiplayer'];
const events = ['pull_request', 'pull_request_target', 'merge_group', 'push', 'schedule'];
const day = 86400000;

class RateLimited extends Error {}

async function readBody(response, limit) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error('Response exceeds size limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}

export async function github(path, request = fetch) {
  const options = { signal: AbortSignal.timeout(20000), redirect: 'error' };
  const log = path.endsWith('/logs');
  const response = await request(`https://api.github.com/repos/${repo}/${path}`, {
    ...options,
    redirect: log ? 'manual' : 'error',
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}` },
  });
  if (response.status === 429) throw new RateLimited();
  if (response.status === 403) {
    if (
      response.headers.get('x-ratelimit-remaining') === '0' ||
      response.headers.has('retry-after') ||
      (response.body && /secondary rate limit/i.test(await readBody(response, 16384)))
    )
      throw new RateLimited();
  }
  if (!response.ok && !(log && response.status === 302)) throw new Error(`GitHub returned ${response.status}`);
  if (!log) return JSON.parse(await readBody(response, 16 * 1024 * 1024));

  // Signed log URLs are temporary credentials. Never send the API token to storage or print either URL.
  const url = new URL(response.headers.get('location'));
  if (response.status !== 302 || url.protocol !== 'https:' || !url.hostname.endsWith('.blob.core.windows.net')) {
    throw new Error('Unexpected log redirect');
  }
  const download = await request(url, options);
  if (!download.ok) throw new Error('Log unavailable');
  return readBody(download, 4 * 1024 * 1024);
}

function seconds(start, end) {
  const duration = (Date.parse(end) - Date.parse(start)) / 1000;
  return duration >= 0 ? duration : null;
}

export function executions(run, jobs) {
  // A partial rerun copies previously successful jobs, including the old start and end times.
  return jobs.filter(
    (job) =>
      job.run_id === run.id &&
      job.head_sha === run.head_sha &&
      job.run_attempt >= 1 &&
      job.run_attempt <= run.run_attempt &&
      job.runner_id > 0 &&
      job.conclusion !== 'skipped' &&
      seconds(job.created_at, job.started_at) !== null &&
      seconds(job.started_at, job.completed_at) !== null,
  );
}

export function cacheResult(log) {
  const setup =
    log
      .split(/^\S+Z ##\[group\]Run /m)
      .slice(1)
      .find((group) => group.startsWith('gradle/actions/setup-gradle@')) ?? '';
  const restored = /^\S+Z Restored cache entry with key gradle-home-/m.test(setup);
  const missed = /^\S+Z (?:Cache not found for (?:input )?keys?: |No cache entry found for key )gradle-home-/m.test(
    setup,
  );
  if (restored === missed) return 'unknown';
  return restored ? 'hit' : 'miss';
}

export function selector(log) {
  const scope = log.match(/^\S+Z scope=(docs|app|full)$/m)?.[1];
  const legacy = log.match(/^\S+Z code=(true|false)$/m)?.[1];
  return scope ?? { true: 'full', false: 'docs' }[legacy] ?? 'unknown';
}

function stats(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const at = (p) => sorted[Math.ceil(p * sorted.length) - 1] ?? null;
  return { n: sorted.length, p50: at(0.5), p90: at(0.9) };
}

export function measure(run, jobs, prs) {
  const first = jobs.filter((job) => job.run_attempt === 1);
  const starts = first.map((job) => job.started_at).sort();
  const ends = first.map((job) => job.completed_at).sort();
  const failures = jobs.flatMap((job) => {
    const steps = job.steps.filter((step) => step.conclusion === 'failure' && step.completed_at);
    return steps.length
      ? steps.map((step) => step.completed_at)
      : job.conclusion === 'failure'
        ? [job.completed_at]
        : [];
  });
  const matches =
    run.event === 'pull_request'
      ? prs.filter(
          (pr) =>
            (!run.pull_requests?.length ||
              (run.pull_requests.length === 1 && run.pull_requests[0].number === pr.number)) &&
            pr.head.sha === run.head_sha &&
            pr.merged_at &&
            seconds(pr.created_at, run.created_at) !== null &&
            seconds(run.created_at, pr.merged_at) !== null,
        )
      : [];
  const pr = matches.length === 1 ? matches[0] : null;
  const result = ['success', 'cancelled', 'failure', 'timed_out'].includes(run.conclusion) ? run.conclusion : 'other';
  return {
    id: run.id,
    sha: run.head_sha,
    created: run.created_at,
    attempts: run.run_attempt,
    result,
    workflow: run.path.slice('.github/workflows/'.length, -4),
    event: run.event,
    url: `${actions}/${run.id}`,
    queue: seconds(run.created_at, starts[0]),
    execution: seconds(starts[0], ends.at(-1)),
    firstFailure: seconds(run.created_at, failures.sort()[0]),
    green: result === 'success' ? seconds(run.created_at, run.updated_at) : null,
    pr: pr?.number ?? null,
    merge: pr ? seconds(pr.created_at, pr.merged_at) : null,
    jobQueue: stats(jobs.map((job) => seconds(job.created_at, job.started_at))),
    longestJob: jobs.length ? Math.max(...jobs.map((job) => seconds(job.started_at, job.completed_at))) : null,
    runnerSeconds: jobs.length ? jobs.reduce((sum, job) => sum + seconds(job.started_at, job.completed_at), 0) : null,
  };
}

async function sample(run, prs, get, coverage) {
  const response = await get(`actions/runs/${run.id}/jobs?filter=all&per_page=100`).catch(() => null);
  if (
    !response ||
    response.total_count !== response.jobs.length ||
    response.jobs.some((job) => job.run_attempt > run.run_attempt)
  ) {
    coverage.incomplete++;
    return null;
  }
  const jobs = executions(run, response.jobs);
  const row = measure(run, jobs, prs);
  async function log(job) {
    try {
      return await get(`actions/jobs/${job.id}/logs`);
    } catch {
      coverage.unavailableLogs++;
      return '';
    }
  }
  const select = jobs.find(
    (job) => job.name === 'Select checks' && job.run_attempt === 1 && job.conclusion === 'success',
  );
  if (row.workflow === 'ci' && select) row.scope = selector(await log(select));
  const candidates = jobs.filter((job) =>
    job.steps.some((step) => step.name.startsWith('Run gradle/actions/setup-gradle@') && step.conclusion === 'success'),
  );
  let sampled;
  if (candidates.length) {
    const job = candidates[run.id % candidates.length];
    sampled = await log(job);
    row.cache = { job: job.id, eligible: candidates.length, result: cacheResult(sampled) };
  }
  if (row.workflow === 'ci') {
    row.flakes = await classify(row.result === 'cancelled' ? [] : jobs, (job) => {
      if (job.id === row.cache?.job) return sampled;
      if (coverage.testLogs >= 75) {
        coverage.skippedLogs++;
        return '';
      }
      coverage.testLogs++;
      return log(job);
    });
  }
  return row;
}

export function assignScopes(rows, runs) {
  const key = (row) => `${row.event === 'pull_request_target' ? 'pull_request' : row.event}/${row.sha}`;
  const scopes = Map.groupBy(
    rows.filter((row) => row.workflow === 'ci'),
    key,
  );
  for (const row of rows) {
    const peers = scopes.get(key(row)) ?? [];
    if (row.scope) continue;
    const peer = peers.length === 1 ? peers[0] : null;
    const links = new Set();
    if (peer && row.event.startsWith('pull_request')) {
      for (const item of [row, peer]) {
        for (const link of runs.get(item.id)?.pull_requests ?? []) links.add(link.number);
        if (item.pr) links.add(item.pr);
      }
    }
    row.scope = links.size > 1 ? 'unknown' : (peer?.scope ?? 'unknown');
  }
}

export function summarize(rows) {
  const metrics = ['queue', 'execution', 'firstFailure', 'green', 'merge', 'runnerSeconds'];
  const groups = Map.groupBy(rows, (row) => `${row.created.slice(0, 10)} ${row.workflow} ${row.event} ${row.scope}`);
  return [...groups]
    .map(([group, items]) => ({
      group,
      runs: items.length,
      cancelled: items.filter((row) => row.result === 'cancelled').length,
      ...Object.fromEntries(
        metrics.map((metric) => {
          const eligible = items.filter((row) => row.result !== 'cancelled' || metric === 'runnerSeconds');
          return [metric, stats(eligible.map((row) => row[metric]))];
        }),
      ),
      runnerMinutes: items.some((row) => row.runnerSeconds !== null)
        ? Math.round(items.reduce((sum, row) => sum + (row.runnerSeconds ?? 0), 0) / 6) / 10
        : null,
      ...Object.fromEntries(
        ['hit', 'miss', 'unknown'].map((result) => [
          result,
          items.filter((row) => row.cache?.result === result).length,
        ]),
      ),
    }))
    .sort((a, b) => b.group.localeCompare(a.group));
}

export async function collect(get = github, now = new Date()) {
  const since = new Date(now.getTime() - 7 * day).toISOString();
  const coverage = {
    since,
    listed: 0,
    truncated: false,
    incomplete: 0,
    unavailableLogs: 0,
    rateLimited: false,
    testLogs: 0,
    skippedLogs: 0,
  };
  const runs = new Map();
  for (let page = 1; page <= 3; page++) {
    const response = await get(`actions/runs?per_page=100&page=${page}&status=completed&created=%3E%3D${since}`);
    coverage.listed += response.workflow_runs.length;
    for (const run of response.workflow_runs) {
      if (workflows.some((name) => run.path === `.github/workflows/${name}.yml`) && events.includes(run.event))
        runs.set(run.id, run);
    }
    coverage.truncated = coverage.listed < response.total_count;
    if (!coverage.truncated) break;
  }
  const prs = await get('pulls?state=closed&sort=updated&direction=desc&per_page=100');
  const rows = [];
  const pending = runs.values();
  async function readSample(path) {
    if (coverage.rateLimited) throw new RateLimited();
    try {
      return await get(path);
    } catch (error) {
      if (error instanceof RateLimited) coverage.rateLimited = true;
      throw error;
    }
  }
  async function worker() {
    for (const run of pending) {
      if (coverage.rateLimited) break;
      const row = await sample(run, prs, readSample, coverage);
      if (row) rows.push(row);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (coverage.rateLimited) coverage.incomplete = runs.size - rows.length;
  if (runs.size && !rows.length) throw coverage.rateLimited ? new RateLimited() : new Error('No complete job lists');
  rows.sort((a, b) => b.id - a.id);
  assignScopes(rows, runs);
  return {
    generated: now.toISOString(),
    sha: process.env.GITHUB_SHA,
    run: process.env.GITHUB_RUN_ID,
    attempt: process.env.GITHUB_RUN_ATTEMPT,
    coverage,
    summary: summarize(rows),
    flakes: flakeSummary(rows),
    rows,
  };
}

export function slowdowns(rows) {
  const lines = [
    '## PR slowdowns',
    '',
    'CI successes without reruns. Median seconds, previous ten → latest five. Queue uses each run’s p90 job wait.',
    '',
  ];
  for (const scope of ['docs', 'app', 'full']) {
    const sample = rows
      .filter(
        (r) =>
          r.workflow === 'ci' &&
          r.event === 'pull_request' &&
          r.scope === scope &&
          r.result === 'success' &&
          r.attempts === 1 &&
          [r.green, r.runnerSeconds, r.longestJob, r.jobQueue?.p90].every(Number.isFinite),
      )
      .sort((a, b) => b.created.localeCompare(a.created) || b.id - a.id);
    if (sample.length < 15) {
      lines.push(`- ${scope} · ${sample.length}/15 runs available`);
      continue;
    }
    const recent = sample.slice(0, 5);
    const baseline = sample.slice(5, 15);
    const median = (group, read) => stats(group.map(read)).p50;
    const pair = (read) => `${median(baseline, read)} → ${median(recent, read)}`;
    function trend(label, read, floor) {
      const previous = median(baseline, read);
      const limit = previous + Math.max(floor, previous / 4);
      const high = recent.filter((r) => read(r) >= limit);
      const text = `${label} ${pair(read)}`;
      return high.length >= 4 ? `**${text} · [${high.length}/5 up](${high[0].url})**` : text;
    }
    const work = trend('Runner', (r) => r.runnerSeconds, 60);
    const longest = trend('Longest job', (r) => r.longestJob, 15);
    lines.push(
      `- ${scope} · ${work} · ${longest} · Queue ${pair((r) => r.jobQueue.p90)} · Green ${pair((r) => r.green)}`,
    );
  }
  return [...lines, ''];
}

export function markdown({ generated, coverage, summary, rows, flakes }) {
  function cell({ p50, p90, n }, scale = 1) {
    const show = (value) => (scale === 1 ? value : (value / scale).toFixed(1));
    return n ? `${show(p50)}/${show(p90)} (${n})` : '—';
  }
  return [
    '# CI health',
    ...(coverage.rateLimited ? ['**GitHub rate limit reached. Collection stopped early.**', ''] : []),
    `${generated} · ${rows.length} runs from ${coverage.listed} completed workflows since ${coverage.since}.${coverage.truncated ? ' **Newest 300 only.**' : ''}`,
    `${coverage.incomplete} incomplete runs excluded · ${coverage.unavailableLogs} unavailable logs · ${coverage.skippedLogs} test logs over budget. [Definitions and retention](https://github.com/${repo}/blob/main/docs/ci-health.md)`,
    '',
    ...slowdowns(rows),
    ...flakeMarkdown(flakes),
    '## Workflow timing',
    '',
    'Seconds, p50/p90 (samples). Runner time in minutes, including cancelled work. Other timings exclude cancelled runs. Cache counts are sampled Gradle hits / misses / unknowns. A dash means no observations.',
    '',
    '| UTC day, workflow, event, scope | Runs (cancelled) | Queue | Execution | First failure | Green | PR merge | Runner min | Total min | Cache |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...summary.map(
      (s) =>
        `| ${s.group} | ${s.runs} (${s.cancelled}) | ${cell(s.queue)} | ${cell(s.execution)} | ${cell(s.firstFailure)} | ${cell(s.green)} | ${cell(s.merge)} | ${cell(s.runnerSeconds, 60)} | ${s.runnerMinutes ?? '—'} | ${s.hit}/${s.miss}/${s.unknown} |`,
    ),
    '',
    '## Longest successful waits',
    ...rows
      .filter((row) => row.green !== null)
      .sort((a, b) => b.green - a.green)
      .slice(0, 5)
      .map((row) => `- [${row.workflow} ${row.scope} · ${row.id}](${row.url}) · ${row.green}s to green`),
    '',
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  try {
    const report = await collect();
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'report.json'), JSON.stringify(report, null, 2));
    await writeFile(join(dir, 'report.md'), markdown(report));
  } catch (error) {
    console.error(
      error instanceof RateLimited
        ? 'GitHub rate limit reached before a report could be produced.'
        : 'CI health collection failed. Check GitHub API access, quota and output directory.',
    );
    process.exitCode = 1;
  }
}

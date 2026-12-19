import { readdirSync, readFileSync } from 'node:fs';

const browsers = new Map([
  ['An exported web page opens from disk in Chromium, Firefox and WebKit', 'export-opens'],
  ["A visitor's own textures show and stay on their device", 'own-textures'],
]);
const production = 'Release jar in a production client and dedicated server';
const commands = new Map([
  [production, '.github/retry-downloads.sh ./gradlew ":$LINE:productionTest"'],
  [
    'Build with all javac lints as errors and Gradle deprecations as errors',
    '.github/retry-downloads.sh ./gradlew ":$LINE:build"',
  ],
  ['Node tests', 'node --test '],
  ...[...browsers].map(([name, script]) => [name, `xvfb-run -a node web-dev/${script}.mjs `]),
]);
const setup =
  /^(Install headless browsers|Install virtual display and software Vulkan\/GL|Run (?:actions\/(?:setup-java|setup-node|checkout)|gradle\/actions\/setup-gradle)@.*)$/;
const infra =
  /Attempt \d+\/\d+ failed\. Reason: Server returned HTTP response code: (?:403|429|5\d\d) for URL:|Could not (?:GET|HEAD) 'https:|Failed to fetch https?:|browserType\.launch\b|Executable doesn't exist|Failed to launch|No browser launched/i;

// Only print unique static titles from the trusted checkout. A failed PR can write anything into a log.
function nodeTitles() {
  const titles = new Map();
  for (const dir of ['web-dev', 'desktop', 'open-look', '.github']) {
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.test.mjs'))) {
      const source = readFileSync(`${dir}/${file}`, 'utf8');
      for (const [, title] of source.matchAll(/^test\('([^'\n`|]{1,140})',/gm)) {
        titles.set(title, titles.has(title) ? null : `${dir}/${file} · ${title}`);
      }
    }
  }
  return titles;
}
const titles = nodeTitles();

function stepOutput(groups, step) {
  const command = commands.get(step.name);
  if (!command) return '';
  const browser = browsers.get(step.name);
  const matches = groups.filter(
    (group) =>
      group.startsWith(command) ||
      (browser && group.split(/\r?\n/, 1)[0] === `exec .github/browser-tests.sh web-dev/${browser}.mjs`),
  );
  if (matches.length !== 1) return '';
  return matches[0].split(/^\S+Z ##\[warning\]A download failed \(attempt /m).at(-1);
}

const paired = 'Test both releases in production clients and dedicated servers';

function observations(job, step, groups) {
  if (step.name !== paired) return [[job, step, stepOutput(groups, step)]];
  const pair = /^Minecraft (\d{1,2}\.\d{1,2}(?:\.\d{1,2})?) \+ (\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)$/.exec(job.name);
  const matches = groups.filter(
    (g) => g.split(/\r?\n/, 1)[0] === 'exec python3 .github/paired.py "$RUNNER_TEMP/litescape-sibling"',
  );
  if (!pair || pair[1] === pair[2] || matches.length !== 1) return [];
  const exits = [...matches[0].matchAll(/^\S+Z Minecraft ([\d.]+) exited (\d+)$/gm)];
  if (exits.length !== 2 || exits.some((m) => m[2] !== '0') !== (step.conclusion === 'failure')) return [];
  const lanes = new Map(pair.slice(1).map((v) => [v, []]));
  for (const [, at, version, text] of matches[0].matchAll(/^(\S+Z) \[([\d.]+)\] (.*)$/gm)) {
    lanes.get(version)?.push(`${at} ${text}`);
  }
  const results = [];
  for (const [version, lines] of lanes) {
    const status = exits.filter((m) => m[1] === version);
    if (status.length !== 1) return [];
    const conclusion = status[0][2] === '0' ? 'success' : 'failure';
    const section = lines
      .join('\n')
      .split(/^\S+Z ::warning::A download failed \(attempt /m)
      .at(-1);
    results.push([{ name: `Minecraft ${version}` }, { name: production, conclusion }, section]);
  }
  return results;
}

function tests(job, step, section) {
  const failed = step.conclusion === 'failure';
  const browser = browsers.get(step.name);
  if (job.name === 'Hosted web checks' && browser) {
    if (infra.test(section)) return [];
    const results = new Map();
    for (const [, mark, engine, detail] of section.matchAll(/^\S+Z ([✔✖]) (chromium|firefox|webkit):(.*)$/gm)) {
      const pass =
        mark === '✔' &&
        detail.startsWith(browser === 'own-textures' ? ' your own textures show' : ' the exported page');
      const fail = mark === '✖' && !detail;
      results.set(engine, !results.has(engine) && (failed ? fail : pass));
    }
    return [...results].filter(([, matches]) => matches).map(([engine]) => `web-dev/${browser}.mjs · ${engine}`);
  }
  if (job.name === 'Hosted web checks' && step.name === 'Node tests') {
    // Node prints failing tests again after the totals, including arbitrary error details.
    const [output] = section.split(/^\S+Z ℹ tests \d+$/m, 1);
    const results = new Map();
    for (const [, mark, title] of output.matchAll(/^\S+Z ([✔✖]) (.{1,140}) \([\d.]+ms\)$/gm)) {
      const id = titles.get(title);
      if (id) results.set(id, !results.has(id) && failed === (mark === '✖'));
    }
    return [...results].filter(([, matches]) => matches).map(([id]) => id);
  }
  if (/^Minecraft \d{1,2}\.\d{1,2}(?:\.\d{1,2})?$/.test(job.name) && step.name === production) {
    const assertion =
      section.includes('java.lang.AssertionError: Failed: ') &&
      section.includes('dev.ga16.litweb.test.EndToEndTest.check(');
    const timeout = section.includes(
      '[litweb test watchdog/ERROR]: The end-to-end test is still running after 10 minutes.',
    );
    const completed =
      /^\S+Z > Task :[\d.]+:productionClientTest$/m.test(section) && section.includes('Z BUILD SUCCESSFUL in ');
    if (failed ? (assertion || timeout) && !completed : completed && !assertion && !timeout)
      return [`EndToEndTest · ${job.name}`];
  }
  return [];
}

export async function classify(jobs, log) {
  const failures = [];
  const incidents = [];
  const byName = Map.groupBy(jobs, (job) => `${job.run_id}/${job.head_sha}/${job.name}`);
  for (const attempts of byName.values()) {
    const seen = new Set();
    const outcomes = [];
    for (const job of attempts.sort((a, b) => a.run_attempt - b.run_attempt)) {
      if (job.steps.some((s) => s.name.startsWith('Require the verified Mac result'))) continue;
      const failed = job.conclusion === 'failure';
      if (!failed && !(job.conclusion === 'success' && seen.size)) continue;
      const steps = job.steps.filter((s) => s.conclusion === job.conclusion);
      const setupFailed = failed && steps.length && steps.every((s) => setup.test(s.name));
      if (setupFailed && !seen.size) {
        incidents.push({ job: job.id, type: 'setup' });
        continue;
      }
      const text = await log(job);
      const groups = text.split(/^\S+Z ##\[group\]Run /m).slice(1);
      const failuresHere = new Set();
      const passesHere = new Set();
      let infrastructure = false;
      let unclassifiedTarget = false;
      for (const step of job.steps) {
        const error = step.conclusion === 'failure';
        if (!(error && failed) && !(step.conclusion === 'success' && seen.size)) continue;
        for (const [target, outcome, section] of observations(job, step, groups)) {
          const failedHere = outcome.conclusion === 'failure';
          if (failedHere && infra.test(section)) infrastructure = true;
          const ids = tests(target, outcome, section);
          if (step.name === paired && failedHere && !ids.length) unclassifiedTarget = true;
          for (const id of ids) {
            if (failedHere) failuresHere.add(id);
            else if (seen.has(id)) passesHere.add(id);
          }
        }
      }
      if (failed && (!failuresHere.size || unclassifiedTarget)) {
        const type = setupFailed ? 'setup' : infrastructure ? 'infrastructure' : 'unknown';
        incidents.push({ job: job.id, type });
      }
      for (const id of failuresHere) {
        seen.add(id);
        passesHere.delete(id);
      }
      const observation = { job: job.id, attempt: job.run_attempt };
      if (failuresHere.size) outcomes.push({ ...observation, ids: failuresHere, failed: true });
      if (passesHere.size) outcomes.push({ ...observation, ids: passesHere, failed: false });
    }
    for (const id of seen) {
      const first = outcomes.find((o) => o.failed && o.ids.has(id));
      const later = outcomes.filter((o) => o.attempt > first.attempt && o.ids.has(id));
      const pass = later.find((o) => !o.failed);
      failures.push({
        id,
        job: first.job,
        attempt: first.attempt,
        retried: later.length > 0,
        retries: later.map(({ job, attempt, failed }) => ({ job, attempt, failed })),
        pass: pass?.job ?? null,
        passAttempt: pass?.attempt ?? null,
      });
    }
  }
  return { failures, incidents };
}

export function flakeSummary(rows) {
  const runs = rows.filter((row) => row.flakes);
  const failures = runs.flatMap((row) => row.flakes.failures.map((f) => ({ ...f, url: row.url })));
  const incidents = runs.flatMap((row) => row.flakes.incidents);
  const count = (type) => incidents.filter((item) => item.type === type).length;
  const tests = [];
  for (const [id, items] of Map.groupBy(failures, (f) => f.id)) {
    const passed = items.filter((f) => f.pass);
    const retried = items.filter((f) => f.retried).length;
    const evidence = passed[0] ?? items[0];
    tests.push({
      id,
      failed: items.length,
      retried,
      passed: passed.length,
      rate: retried ? passed.length / retried : null,
      evidence,
    });
  }
  tests.sort((a, b) => b.passed - a.passed || b.failed - a.failed || a.id.localeCompare(b.id));
  return {
    runs: runs.length,
    cancelled: runs.filter((row) => row.result === 'cancelled').length,
    setup: count('setup'),
    infra: count('infrastructure'),
    unknown: count('unknown'),
    tests,
  };
}

export function flakeMarkdown(summary) {
  const { runs, cancelled, setup, infra, unknown, tests } = summary;
  const lines = [
    '## Test failures and reruns',
    '',
    `${runs} CI runs · ${cancelled} cancelled · Failed jobs by cause — setup ${setup}, infrastructure ${infra}, other or unknown ${unknown}.`,
    'Each failure counts once per test and run. Rates use only failures with a later observed result for the same test in that run. Full evidence is in report.json.',
    '',
  ];
  if (!tests.length) return [...lines, 'No identifiable test failures in this sample.', ''];
  if (tests.length > 15) lines.push(`Showing 15 of ${tests.length} tests. See report.json for the full list.`, '');
  return [
    ...lines,
    '| Test | Failed runs | Passed on rerun / retried | Rate | Example |',
    '|---|---:|---:|---:|---|',
    ...tests.slice(0, 15).map(({ id, failed, passed, retried, rate, evidence: e }) => {
      const fail = `[fail](${e.url}/job/${e.job})`;
      const pass = e.pass ? ` → [pass](${e.url}/job/${e.pass})` : '';
      return `| \`${id}\` | ${failed} | ${passed}/${retried} | ${rate === null ? '—' : `${Math.round(rate * 100)}%`} | ${fail}${pass} |`;
    }),
    '',
  ];
}

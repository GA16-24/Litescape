import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fixture } from './fixtures.mjs';
import { measure, report, schedule } from './report.mjs';

const mode = process.argv[2] ?? 'smoke';
assert(['full', 'smoke', 'hostile'].includes(mode), 'Use smoke or full');
const output = 'build/farm-results';
mkdirSync(output, { recursive: true });
rmSync(join(output, 'summary.md'), { force: true });
const properties = `server-ip=127.0.0.1
server-port=0
pause-when-empty-seconds=0
level-type=minecraft:flat
generator-settings={"layers":[{"block":"minecraft:air","height":1}],"biome":"minecraft:plains"}
difficulty=easy
simulation-distance=10
view-distance=10
`;

function run({ plan, job }, simulate) {
  const dir = mkdtempSync('build/farm-');
  try {
    writeFileSync(join(dir, 'server.properties'), `${properties}level-seed=${plan.seed}\n`);
    writeFileSync(join(dir, 'trial.json'), JSON.stringify(plan));
    if (simulate) {
      mkdirSync(join(dir, 'litweb-farm'));
      writeFileSync(join(dir, 'litweb-farm/job.json'), JSON.stringify(job));
    }
    execFileSync(
      '.github/retry-downloads.sh',
      [
        './gradlew',
        ':26.3:productionServerTest',
        '--configure-on-demand',
        '--no-configuration-cache',
        '--init-script',
        '.github/ci.init.gradle',
        '--warning-mode=fail',
        '-Ptest_minecraft=26.3',
        `-PfarmTrial=${basename(dir)}`,
        ...(simulate ? ['-PsimulateFarm'] : []),
      ],
      { stdio: 'inherit' },
    );
    return JSON.parse(readFileSync(join(dir, 'result.json')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const full = mode === 'full';
const results = [];
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const environment = {
  revision,
  mode,
  properties,
  versions: ['gradle.properties', 'versions/26.3/gradle.properties'].flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((s) => /^(mod_version|minecraft_version|loader_version|test\.26\.3)=/.test(s)),
  ),
};
const save = () => writeFileSync(join(output, 'results.json'), JSON.stringify({ environment, results }, null, 2));
save();
for (const [scenario, seed] of mode === 'hostile' ? [['hostile', Number(process.argv[3])]] : schedule(full)) {
  const input = fixture(scenario, seed);
  const result = { scenario, seed, farm: run(input, true) };
  results.push(result);
  save();
  result.normal = run(input, false);
  save();
}
if (mode === 'hostile') {
  assert.equal(measure(results[0]).status, 'Spawning observed');
  process.exit(0);
}
const { markdown, failed } = report(results, full);
process.stdout.write(markdown);
writeFileSync(join(output, 'summary.md'), markdown);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
if (failed) process.exitCode = 1;

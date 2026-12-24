import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fixture } from './fixtures.mjs';

const output = 'build/farm-results';
mkdirSync(output, { recursive: true });
function run({ plan, job }, simulate) {
  const dir = mkdtempSync('build/farm-');
  try {
    writeFileSync(
      join(dir, 'server.properties'),
      `server-ip=127.0.0.1
server-port=0
pause-when-empty-seconds=0
level-type=minecraft:flat
generator-settings={"layers":[{"block":"minecraft:air","height":1}],"biome":"minecraft:plains"}
level-seed=${plan.seed}
difficulty=easy
simulation-distance=10
view-distance=10
`,
    );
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
        `-PfarmTrial=${basename(dir)}`,
        ...(simulate ? ['-PsimulateFarm'] : []),
      ],
      { stdio: 'inherit' },
    );
    const result = JSON.parse(readFileSync(join(dir, 'result.json')));
    assert.equal(result.ticks, plan.ticks);
    if (simulate) {
      assert.equal(result.state, 'done');
      assert.equal(result.id, plan.id);
    }
    return { ...result, incrementalMspt: result.msTick - result.msBase };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const scenario = process.argv[2] ?? 'redstone';
const seed = Number(process.argv[3] ?? 665);
assert(Number.isSafeInteger(seed));
const input = fixture(scenario, seed);
const farm = run(input, true);
const normal = run(input, false);
const results = { scenario, seed, farm, normal };
writeFileSync(join(output, `${scenario}-${seed}.json`), JSON.stringify(results, null, 2));
process.stdout.write(`${JSON.stringify(results)}\n`);
if (scenario === 'redstone') {
  assert.deepEqual(normal.items, { 'minecraft:pumpkin': 1 });
  assert.deepEqual(
    farm.items.map(([id, , n]) => [id, n]),
    Object.entries(normal.items),
  );
}

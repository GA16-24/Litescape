import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('the hosted browser step waits for both displays and propagates either failure through the log formatter', () => {
  const dir = mkdtempSync(join(tmpdir(), 'browser-workers-'));
  const script = fileURLToPath(new URL('./browser-tests.sh', import.meta.url));
  try {
    const mock = `#!/bin/bash
printf '%s\\n' "$*"
if [[ -z "$FAIL" ]]; then
  printf '%s\\n' "$LONG" "$LONG" "$LONG" "$LONG"
  if [[ "$1" = -a ]]; then printf '✔ firefox: ready'; else printf '✔ webkit: ready'; fi
fi
if [[ "$1" = -a ]]; then sleep 0.05; fi
if [[ "$1" = "$FAIL" || "$FAIL" = both ]]; then exit 17; fi
`;
    writeFileSync(join(dir, 'xvfb-run'), mock, { mode: 0o700 });
    const LONG = 'x'.repeat(16384);
    for (const FAIL of ['', '-a', '-n', 'both']) {
      const result = spawnSync('bash', [script, 'web-dev/export-opens.mjs'], {
        env: { PATH: `${dir}:${process.env.PATH}`, FAIL, LONG },
        encoding: 'utf8',
        timeout: 5000,
      });
      assert.equal(result.status, FAIL ? 17 : 0, result.stderr);
      const expected = [
        '[chromium+webkit] -n 90 node web-dev/export-opens.mjs chromium webkit',
        '[firefox] -a node web-dev/export-opens.mjs firefox',
      ];
      if (!FAIL) {
        expected.push('✔ firefox: ready', '✔ webkit: ready');
        for (const worker of ['chromium+webkit', 'firefox']) expected.push(...Array(4).fill(`[${worker}] ${LONG}`));
      }
      assert.deepEqual(result.stdout.split('\n').sort(), ['', ...expected].sort());
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

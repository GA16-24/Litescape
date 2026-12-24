import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('only a verified current desktop result can replace hosted macOS on a PR', () => {
  execFileSync('python3', ['-B', fileURLToPath(new URL('./test_desktop.py', import.meta.url))]);
});

const workflow = readFileSync(new URL('./workflows/desktop.yml', import.meta.url), 'utf8');

test('missing output, a skipped or failed verifier and every rerun select the hosted Mac', () => {
  const mac = workflow.split('  hosted-mac:')[1].split('  publish:')[0];
  const condition = mac.split('if: >-')[1].split('strategy:')[0].trim().replace(/\s+/g, ' ');
  assert.equal(
    condition,
    "!cancelled() && github.event_name == 'pull_request' && needs.mod.result == 'success' && " +
      "(github.run_attempt != '1' || needs.desktop-result.result != 'success' || needs.desktop-result.outputs.verified != 'true')",
  );
  assert.match(mac, /needs: \[mod, desktop-result\]/);
  assert.match(mac, /os: \[macos-26\]/);
  assert.match(mac, /steps: \*package/);
});

test('only PRs split macOS from the hosted release matrix', () => {
  const build = workflow.split('  build:')[1].split('  desktop-result:')[0];
  const [, pr, tags] = build.match(/fromJSON\(github.event_name == 'pull_request' && '([^']+)' \|\| '([^']+)'\)/);
  const platforms = ['windows-2025', 'windows-11-arm', 'ubuntu-24.04'];
  assert.deepEqual(JSON.parse(pr), platforms);
  assert.deepEqual(JSON.parse(tags), ['macos-26', ...platforms]);
  assert.match(build, /needs: mod\n/);
  assert.match(build, /steps: &package/);
  assert.match(build, /node \.\.\/web-dev\/app-starts\.mjs/);
  assert.match(workflow.split('  publish:')[1], /needs: build\s+if: startsWith\(github.ref, 'refs\/tags\/'\)/);
});

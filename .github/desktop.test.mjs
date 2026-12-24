import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('only a verified current desktop result can replace hosted macOS on a PR', () => {
  execFileSync('python3', ['-B', fileURLToPath(new URL('./test_desktop.py', import.meta.url))]);
});

const workflow = readFileSync(new URL('./workflows/desktop.yml', import.meta.url), 'utf8');

test('release receipts bind the current tag pair, run, archive, mod and extracted DMG', () => {
  execFileSync('python3', ['-B', fileURLToPath(new URL('./desktop-import/test_release.py', import.meta.url))]);
});

test('PR and release receipts are disjoint and every rerun selects a hosted Mac', () => {
  const mac = workflow.split('  hosted-mac:')[1].split('  release-check:')[0];
  const condition = mac.split('if: >-')[1].split('strategy:')[0].trim().replace(/\s+/g, ' ');
  assert.equal(
    condition,
    "!cancelled() && needs.mod.result == 'success' && (github.run_attempt != '1' || " +
      "(github.event_name == 'pull_request' && (needs.desktop-result.result != 'success' || needs.desktop-result.outputs.verified != 'true')) || " +
      "(github.event_name != 'pull_request' && (needs.mac-import.result != 'success' || !needs.mac-import.outputs.digest || !needs.mac-import.outputs.receipt || !needs.mac-import.outputs.uploaded)))",
  );
  assert.match(mac, /needs: \[mod, desktop-result, mac-import\]/);
  assert.match(mac, /os: \[macos-26\]/);
  assert.match(mac, /steps: \*package/);
});

test('Windows and Linux stay hosted, rehearsal and PRs cannot publish', () => {
  const build = workflow.split('  build:')[1].split('  desktop-result:')[0];
  assert.match(build, /os: \[windows-2025, windows-11-arm, ubuntu-24.04\]/);
  assert.match(build, /needs: mod\n/);
  assert.match(build, /steps: &package/);
  assert.match(build, /node \.\.\/web-dev\/app-starts\.mjs/);
  const [before, publish] = workflow.split('  publish:');
  assert.doesNotMatch(before.split('jobs:')[1], /contents: write|TAP_TOKEN|gh release/);
  assert.match(before, /needs: \[mod, build, mac-import, hosted-mac\]/);
  assert.match(publish, /needs: \[mod, mac-import, release-check\]/);
  assert.match(before, /No current Mac build. Re-run all jobs/);
  assert.match(publish, /PHASE: publish/);
  assert.match(publish, /artifact-ids: .+needs.mod.outputs.artifact/);
  assert.match(publish, /github.event_name == 'push' && startsWith\(github.ref, 'refs\/tags\/desktop-v'\)/);
  assert.match(publish, /needs.release-check.result == 'success'/);
  assert.doesNotMatch(publish, /pattern:|incoming-mac|mac-ticket/);
  assert.match(publish, /needs.release-check.outputs.digest/);
});

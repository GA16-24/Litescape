import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('automatic browser runs and receipts require the same live owner push', () => {
  execFileSync('python3', ['-B', fileURLToPath(new URL('./mac/test_controller.py', import.meta.url))]);
});

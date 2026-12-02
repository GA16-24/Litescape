import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('every copy of logo.svg is the desktop app’s', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const logo = read('desktop/logo.svg');
  for (const f of ['src/client/resources/web/logo.svg', 'website/public/assets/logo.svg'])
    assert.equal(read(f), logo, `${f} differs from desktop/logo.svg`);
});

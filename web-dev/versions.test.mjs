import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseOf } from '../src/client/resources/web/versions.js';

test("a file's data version names the Minecraft release it was saved in", () => {
  assert.equal(releaseOf(3465), '1.20.1');
  assert.equal(releaseOf(4189), '1.21.4');
  // anything that isn't a version from 1.13 on says nothing
  for (const v of [undefined, null, 0, -5, 1343, NaN, {}]) assert.ok(!releaseOf(v), String(v));
});

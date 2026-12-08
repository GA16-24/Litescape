// node --test web-dev/glow.test.mjs — in the game's model, a lit redstone torch's glow is an inside-out box round its head,
// one texel of red on each wall. Only back-face culling, as the game does, keeps its near walls from covering the head.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('the block materials cull back faces, as the game draws blocks', () => {
  const block = read('../src/client/resources/web/app.js').match(/const materials = \[([\s\S]*?)\n\];/)[1];
  const [solid, translucent] = block.split('withHighlight(').slice(1);
  for (const m of [solid, translucent]) assert.doesNotMatch(m, /side:/, m);
});

// node --test web-dev/glow.test.mjs — in the game's model, a lit redstone torch's glow is an inside-out box round its head,
// one texel of red on each wall. Only back-face culling, as the game does, keeps its near walls from covering the head.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import * as THREE from '../src/client/resources/web/vendor/three.module.min.js';

test('solid and translucent blocks cull back faces, while ghosts draw both sides', () => {
  const app = readFileSync(new URL('../src/client/resources/web/app.js', import.meta.url), 'utf8');
  const setup = app.match(/function withHighlight\(.*?const materials = \[.*?\n\];/s);
  assert.ok(setup, 'could not find the block material setup in app.js');
  const [solid, translucent, ghost] = runInNewContext(`${setup[0]}\nmaterials`, { THREE });
  assert.equal(solid.side, THREE.FrontSide, 'solid');
  assert.equal(translucent.side, THREE.FrontSide, 'translucent');
  assert.equal(ghost.side, THREE.DoubleSide, 'ghost');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { Iris } from '../src/client/resources/web/iris.js';

const terrain = { vs: 'out vec2 texCoord;', fs: 'original fragment shader' };
const pack = { programs: { gbuffers_terrain: terrain } };

// Exercise real pack selection and teardown without requiring a GPU or distributing third-party GLSL.
function viewer(fail = () => false) {
  const program = () => ({ vaos: new Map() });
  return Object.assign(Object.create(Iris.prototype), {
    maxDraw: 4,
    gl: { deleteProgram() {}, deleteVertexArray() {} },
    fallback: program(),
    overlay: program(),
    copy: program(),
    freeTargets() {},
    texture2D() {},
    start: (name, vs, fs) => ({ name, vs, fs }),
    done: () => true,
    finish(job) {
      if (fail(job)) throw new Error('link failed');
      return { ...job, ...program() };
    },
  });
}

function audited(t) {
  t.mock.method(crypto.subtle, 'digest', async (algorithm, bytes) => {
    assert.equal(algorithm, 'SHA-256');
    assert.equal(new TextDecoder().decode(bytes), `${terrain.vs}\0${terrain.fs}`);
    return Buffer.from('ee56852313d3b76085f005afe32e7dc81a7516f4f35976b58086245822ec07e1', 'hex');
  });
}

test('only the audited terrain program pair can seed depth, including after changing packs', async (t) => {
  const iris = viewer();
  await iris.setPack(pack);
  assert.equal(iris.opaqueDepth, null);
  assert.equal(iris.terrain.vs, terrain.vs);
  audited(t);
  await iris.setPack(pack);
  assert.match(iris.opaqueDepth.vs, /invariant gl_Position/);
  assert.equal(iris.opaqueDepth.vs, iris.terrain.vs);
  assert.equal(iris.opaqueDepth.stage, iris.terrain.stage);
  assert.equal(iris.terrain.fs, terrain.fs);
  for (const props of [
    { 'blend.gbuffers_terrain': 'SRC_ALPHA ONE_MINUS_SRC_ALPHA ONE ZERO' },
    { 'texture.gbuffers.tex': 'override' },
    { 'texture.any.tex': 'override' },
    { 'customTexture.gtexture': 'override' },
  ]) {
    await iris.setPack({ ...pack, props });
    assert.equal(iris.opaqueDepth, null);
    assert.equal(iris.terrain.vs, terrain.vs);
  }
  await iris.setPack(pack);
  assert.ok(iris.opaqueDepth);
});

test('an optional link failure leaves the pack rendering without a depth prepass', async (t) => {
  audited(t);
  for (const fail of [
    (job) => job.name === 'depthOnly',
    (job) => job.name === 'gbuffers_terrain' && job.vs !== terrain.vs,
  ]) {
    const iris = viewer(fail);
    assert.ok(await iris.setPack(pack));
    assert.deepEqual(iris.errors, []);
    assert.equal(iris.opaqueDepth, null);
    assert.equal(iris.terrain.name, 'gbuffers_terrain');
    assert.equal(iris.terrain.fs, terrain.fs);
  }
});

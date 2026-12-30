import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { launchPackaged } from './packaged-check.mjs';
import { app } from './stub-electron.mjs';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
// Registration happens before readiness. Keep windows, game discovery and updates stopped.
app.whenReady = () => new Promise(() => {});
process.resourcesPath = import.meta.dirname;

const recorder = { launch: ({ args }) => args };
const checkArgs = (...files) => launchPackaged(recorder, 'app', 'profile', files);

for (const [name, packaged, args, expected] of [
  ['packaged check with a file', true, checkArgs('cottage.litematic'), []],
  ['packaged check restart', true, checkArgs(), []],
  ['ordinary packaged launch', true, [], ['litescape']],
  ['custom user profile alone', true, ['--user-data-dir=profile'], ['litescape']],
  ['similar argument', true, ['--litescape-no-protocol-registration-extra'], ['litescape']],
  ['development launch', false, [], []],
]) {
  test(`default protocol registration on ${name}`, async () => {
    app.isPackaged = packaged;
    process.argv = [process.execPath, ...args];
    const calls = [];
    app.setAsDefaultProtocolClient = (scheme) => calls.push(scheme);
    await import(`./main.js?${encodeURIComponent(name)}`);
    assert.deepEqual(calls, expected);
  });
}

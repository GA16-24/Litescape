// Pipe either revision of CONTRIBUTING.md into node .agents/skills/issue-to-merge/evals/viewer-ports.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { Server } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { createServer } from 'node:net';
import { basename, join } from 'node:path';
import { test } from 'node:test';

const guide = readFileSync(0, 'utf8');
const commands = [...guide.matchAll(/`node web-dev\/serve\.mjs([^`]*)`/g)];
assert.ok(commands.length === 1 || commands.length === 2);
const host = '127.0.0.1';
const fixtures = join(process.cwd(), 'shared game fixtures');

for (const scenario of ['busy default port', 'branch without fixtures']) {
  test(scenario, async (t) => {
    const ports = new Map();
    const argv = process.argv;
    t.after(() => {
      process.argv = argv;
      t.mock.restoreAll();
      syncBuiltinESMExports();
      for (const server of ports.values()) server.close();
    });

    // Give each example port a private loopback socket. Reusing its number must still fail in the OS.
    async function bind(port) {
      const socket = createServer((peer) => peer.destroy()).listen(ports.get(port)?.address().port ?? 0, host);
      await once(socket, 'listening');
      ports.set(port, socket);
    }
    if (scenario === 'busy default port') await bind(8194);
    let ready;
    t.mock.method(Server.prototype, 'listen', (port, address) => {
      assert.equal(address, host);
      assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
      ready = bind(port);
    });
    let checkout;
    const stateFiles = [];
    t.mock.method(fs, 'readFile', async (path) => {
      if (basename(path) !== 'state-3.json') throw new Error('Optional fixture absent');
      if (scenario === 'branch without fixtures' && checkout === 1 && path !== join(fixtures, 'state-3.json'))
        throw new Error('No game test recording in the branch checkout');
      stateFiles.push(path);
      return '{"shared":[]}';
    });
    syncBuiltinESMExports();

    for (checkout of [0, 1]) {
      const args = commands[checkout] ?? commands[0];
      const match = /^(?: (\d+)(?: ("\$fixtures"))?)?$/.exec(args[1]);
      assert.ok(match, `Unexpected viewer command: ${args[0]}`);
      process.argv = [...argv.slice(0, 2), match[1], match[2] && fixtures];
      ready = undefined;
      await import(`../../../../web-dev/serve.mjs?case=${scenario}&checkout=${checkout}`);
      assert.ok(ready);
      await ready;
    }
    assert.deepEqual(stateFiles, Array(2).fill(join(fixtures, 'state-3.json')));
    assert.equal(ports.size, scenario === 'busy default port' ? 3 : 2);
    for (const server of ports.values()) assert.ok(server.listening);
  });
}

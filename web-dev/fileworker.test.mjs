import assert from 'node:assert/strict';
import { test } from 'node:test';

// fileworker.js as the page runs it, with the site answering `res`; what it posts back.
let fetched;
let posted;
globalThis.self = {};
globalThis.postMessage = (m) => posted.push(m);
await import('../src/client/resources/web/fileworker.js');

async function open(res) {
  posted = [];
  globalThis.fetch = async (...args) => {
    fetched = args;
    return res();
  };
  await self.onmessage({ data: { id: 'x', source: 'https://example.com/s/1/file' } });
  return posted;
}
const answer = (status, body, headers) => () => new Response(body, { status, headers });
const error = async (res) => (await open(res)).at(-1).error;

test("a file named by its page comes from that page's own site", async () => {
  await open(answer(404));
  assert.equal(fetched[1].mode, 'same-origin');
});

test('a file that cannot be had says why', async () => {
  const offline = "Couldn't download this build. Check your connection and try again.";
  const large = 'This file is too large to open';
  assert.equal(await error(answer(404)), "This build doesn't exist. Check that the link is complete.");
  assert.equal(await error(answer(410)), 'This build was removed');
  assert.equal(await error(answer(413)), large);
  assert.equal(await error(answer(500)), offline);
  assert.equal(await error(() => Promise.reject(new TypeError('Failed to fetch'))), offline);
  assert.equal(await error(answer(200, 'x', { 'Content-Length': String(2 ** 27) })), large);
  assert.match(await error(answer(200, 'not a schematic')), /damaged/);
});

test('a download with no length stops at the limit', async () => {
  let sent = 0;
  const pull = (c) => {
    sent++;
    c.enqueue(new Uint8Array(2 ** 24));
  };
  assert.equal(await error(() => new Response(new ReadableStream({ pull }))), 'This file is too large to open');
  assert.ok(sent < 10, String(sent));
});

test('a download says how far it is', async () => {
  const { length } = 'not a schematic';
  const posts = await open(answer(200, 'not a schematic', { 'Content-Length': String(length) }));
  assert.deepEqual(
    posts.map((p) => p.progress),
    [0, 1, 1, undefined],
  );
});

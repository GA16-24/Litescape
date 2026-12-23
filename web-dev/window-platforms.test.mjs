import { after, mock, suite } from 'node:test';

// Node runs desktop/windows.test.mjs on the host platform in a separate process.
const platform = process.platform === 'darwin' ? 'linux' : 'darwin';
suite(`desktop window controls on ${platform}`, async () => {
  mock.property(process, 'platform', platform);
  after(() => mock.restoreAll());
  await import('../desktop/windows.test.mjs');
});

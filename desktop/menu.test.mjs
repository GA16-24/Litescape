// Run with: node --test desktop/menu.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { viewMenu } from './menu.js';

test('macOS keeps the stock View menu', () => {
  assert.deepEqual(viewMenu('darwin'), { role: 'viewMenu' });
});

for (const platform of ['win32', 'linux']) {
  test(`${platform}: Ctrl+= and the numpad keys zoom, with no extra visible items`, () => {
    const { role, submenu } = viewMenu(platform);
    assert.equal(role, 'viewMenu');
    const shown = submenu.filter((item) => item.visible !== false);
    // The same items, in the same order, as Electron's default View menu.
    assert.deepEqual(
      shown.map((item) => item.role ?? item.type),
      [
        'reload',
        'forceReload',
        'toggleDevTools',
        'separator',
        'resetZoom',
        'zoomIn',
        'zoomOut',
        'separator',
        'togglefullscreen',
      ],
    );
    // Shown items keep Electron's default shortcuts: Zoom In still answers CmdOrCtrl+Plus (Ctrl+Shift+=).
    assert.ok(shown.every((item) => item.accelerator === undefined));
    assert.deepEqual(
      submenu.filter((item) => item.visible === false),
      [
        { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false },
        { role: 'zoomIn', accelerator: 'CommandOrControl+numadd', visible: false },
        { role: 'zoomOut', accelerator: 'CommandOrControl+numsub', visible: false },
      ],
    );
  });
}

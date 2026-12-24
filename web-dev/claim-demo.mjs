import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

// Both frames load the mod's own viewer and contact their respective Minecraft clients directly.
export async function claimDemo(players, id, dir) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const viewport = { width: 1440, height: 640 };
    const page = await browser.newPage({ viewport, locale: 'en-US', recordVideo: { dir, size: viewport } });
    await page.route('**/claim-demo', (route) => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.goto(`${players[0].origin}/claim-demo`);
    await page.setContent(`<style>
      body {margin:0;display:flex;background:#162334;color:white;font:600 19px/48px system-ui}
      section {width:50%;text-align:center} iframe {width:100%;height:592px;display:block;border:none}
      </style>${players.map((p) => `<section>${p.name}<iframe src="${p.origin}/#/shared/${id}"></iframe></section>`).join('')}`);
    const [left, right] = players.map((_, i) => page.locator('iframe').nth(i).contentFrame());
    const stone = (frame) => frame.locator('.mat-row:has([data-tick="block|minecraft:stone"])');
    for (const frame of [left, right]) {
      await frame.locator('#toggle-inspector').click();
      await stone(frame).getByRole('button', { name: 'Claim Stone', exact: true }).waitFor();
      await frame.locator('#jump-mats').click();
    }
    await delay(1200);
    await stone(left).locator('[data-claim]').click();
    await stone(right).getByText(`${players[0].name} is collecting this`).waitFor();
    assert.equal(await stone(right).locator('[data-claim]').count(), 0);
    await stone(left).locator('[data-tick]').check();
    await delay(1800);
    assert.equal(await stone(right).locator('[data-tick]').isChecked(), false);
    await stone(left).getByRole('button', { name: 'Release Stone' }).click();
    await stone(right).locator('[data-claim]').waitFor();
    await delay(1200);
    await stone(right).locator('[data-claim]').click();
    await stone(left).getByText(`${players[1].name} is collecting this`).waitFor();
    await delay(1800);
    await stone(right).getByRole('button', { name: 'Release Stone' }).click();
    await stone(left).locator('[data-claim]').waitFor();
    await delay(1000);
    await page.close();
  } finally {
    await browser.close();
  }
}

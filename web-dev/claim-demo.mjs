import assert from 'node:assert/strict';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

// Record each viewer in its own top-level browser context, as on two players' computers.
export async function claimDemo(players, id, dir) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const viewport = { width: 720, height: 592 };
    const views = await Promise.all(
      players.map(async (player) => {
        const page = await browser.newPage({ viewport, locale: 'en-US', recordVideo: { dir, size: viewport } });
        page.on('pageerror', (error) => console.error(player.name, error.message));
        page.on('response', (r) => {
          if (r.status() >= 400) console.error(player.name, new URL(r.url()).pathname, r.status());
        });
        await page.goto(`${player.origin}/#/shared/${id}`);
        return page;
      }),
    );
    const [left, right] = views;
    const stone = (frame) => frame.locator('.mat-row:has([data-tick="block|minecraft:stone"])');
    for (const frame of views) {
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
    await stone(right).locator('[data-claim]').press('Space');
    await stone(left).getByText(`${players[1].name} is collecting this`).waitFor();
    const action = stone(right).locator('[data-claim]');
    await stone(right).getByRole('button', { name: 'Release Stone' }).waitFor();
    assert(await action.evaluate((button) => button.matches(':focus')), 'Claim keeps keyboard focus');
    await delay(1800);
    await right.keyboard.press('Enter');
    await stone(left).locator('[data-claim]').waitFor();
    await stone(right).getByRole('button', { name: 'Claim Stone' }).waitFor();
    assert(await action.evaluate((button) => button.matches(':focus')), 'Release keeps keyboard focus');
    await delay(1000);
    await Promise.all(views.map((page) => page.close()));
    for (const [i, page] of views.entries()) {
      await page.video().saveAs(join(dir, `${players[i].name}.webm`));
      await page.video().delete();
    }
  } finally {
    await browser.close();
  }
}

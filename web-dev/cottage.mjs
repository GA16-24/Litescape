import assert from 'node:assert/strict';

// Sample the middle of the fitted cottage, away from the toolbar, cube and inspector.
// Count detail on both sides of the roof and walls. The grid has very little contrast.
export async function cottage(page, style = '') {
  const clip = await page.locator('#stage').evaluate((stage) => {
    const { x, y, width, height } = stage.getBoundingClientRect();
    const visible = width - Number.parseFloat(stage.style.getPropertyValue('--inset'));
    const size = Math.min(visible, height) * 0.4;
    return { x: x + (visible - size) / 2, y: y + (height - size) / 2, width: size, height: size };
  });
  // The overlay can disappear before the first WebGL frame reaches the screen on software renderers.
  // Sample negative controls just once, after the unmodified scene has passed.
  const deadline = performance.now() + 5000;
  for (;;) {
    const detail = await sample(page, clip, style);
    if (detail.every(({ filled, edges }) => filled > 1500 && edges > 100)) {
      return { x: clip.x + clip.width / 2, y: clip.y + clip.height / 2 };
    }
    if (style || performance.now() >= deadline) {
      assert.fail(`Missing cottage detail in one or more quadrants: ${JSON.stringify(detail)}`);
    }
    await page.waitForTimeout(100);
  }
}

async function sample(page, clip, style) {
  const shot = await page.screenshot({ clip, style, scale: 'css' });
  return page.evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = canvas.height = 160;
    ctx.drawImage(img, 0, 0, 160, 160);
    const px = ctx.getImageData(0, 0, 160, 160).data;
    ctx.fillStyle = getComputedStyle(document.getElementById('stage')).backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    const bg = ctx.getImageData(0, 0, 1, 1).data;
    const counts = Array.from({ length: 4 }, () => ({ filled: 0, edges: 0 }));
    for (let y = 0; y < 160; y++)
      for (let x = 2; x < 160; x++) {
        // Don't count the cut edge of a half-missing scene as texture.
        if (Math.abs(x - 80) < 5) continue;
        const i = (y * 160 + x) * 4;
        const part = counts[(y >= 80 ? 2 : 0) + (x >= 80 ? 1 : 0)];
        if (Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 90) part.filled++;
        const diff = Math.abs(px[i] - px[i - 8]) + Math.abs(px[i + 1] - px[i - 7]) + Math.abs(px[i + 2] - px[i - 6]);
        if (diff > 90) part.edges++;
      }
    return counts;
  }, shot.toString('base64'));
}

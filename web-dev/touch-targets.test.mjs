// A finger needs a 24×24 CSS px target (WCAG 2.2 target size). A control whose CSS sets a smaller width or
// height must get an invisible hit area in style.css's (pointer: coarse) block.
// shortcut: reads declared sizes only, so a control that is small because of its text and padding isn't caught;
// measuring layout needs a browser, which these tests don't have.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f) => readFileSync(new URL(`../src/client/resources/web/${f}`, import.meta.url), 'utf8');
const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
const touch = css.match(/@media \(pointer: coarse\) \{([\s\S]*?)\n\}/)?.[1] ?? '';

// classes on elements a finger presses
const controls = new Set();
for (const m of (read('app.js') + read('index.html')).matchAll(/<(?:button|summary|a|select)\b[^>]*?class="([^"]*)"/g))
  for (const c of m[1].replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) controls.add(c);

test('controls under 24×24 get a hit area on touch screens', () => {
  const missing = new Set();
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (![...body.matchAll(/(?:^|;)\s*(?:min-)?(?:width|height):\s*(\d+(?:\.\d+)?)px/g)].some((m) => +m[1] < 24))
      continue;
    for (const s of sel.split(',')) {
      const cls = s.trim().match(/^(?:button)?\.([\w-]+)$/)?.[1];
      if (cls && controls.has(cls) && !new RegExp(`\\.${cls}::before`).test(touch)) missing.add(cls);
    }
  }
  assert.deepEqual([...missing], [], 'add these to the ::before hit areas in the (pointer: coarse) block of style.css');
});

test('range sliders are at least 24px across on touch screens', () => {
  assert.match(touch, /input\[type="range"\]\s*\{[^}]*min-width:\s*24px[^}]*min-height:\s*24px/);
});

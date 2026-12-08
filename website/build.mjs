// Builds public/demo/: the real viewer from src/client/resources/web, plus the open look's textures for it to draw with;
// and public/view/, a page of that viewer for visitors' own schematic files (files.js).
// Run before `wrangler pages deploy` (the website workflow does).
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
rmSync(at('public/demo'), { recursive: true, force: true });
cpSync(at('../src/client/resources/web'), at('public/demo'), { recursive: true });
execFileSync(process.execPath, [at('../open-look/build.mjs'), at('public/demo/tex')], { stdio: 'inherit' });
mkdirSync(at('public/view'), { recursive: true });
const head = '<head>\n  <base href="/demo/">\n  <meta name="litescape-files" content="">';
const page = readFileSync(at('public/demo/index.html'), 'utf8').replace('<head>', head);
writeFileSync(at('public/view/index.html'), page.replace('<title>Litescape', '<title>Open a schematic · Litescape'));

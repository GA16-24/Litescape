// Builds public/demo/: the real viewer from src/client/resources/web, plus the open look's textures for it to draw with.
// Run before `wrangler pages deploy` (the website workflow does).
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
rmSync(at('public/demo'), { recursive: true, force: true });
cpSync(at('../src/client/resources/web'), at('public/demo'), { recursive: true });
execFileSync(process.execPath, [at('../open-look/build.mjs'), at('public/demo/tex')], { stdio: 'inherit' });

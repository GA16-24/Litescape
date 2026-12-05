// Sorts the locale files, and first resolves any merge conflict in them key by key: node web-dev/locales.mjs.
// Run it after a rebase or merge stops on a locale file; it stages the files it resolved.
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const DIRS = ['src/client/resources/web/locales', 'desktop/locales'];
const get = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);

/** Applies both sides' changes to base. A key both changed differently keeps ours and is listed in clashes. */
export function merge(base, ours, theirs) {
  const out = { ...ours };
  const clashes = [];
  for (const k of new Set([...Object.keys(base), ...Object.keys(theirs)])) {
    const [b, o, t] = [get(base, k), get(ours, k), get(theirs, k)];
    if (isDeepStrictEqual(t, b) || isDeepStrictEqual(t, o)) continue;
    if (!isDeepStrictEqual(o, b)) clashes.push(k);
    else if (t === undefined) delete out[k];
    else out[k] = t;
  }
  return { out, clashes };
}

if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.chdir(fileURLToPath(new URL('..', import.meta.url)));
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  const stage = async (file, n) => {
    let src;
    try {
      src = execFileSync('git', ['show', `:${n}:${file}`], { encoding: 'utf8', stdio: 'pipe' });
    } catch {
      return {}; // no common ancestor; files with markers always have both sides
    }
    return (await import(`data:text/javascript,${encodeURIComponent(src)}`)).default;
  };
  const conflicted = git('diff', '--name-only', '--diff-filter=U', '--', ...DIRS)
    .split('\n')
    .filter(Boolean);
  const resolved = [];
  for (const file of conflicted) {
    // No markers: written by an earlier run, or a modify/delete conflict. Either way it's the user's to check.
    if (!readFileSync(file, 'utf8').includes('\n<<<<<<< ')) {
      console.error(`${file}: no conflict markers, left as it is. Check it, then git add.`);
      continue;
    }
    const { out, clashes } = merge(await stage(file, 1), await stage(file, 2), await stage(file, 3));
    const entries = Object.entries(out).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`);
    writeFileSync(file, `export default {\n${entries.join('')}};\n`);
    if (!clashes.length) resolved.push(file);
    for (const k of clashes)
      console.error(`${file}: both sides changed "${k}". Kept HEAD's (main's in a rebase); edit it, then git add.`);
  }
  execSync(`npx -y @biomejs/biome@2.6.6 check --write ${DIRS.join(' ')}`, { stdio: 'inherit' });
  if (resolved.length) git('add', '--', ...resolved);
  console.log(resolved.length ? `Resolved, sorted and staged: ${resolved.join(', ')}` : 'Sorted the locale files.');
  if (resolved.length < conflicted.length) process.exitCode = 1;
}

import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const prefix = 'gradle-home-v2|Linux-X64|minecraft';

// setup-gradle v6.4.1 labels a matrix job with MD5 of the workflow name followed by toJSON(matrix).
// This only controls writes. A change in the provider's key format restores normal saves.
export function warmVersions(caches, tests, parent, workflow, now) {
  const recent = new Set();
  for (const entry of caches) {
    const age = now - Date.parse(entry.created_at);
    if (
      Number.isSafeInteger(entry.size_in_bytes) &&
      entry.ref === 'refs/heads/main' &&
      entry.size_in_bytes > 0 &&
      age >= 0 &&
      age < 86400000
    ) {
      recent.add(entry.key);
    }
  }
  return tests
    .filter((matrix) => {
      const job = createHash('md5')
        .update(workflow + JSON.stringify(matrix, null, 2))
        .digest('hex');
      return recent.has(`${prefix}[${job}]-${parent}`);
    })
    .map((matrix) => matrix.minecraft);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GITHUB_REPOSITORY, GITHUB_WORKFLOW, TESTS } = process.env;
  const query = new URLSearchParams({ ref: 'refs/heads/main', key: `${prefix}[`, per_page: 100 });
  const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/caches?${query}`, {
    signal: AbortSignal.timeout(3000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`Cache listing returned ${response.status}`);
  const caches = (await response.json()).actions_caches;
  const warm = warmVersions(caches, JSON.parse(TESTS), process.argv[2], GITHUB_WORKFLOW, Date.now());
  process.stdout.write(JSON.stringify(warm));
}

// Only the explicit language action may reach Mojang. Never use a URL, version or path from a schematic.
import { hash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { clientUrl, languageUrl } from '../src/client/resources/web/official-names.js';
import { clients, languages } from './language-hashes.js';

const limit = 2 * 1024 * 1024;

export async function downloadNames(dir, version, code, pins = languages, ranges = clients) {
  const line = Object.hasOwn(pins, version) && pins[version];
  if (!line || !Object.hasOwn(line, code)) throw Error('Unsupported language');
  const digest = line[code];
  const english = code === 'en_us';
  const [client, start, size] = english ? ranges[version] : [];
  const range = english && `bytes=${start}-${start + size - 1}`;
  const response = await fetch(english ? clientUrl(client) : languageUrl(digest), {
    headers: range ? { Range: range } : {},
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  // A server ignoring Range would send the entire client. Cancel it before consuming any bytes.
  const max = size ?? limit;
  if (response.status !== (english ? 206 : 200) || Number(response.headers.get('content-length')) > max) {
    await response.body?.cancel();
    throw Error('Unexpected language response');
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > max) throw Error('Language file too large');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const data = english ? inflateRawSync(bytes, { maxOutputLength: limit }) : bytes;
  if (hash(english ? 'sha256' : 'sha1', data) !== digest) throw Error('Language file changed');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = path.join(dir, randomUUID());
  try {
    fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, path.join(dir, digest));
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// A browser cannot read the launcher's folders or fetch cross-origin language objects.
// Only a file chosen by the reader is considered. It never enters the exportable names map.
import {
  blockLabels,
  clientUrl,
  defaultClient,
  defaultEnglish,
  languageUrl,
  localizedNames,
  objects,
} from './official-names.js';
import { keepLanguage, keptLanguage } from './pack.js';

const hex = (hash) => Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
const digest = (code) => (code === 'en_us' ? defaultEnglish : objects[code]);
export const officialLink = (code) => (code === 'en_us' ? clientUrl(defaultClient[0]) : languageUrl(digest(code)));

async function verify(code, bytes) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength > 2 * 1024 * 1024) throw Error('Invalid language file');
  const hash = await crypto.subtle.digest(code === 'en_us' ? 'SHA-256' : 'SHA-1', bytes);
  if (hex(hash) !== digest(code)) throw Error('Wrong language file');
  return blockLabels(JSON.parse(new TextDecoder().decode(bytes)));
}

export async function importLanguage(code, file) {
  let bytes;
  if (code === 'en_us' && file.size > 2 * 1024 * 1024) {
    // Check the compressed entry before inflating a user-supplied client.
    const [, start, length] = defaultClient;
    const entry = file.slice(start, start + length);
    const hash = await crypto.subtle.digest('SHA-256', await entry.arrayBuffer());
    if (hex(hash) !== 'b34a96a2a67989650e9b4aca127a02aec9f69b131e0ab2f62d68d48c61ae4881')
      throw Error('Wrong Minecraft version');
    bytes = await new Response(entry.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  } else {
    if (file.size > 2 * 1024 * 1024) throw Error('Too large');
    bytes = await file.arrayBuffer();
  }
  await verify(code, bytes);
  await keepLanguage(digest(code), bytes);
}

async function cached(code) {
  try {
    const bytes = await keptLanguage(digest(code));
    if (bytes) return await verify(code, bytes);
  } catch {} // A damaged entry or disabled storage must not prevent opening a file.
  return null;
}

export async function browserNames(code, saved, savedEnglish) {
  const vanilla = await cached(code);
  const en = code === 'en_us' ? null : await cached('en_us');
  const english = { ...en, ...savedEnglish };
  return {
    names: localizedNames(saved, code === 'en_us' ? null : english, vanilla),
    english,
    aliases: [vanilla ?? {}, en ?? {}],
    download: !vanilla,
  };
}

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { newer } from './update.js';

const MAIN = 'GA16-24/Litescape';
const TAP = 'GA16-24/homebrew-tap';
const API = 'https://api.github.com/repos/';
const CDN = 'https://release-assets.githubusercontent.com';

const stable = /^(0|[1-9]\d{0,7})(\.(0|[1-9]\d{0,7})){2}$/;

export function filename(version, kind, arch) {
  if (!stable.test(version) || !['x64', 'arm64'].includes(arch)) return null;
  const arm = arch === 'arm64';
  const suffix = {
    dmg: 'mac-universal.dmg',
    exe: `win-${arch}.exe`,
    AppImage: arm ? 'linux-arm64.AppImage' : 'linux-x86_64.AppImage',
    deb: arm ? 'linux-arm64.deb' : 'linux-amd64.deb',
    rpm: arm ? 'linux-aarch64.rpm' : 'linux-x86_64.rpm',
  }[kind];
  return suffix && `Litescape-${version}-${suffix}`;
}

// The tap token and the main release workflow upload independently. Neither alone can authorize an update.
export function asset(release, repo, version, name) {
  const url = `https://github.com/${repo}/releases/download/v${version}/${name}`;
  const matches = release.assets.filter((a) => a.name === name);
  const [a] = matches;
  if (
    release.draft !== false ||
    release.prerelease !== false ||
    release.tag_name !== `v${version}` ||
    matches.length !== 1 ||
    a.state !== 'uploaded' ||
    a.browser_download_url !== url ||
    a.uploader?.id !== (repo === MAIN ? 41898282 : 207302983) ||
    !Number.isSafeInteger(a.size) ||
    a.size <= 0 ||
    a.size > 512 * 1024 * 1024 ||
    !/^sha256:[0-9a-f]{64}$/.test(a.digest)
  )
    throw new Error('Unrecognized release');
  return { name, url, size: a.size, digest: a.digest };
}

export function allowedRedirect(url) {
  if (!URL.canParse(url)) return false;
  const u = new URL(url);
  return (
    u.origin === CDN &&
    !u.username &&
    !u.password &&
    u.pathname.startsWith('/github-production-release-asset/1470984325/')
  );
}

// Use the system proxy without browser cookies. Only asset requests can redirect, once, to GitHub's CDN.
export async function request(url, signal, download = false) {
  const { net } = await import('electron');
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: 'manual', credentials: 'omit' });
    req.setHeader('User-Agent', 'Litescape');
    req.setHeader('Cache-Control', 'no-cache');
    let response;
    const abort = () => {
      response?.destroy(new Error('Download stopped'));
      req.abort();
      reject(new Error('Download stopped'));
    };
    signal.addEventListener('abort', abort, { once: true });
    req.once('close', () => signal.removeEventListener('abort', abort));
    req.on('error', (error) => {
      response?.destroy(error);
      reject(error);
    });
    req.on('redirect', (_status, _method, to) => {
      if (!download || !allowedRedirect(to)) return abort();
      download = false;
      req.followRedirect();
    });
    req.on('response', (res) => {
      if (res.statusCode !== 200) return abort();
      response = res;
      resolve(res);
    });
    req.end();
  });
}

export async function metadata(url, signal) {
  const body = await request(url, signal);
  let size = 0;
  const chunks = [];
  for await (const chunk of body) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error('Oversized release');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

export async function published(current, version, kind, arch, signal, read = metadata) {
  const name = filename(version, kind, arch);
  if (!name || !newer(current, version)) throw new Error('Invalid update');
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
  const tap = asset(await read(`${API}${TAP}/releases/latest`, timeout), TAP, version, name);
  const main = asset(await read(`${API}${MAIN}/releases/tags/v${version}`, timeout), MAIN, version, name);
  if (main.digest !== tap.digest || main.size !== tap.size) throw new Error('Releases disagree');
  return main;
}

export async function download(file, release, signal, progress, fetch = request) {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(15 * 60 * 1000)]);
  const body = await fetch(release.url, timeout, true);
  const output = fs.createWriteStream(file, { flags: 'wx', mode: 0o600 });
  // An aborted pipeline can reject while the file is still opening. Cleanup must wait for close.
  const closed = new Promise((resolve) => output.once('close', resolve));
  let size = 0;
  await pipeline(
    body,
    async function* (source) {
      for await (const chunk of source) {
        size += chunk.length;
        if (size > release.size) throw new Error('Oversized download');
        yield chunk;
        progress(size / release.size);
      }
    },
    output,
    { signal: timeout },
  ).finally(() => closed);
  if (size !== release.size) throw new Error('Short download');
}

export async function verify(file, release, signal, progress) {
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.nlink !== 1 || info.size !== release.size) throw new Error('Unexpected file');
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of fs.createReadStream(file, { signal })) {
    size += chunk.length;
    if (size > release.size) throw new Error('Oversized file');
    hash.update(chunk);
    progress(size / release.size);
  }
  if (size !== release.size || `sha256:${hash.digest('hex')}` !== release.digest) throw new Error('Checksum mismatch');
}

// Release prose is untrusted. Show a short plain-text excerpt, never HTML, remote images or clickable destinations.
export async function releaseNotes(version, read = metadata) {
  if (!stable.test(version)) return '';
  const release = await read(`${API}${MAIN}/releases/tags/v${version}`, AbortSignal.timeout(8000));
  if (
    release.tag_name !== `v${version}` ||
    release.draft !== false ||
    release.prerelease !== false ||
    typeof release.body !== 'string'
  )
    return '';
  return release.body
    .slice(0, 4096)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>|https?:\/\/\S+|[\p{Cf}\p{Cc}]/gu, ' ')
    .replace(/[*#`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 360);
}

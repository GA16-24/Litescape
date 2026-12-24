import fs from 'node:fs';
import path from 'node:path';
import { t } from './i18n.js';
import { compare, get } from './instances.js';

// releases/latest skips drafts and prereleases, and the tap's release is created with its files already on it.
const LATEST = 'https://api.github.com/repos/GA16-24/homebrew-tap/releases/latest';
export const DAY = 24 * 60 * 60 * 1000;

function read(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

function write(file, state) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state));
  } catch {} // the next launch checks again
}

/**
 * The newest release's version, asking GitHub at most once a day unless forced. When the question fails, the last
 * answer stands; with none, or when forced, it throws.
 */
export async function check(file, force = false, now = Date.now(), signal) {
  const state = read(file);
  const age = now - state.checked; // negative after the clock went back: ask again
  if (!force && state.latest && age >= 0 && age < DAY) return state.latest;
  try {
    const { tag_name } = await get(LATEST, 'json', { signal });
    // The tag comes from the network and ends up on screen: only a plain version counts.
    const latest = /^v?(\d+(?:\.\d+)*)$/.exec(tag_name)?.[1];
    if (!latest) throw new Error(t('GitHub sent an odd release tag: {tag}', { tag: String(tag_name).slice(0, 40) }));
    write(file, { ...read(file), checked: now, latest }); // read again: firstNotice may have written meanwhile
    return latest;
  } catch (e) {
    if (force || !state.latest) throw e;
    return state.latest;
  }
}

/** The release's version when it's newer than the running app's, else null. */
export function newer(current, latest) {
  return latest && compare(latest, current) > 0 ? latest : null;
}

/** Whether this version's notification is still to show. Each version notifies once. */
export function firstNotice(file, version) {
  const state = read(file);
  if (state.notified === version) return false;
  write(file, { ...state, notified: version });
  return true;
}

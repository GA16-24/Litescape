export class ConnectionError extends Error {}
class BusyError extends Error {}

// A download can break after fetch has returned the headers. Keep the server's own errors distinct.
export async function apiJson(response, t, app) {
  let r;
  try {
    r = await response;
    if (r.ok) return await r.json();
  } catch (err) {
    if (app || err.name === 'AbortError') throw err;
    throw new ConnectionError(t("Can't reach Minecraft"), { cause: err });
  }
  const body = await r.json().catch(() => null);
  const Failure = r.status === 429 ? BusyError : Error;
  throw Object.assign(new Failure(body?.error ? t(body.error) : `${r.status} ${r.statusText}`), { status: r.status });
}

// The next state poll opens an unloaded view or reloads a cached one whose signature no longer matches.
export function retryView(state, err) {
  if (err && !(err instanceof ConnectionError) && !(state.desc?.type === 'shared' && err instanceof BusyError))
    return false;
  state.loadingKey = null;
  state.sig = null;
  return true;
}

export function clearProgress(state) {
  state.statusRequest++; // ignore a reply from the live share even if the saved copy has the same id
  state.status = null;
  state.placed = null;
  state.contents = null;
  state.contentsOff = null;
  state.counts = null;
  state.materialsPending = false;
  state.statusErr = null;
  state.statusAt = 0;
  state.statusSig = '';
  state.shortfalls = null;
  state.swapOld = false;
  state.filter = 'all';
  state.walk = null;
}

// Once progress changes, even a return to the old totals can describe different blocks.
export function updateCounts(state, { counts, status }) {
  if (status !== undefined) {
    state.materialsPending = false;
    state.statusErr = null;
  } else if (
    state.status &&
    state.counts &&
    (counts.length !== state.counts.length || counts.some((n, i) => n !== state.counts[i]))
  ) {
    state.materialsPending = true;
  }
  state.counts = counts;
}

// A counts-only poll can be newer than the blocks shown in the problem walk. Both must agree.
export function placementComplete({ connected, statusSig, statusErr, swapOld, preview, counts, data }) {
  if (!connected || !statusSig || statusErr || swapOld || preview || !counts) return false;
  if (!data.allPlaced || !data.nonAir || data.notLoaded) return false;
  return (
    counts[1] + (counts[7] || 0) === data.nonAir && counts.every((n, i) => i === 0 || i === 1 || i === 7 || n === 0)
  );
}

// The last world stays on screen when the viewer loses contact with Minecraft.
export function serverStatus({ connected, stateAt, demo }, t, lang, address) {
  if (connected && demo) return t('Simulated');
  if (connected) return address ? `${t('Connected')} · ${address}` : t('Connected');
  if (!stateAt) return t('Connecting…');
  return t('Last sync {time}', { time: new Date(stateAt).toLocaleTimeString(lang) });
}

// The world and its build progress come from separate polls.
export function progressText({ counts, statusAt, statusErr }, t, now = Date.now()) {
  if (!counts) return statusErr || t('Checking the world…');
  const seconds = Math.round((now - statusAt) / 1000);
  const age = seconds < 2 ? t('Updated just now') : t('Updated {n}s ago', { n: seconds });
  return statusErr ? `${statusErr} · ${age}` : age;
}

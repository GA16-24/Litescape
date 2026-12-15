// The last world stays on screen when the viewer loses contact with Minecraft.
export function serverStatus({ connected, stateAt }, t, lang, address) {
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

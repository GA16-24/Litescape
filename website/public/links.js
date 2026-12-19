const button = document.getElementById('want');
const status = document.getElementById('want-status');
const from = new URLSearchParams(location.search).getAll('from');
const label = from.length === 1 ? from[0] : null;
const source = label === 'export' ? 'export' : label === 'door' ? 'door' : 'other';
if (location.search) history.replaceState(null, '', location.pathname);

async function count(path) {
  try {
    const res = await fetch(`/api/links/${path}`, { method: 'POST' });
    if (res.status === 429) return { limited: true };
    if (res.ok) return { saved: true, week: await res.text() };
  } catch {}
  return {};
}

const opened = count(`opened/${source}`);
button.addEventListener('click', async () => {
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = 'Sending your vote…';
  const load = await opened;
  const vote = load.week && (await count(`wanted/${source}/${load.week}`));
  if (load.limited || vote?.limited) {
    button.textContent = 'Vote unavailable';
    status.textContent = 'Too many requests from this network. Reload the page in an hour to try again.';
  } else if (!load.week) {
    button.textContent = 'Vote unavailable';
    status.textContent = "We couldn't count this visit. Reload the page to try again.";
  } else if (!vote.saved) {
    button.textContent = 'Vote unconfirmed';
    status.textContent = "We couldn't confirm your vote. Reload the page to try again.";
  } else {
    button.textContent = 'Thanks, noted';
    status.textContent = 'You can close this page and go back to building.';
  }
});

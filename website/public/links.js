// Counts an arrival from the app's export dialog and a press of the button, once per browser, and sends nothing else.
const button = document.getElementById('want');

const counted = (name) => {
  try {
    return localStorage.getItem(`links.${name}`);
  } catch {}
};
async function count(name) {
  const res = await fetch(`/api/links/${name}`, { method: 'POST' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  try {
    localStorage.setItem(`links.${name}`, '1');
  } catch {}
}
function thank() {
  button.disabled = true;
  button.textContent = 'Thanks, noted';
}

if (new URLSearchParams(location.search).get('from') === 'export') {
  history.replaceState(null, '', location.pathname); // so a copied address doesn't count as coming from the app
  if (!counted('opened')) count('opened').catch(() => {});
}

if (counted('wanted')) thank();
button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    await count('wanted');
    thank();
    document.getElementById('want-status').textContent = 'You can close this page and go back to building.';
  } catch {
    button.disabled = false;
    document.getElementById('want-status').textContent = "That didn't go through. Try again in a moment.";
  }
});

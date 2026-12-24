import { t } from './i18n.js';
import { confirmedPackage, updateStatus } from './update-status.js';

export function setupUpdateButton(api, doc) {
  const byId = (id) => doc.getElementById(id);
  const box = byId('updates');
  const button = byId('upgrade');
  const cancel = byId('cancel-update');
  const tip = byId('update-tip');
  const progress = byId('update-progress');
  const notes = byId('update-notes');
  let state, requested, action;
  function reveal() {
    tip.hidden = false;
    const version = state?.version;
    if (!version || version === requested) return;
    requested = version;
    api.update('notes').then((text) => {
      if (state?.version === version && text) notes.textContent = t('Release notes · {notes}', { notes: text });
    });
  }

  box.onmouseenter = reveal;
  box.addEventListener('focusin', reveal);
  box.onmouseleave = () => {
    if (!box.querySelector(':focus-visible')) tip.hidden = true;
  };
  box.addEventListener('focusout', (e) => {
    if (!box.contains(e.relatedTarget)) tip.hidden = true;
  });
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') tip.hidden = true;
  });
  button.onclick = () => {
    reveal();
    if (action) api.update(action);
  };
  cancel.onclick = () => {
    button.focus();
    api.update('cancel');
  };
  cancel.title = t('Cancel');
  cancel.setAttribute('aria-label', cancel.title);

  function render(next, focus) {
    const { phase, version, percent } = next;
    const { heading, versions, install } = updateStatus(next);
    const ready = confirmedPackage(phase);
    const active = percent !== undefined;
    const pending = active || ['checking', 'preparing', 'installing'].includes(phase);
    let label = t('Check for Updates…');
    let title = heading || label;
    let icon = 'idle';
    action = 'check';
    if (pending) {
      action = null;
      label = heading;
      if (active) {
        icon = 'progress';
        title = `${heading} ${percent}%`;
      }
    } else if (ready) {
      icon = 'ready';
      action = 'review';
      label = `${install}…`;
      title = `${heading} · ${label}`;
    } else if (phase === 'available') {
      icon = 'available';
      action = 'download';
      label = t('Download');
    } else if (phase.endsWith('Failed')) {
      icon = 'error';
      if (version && phase !== 'checkFailed') action = 'download';
      label = t('Try again');
      title = `${heading} · ${label}`;
    } else if (phase === 'brew' || phase === 'unsupported') icon = 'error';
    box.dataset.icon = icon;
    button.setAttribute('aria-label', version ? `${label} ${version}` : label);
    button.setAttribute('aria-disabled', String(pending));
    if (ready) button.setAttribute('aria-haspopup', 'dialog');
    else button.removeAttribute('aria-haspopup');
    byId('update-title').textContent = title;
    byId('update-version').textContent = versions;
    if (requested !== version) {
      notes.textContent = '';
      requested = undefined;
    }
    progress.hidden = !active;
    if (active) {
      progress.value = percent;
      progress.setAttribute('aria-label', heading);
      byId('ring').setAttribute('stroke-dasharray', `${percent} 100`);
    }
    const hideCancel = !pending || phase === 'installing';
    if (hideCancel && doc.activeElement === cancel) button.focus();
    cancel.hidden = hideCancel;
    if (state?.phase !== phase) byId('update-alert').textContent = title;
    state = next;
    if (focus) button.focus();
    if (focus || !tip.hidden) reveal();
  }

  api.onUpdate(render);
  api.update().then((initial) => {
    if (!state) render(initial);
  });
}

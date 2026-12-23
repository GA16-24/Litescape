import { t } from './i18n.js';
import { savedViews, validView, viewpointLink } from './viewpoints.js';

export function viewMenu({ icons, current, keyFor, capture, recall, share, toast }) {
  const button = document.getElementById('act-views');
  const menu = document.getElementById('view-menu');
  const form = document.getElementById('view-form');
  const field = document.getElementById('view-name');
  const save = document.getElementById('view-save');
  const cancel = document.getElementById('view-cancel');
  cancel.innerHTML = icons.x;
  const list = document.getElementById('view-list');
  const close = () => menu.hidePopover?.();
  const failure = () => toast(t("Couldn't save views on this device"), '', { error: true });

  // WebKit doesn't focus clicked buttons, so the popover would have nowhere to return focus on Escape.
  button.addEventListener('click', () => button.focus());
  menu.addEventListener('keydown', (event) => event.stopPropagation());
  field.oninput = () => field.setCustomValidity('');
  menu.addEventListener('beforetoggle', () => {
    list.replaceChildren();
    field.value = '';
    field.setCustomValidity('');
    form.onsubmit = null;
    cancel.onclick = null;
    cancel.hidden = true;
    save.disabled = true;
    save.textContent = t('Save view');
  });
  menu.addEventListener('toggle', async (event) => {
    if (event.newState !== 'open') return;
    field.focus();
    const data = current();
    if (!data) return close();
    try {
      const key = await keyFor(data);
      if (current() !== data || !menu.matches(':popover-open')) return;
      edit(key, data);
    } catch {
      close();
      failure();
    }
  });

  function edit(key, data) {
    const original = localStorage.getItem(key);
    const views = savedViews(original, data);
    let editing = null;
    save.disabled = false;

    function persist(next) {
      try {
        if (current() !== data) return close();
        if (localStorage.getItem(key) !== original) {
          close();
          return failure();
        }
        if (next.length) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
        rename(null);
        edit(key, data);
      } catch {
        failure();
      }
    }
    function rename(item) {
      editing = item;
      field.value = item?.name || '';
      field.setCustomValidity('');
      save.textContent = item ? t('Rename') : t('Save view');
      cancel.hidden = !item;
      field.select();
    }

    cancel.onclick = () => rename(null);
    form.onsubmit = (event) => {
      event.preventDefault();
      const name = field.value.trim();
      if (!name || views.some((item) => item !== editing && item.name === name)) {
        field.setCustomValidity(t('Choose a different name'));
        field.reportValidity();
        return;
      }
      const view = editing?.view ?? capture();
      if (!validView(view, data)) return failure();
      const item = { name, view };
      persist(editing ? views.map((row) => (row === editing ? item : row)) : [item, ...views]);
    };
    list.replaceChildren();
    for (const item of views) {
      const { name, view } = item;
      const row = document.createElement('div');
      row.className = 'view-row';
      const action = (icon, label, run) => {
        const control = document.createElement('button');
        control.type = 'button';
        control.className = 'icon-btn';
        control.innerHTML = icon;
        control.setAttribute('aria-label', label);
        control.title = label;
        control.onclick = run;
        row.append(control);
        return control;
      };
      const go = action(view.blueprint ? icons.layers : icons.placement, name, () => {
        if (current() === data) recall(view);
        close();
        button.focus();
      });
      go.className = 'pal-item';
      go.firstElementChild.classList.add('view-symbol');
      const label = document.createElement('span');
      label.className = 'row-main';
      label.innerHTML = '<span class="row-title"></span><span class="row-sub"></span>';
      label.firstElementChild.textContent = name;
      const height = data.origin[1] + view.layerY;
      const layer = {
        all: t('All'),
        single: `${t('Layer')} ${height}`,
        below: `${t('Up to')} ${height}`,
        order: view.step === view.stages ? t('Every block is placed') : `${t('Stage')} ${view.step + 1}`,
      }[view.layerMode];
      label.lastElementChild.textContent = `${t(view.blueprint ? 'Blueprint' : 'Perspective')} · ${layer}`;
      go.append(label);
      if (share() && navigator.clipboard)
        action(icons.copy, t('Copy view link without the name'), async () => {
          const link = viewpointLink(share(), location, view, data);
          if (!link || current() !== data) return close();
          try {
            await navigator.clipboard.writeText(link);
            toast(t('Copied'), t('Open on the same server with Litescape.'));
          } catch {
            toast(t("Couldn't copy"), t('The browser blocked clipboard access'), { error: true });
          }
        });
      action(icons.pencil, t('Rename'), () => rename(item));
      action(icons.x, t('Remove {name}', { name }), () => persist(views.filter((other) => other !== item)));
      list.append(row);
    }
  }
  return {
    close,
    update(available) {
      button.hidden = !available || !menu.showPopover || !crypto.subtle;
      button.disabled = !current();
      if (button.hidden || button.disabled) close();
    },
  };
}

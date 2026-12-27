import labels from './comparison-locales.js';
import { nameOf } from './names.js';
import { translator } from './translate.js';
import * as THREE from './vendor/three.module.min.js';

export function setupComparison() {
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'comparison.css';
  document.head.append(css);
  for (const event of ['dragover', 'drop'])
    addEventListener(
      event,
      (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
}

export function retry(showOverlay, pollState, t) {
  showOverlay(`<div class="empty" role="alert">
    <h2>${t("Couldn't load this view")}</h2>
    <div class="btn-row"><button class="btn primary" data-retry>${t('Try again')}</button>
    <button class="btn" data-close>${t('Close')}</button></div></div>`);
  const retry = document.querySelector('#overlay [data-retry]');
  retry.disabled = false;
  retry.onclick = () => {
    retry.disabled = true;
    pollState();
  };
  document.querySelector('#overlay [data-close]').onclick = () => window.close();
}

export function comparisonPage({ origin, result }) {
  const total = Object.values(result.totals).reduce((sum, count) => sum + count, 0);
  const changes = result.changes.map(({ x, y, z, ...change }) => ({
    ...change,
    xyz: [x, y, z],
    local: [x - origin[0], y - origin[1], z - origin[2]],
  }));
  return {
    total,
    changes,
    equal: result.complete === true && total === 0,
    limited: result.truncated || changes.length < total,
  };
}

// One texture and draw call per kind. Symbols are visible from every side, even for missing blocks.
function markers(rows, glyph, color) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const ctx = tile.getContext('2d');
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(0, 0, 128, 128);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 7;
  ctx.strokeRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 30, 0, 2 * Math.PI);
  ctx.fillStyle = '#111';
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = 'bold 46px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, 64, 64);
  const map = new THREE.CanvasTexture(tile);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.015, 1.015, 1.015),
    new THREE.MeshBasicMaterial({ map, transparent: true }),
    rows.length,
  );
  mesh.renderOrder = 5;
  // Each kind comes from one file, at most 2^24 blocks across. Centering its bounds keeps
  // half-block offsets exact in Float32 even when the other file is billions of blocks away.
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const row of rows) bounds.expandByPoint(point.fromArray(row.local));
  bounds.getCenter(mesh.position).addScalar(0.5);
  const matrix = new THREE.Matrix4();
  rows.forEach(({ local: [x, y, z] }, i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(point.set(x, y, z).addScalar(0.5).sub(mesh.position)));
  });
  mesh.userData.rows = rows;
  return mesh;
}

export function comparisonView(data, { scene, focus, fit, t, lang, esc, cssVar, icons }) {
  const { total, changes, equal, limited } = comparisonPage(data);
  const { t: labelFor } = translator(lang, labels[lang] ?? {}, {});
  const kinds = {
    added: [t('Added'), '+', '--ok'],
    removed: [t('Removed'), '−', '--wrong'],
    changed: [labelFor('Replaced'), '↔', '--state'],
    state: [labelFor('State only'), '≠', '--subst'],
  };
  const groups = new Map([['all', changes]]);
  const meshes = [];
  // Match the raycaster: a solid shell must not hide a clickable change. Keep depth between markers.
  let frame = -1;
  function startMarkers(renderer) {
    if (frame === renderer.info.render.frame) return;
    frame = renderer.info.render.frame;
    renderer.state.buffers.depth.setMask(true); // the preceding translucent pass may have disabled depth writes
    renderer.clearDepth();
  }
  let filters = '';
  for (const [kind, [label, glyph, token]] of Object.entries(kinds)) {
    const rows = changes.filter((row) => row.kind === kind);
    groups.set(kind, rows);
    if (rows.length) {
      const mesh = markers(rows, glyph, cssVar(token));
      mesh.onBeforeRender = startMarkers;
      meshes.push(mesh);
      scene.add(mesh);
    }
    const known = data.result.totals[kind];
    const count =
      rows.length < known ? labelFor('{shown} of {total} shown', { shown: rows.length, total: known }) : rows.length;
    filters += `<button type="button" data-kind="${kind}" aria-pressed="false" ${rows.length ? '' : 'disabled'}><b aria-hidden="true" style="color:var(${token})">${glyph}</b>${label}<span>${count}</span></button>`;
  }
  const panel = document.createElement('aside');
  panel.className = 'comparison';
  panel.setAttribute('aria-label', labelFor('Schematic diff'));
  panel.innerHTML = `<div class="panel-head comparison-title"><strong>${labelFor('Schematic diff')}</strong>
    <button type="button" class="icon-btn" data-close aria-label="${t('Close')}">${icons.x}</button></div>
    <dl><dt>${labelFor('Original')}</dt><dd>${esc(data.baseline)}</dd><dt>${labelFor('Revised')}</dt><dd>${esc(data.candidate)}</dd></dl>
    <p>${labelFor('Block IDs and states only.')}</p>
    ${data.result.complete === true ? '' : `<p class="comparison-limit" role="alert">${labelFor('Incomplete comparison. Some blocks could not be checked.')}</p>`}
    ${limited ? `<p class="comparison-limit">${labelFor('Showing {shown} of {total} changes.', { shown: changes.length, total })}</p>` : ''}
    ${equal ? `<p>${t('No blocks changed.')}</p>` : ''}
    <div class="comparison-filters" ${changes.length ? '' : 'hidden'}>
      <button type="button" data-kind="all" aria-pressed="true">${t('All')}<span>${t('{n} changes', { n: changes.length })}</span></button>${filters}
    </div>
    <div class="comparison-nav" ${changes.length ? '' : 'hidden'}>
      <button type="button" class="btn" data-prev aria-label="${t('Previous change')}" data-tip="${t('Previous change')}" data-key="shift+N">${icons.back}</button>
      <button type="button" class="btn" data-current></button>
      <button type="button" class="btn" data-next aria-label="${t('Next change')}" data-tip="${t('Next change')}" data-key="N">${icons.chevron}</button>
    </div>
    <div role="status" aria-atomic="true"></div>
    <button type="button" class="btn" data-fit>${icons.fit}${t('Fit to view')}</button>`;
  document.getElementById('app').append(panel);
  const find = (selector) => panel.querySelector(selector);
  const side = (label, state, other) => {
    if (!state) return `<dt>${label}</dt><dd>${labelFor('Air')}</dd>`;
    const props = Object.entries(state.properties).map(([key, value]) => {
      const pair = esc(`${key}=${value}`);
      return other?.properties[key] === value ? pair : `<strong>${pair}</strong>`;
    });
    return `<dt>${label}</dt><dd>${esc(nameOf(state.id))}<small>${esc(state.id)}</small>${props.join(', ')}</dd>`;
  };
  let rows = changes;
  let index = 0;
  function step(dir, reveal = true) {
    if (!rows.length) return;
    index = (index + dir + rows.length) % rows.length;
    const { kind, xyz, local, before, after } = rows[index];
    const [label, glyph, token] = kinds[kind];
    const position = t('Change {n} of {total}', { n: index + 1, total: rows.length });
    find('[data-current]').textContent = position;
    find('[data-prev]').disabled = find('[data-next]').disabled = rows.length === 1;
    find('[role=status]').innerHTML = `<span class="sr-only">${position}</span><div class="panel-head">
      <strong><b aria-hidden="true" style="color:var(${token})">${glyph}</b> ${label}</strong>
      <span class="num">X ${xyz[0]} · Y ${xyz[1]} · Z ${xyz[2]}</span></div>
      <dl>${side(labelFor('Before'), before, after)}${side(labelFor('After'), after, before)}</dl>`;
    focus(local);
    if (reveal) find('[role=status]').scrollIntoView({ block: 'nearest' });
  }
  for (const button of panel.querySelectorAll('[data-kind]'))
    button.onclick = () => {
      rows = groups.get(button.dataset.kind);
      for (const item of panel.querySelectorAll('[data-kind]'))
        item.setAttribute('aria-pressed', String(item === button));
      for (const mesh of meshes) mesh.visible = rows === changes || mesh.userData.rows === rows;
      index = 0;
      step(0);
    };
  find('[data-prev]').onclick = () => step(-1);
  find('[data-next]').onclick = () => step(1);
  find('[data-current]').onclick = () => step(0);
  find('[data-close]').onclick = () => window.close();
  find('[data-fit]').onclick = fit;
  return {
    start: () => step(0, false),
    extendBounds(lo, hi) {
      for (const { local } of changes) {
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], local[a]);
          hi[a] = Math.max(hi[a], local[a]);
        }
      }
    },
    shortcut(e, k, mod) {
      if (mod || e.altKey || e.defaultPrevented) return;
      if (k === 'n') step(e.shiftKey ? -1 : 1);
      if (k === 'f') fit();
    },
    pick(e, ray, camera) {
      const r = e.currentTarget.getBoundingClientRect();
      ray.setFromCamera(
        { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 },
        camera,
      );

      // Test projected depth. Off-axis rays travel farther than the depth of the plane they reach.
      const hits = ray.intersectObjects(meshes.filter((mesh) => mesh.visible));
      const hit = hits.find(({ point }) => Math.abs(point.project(camera).z) <= 1);
      if (!hit) return;
      index = rows.indexOf(hit.object.userData.rows[hit.instanceId]);
      step(0);
    },
    dispose() {
      panel.remove();
      for (const mesh of meshes) {
        scene.remove(mesh);
        mesh.material.map.dispose();
        mesh.material.dispose();
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
  };
}

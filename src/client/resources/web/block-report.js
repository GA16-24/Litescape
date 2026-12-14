export function blockReport({ mats, unknown }) {
  const missing = new Set(unknown);
  const namespaces = new Set();
  const rows = [];
  let unknownCount = 0;
  for (const { n, total, cells = total } of mats) {
    if (!cells) continue;
    const colon = n.indexOf(':');
    const namespace = colon > 0 ? n.slice(0, colon) : 'minecraft';
    const unresolved = missing.has(n);
    if (namespace !== 'minecraft') namespaces.add(namespace);
    else if (!unresolved) continue;
    if (unresolved) unknownCount += cells;
    rows.push({ id: escapeField(n), total: cells, unknown: unresolved });
  }
  rows.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return { namespaces: [...namespaces].map(escapeField).sort(), rows, unknownCount };
}

const escapeField = (value) =>
  value.replace(/[\p{Cc}\u2028\u2029,\\]/gu, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function reportText({ namespaces, rows }, labels) {
  const lines = namespaces.length ? [`${labels.namespaces}: ${namespaces.join(', ')}`, labels.note, ''] : [];
  for (const { id, total, unknown } of rows) lines.push(`${id}\t${total}${unknown ? `\t${labels.unknown}` : ''}`);
  return lines.join('\n');
}

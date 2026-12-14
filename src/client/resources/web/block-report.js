export function blockReport({ mats, unknown }) {
  const missing = new Set(unknown);
  const namespaces = new Set();
  const rows = [];
  let unknownCount = 0;
  for (const { n, total } of mats) {
    if (!total) continue;
    const colon = n.indexOf(':');
    const namespace = colon > 0 ? n.slice(0, colon) : 'minecraft';
    const unresolved = missing.has(n);
    if (namespace !== 'minecraft') namespaces.add(namespace);
    else if (!unresolved) continue;
    if (unresolved) unknownCount += total;
    rows.push({ id: n, total, unknown: unresolved });
  }
  rows.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return { namespaces: [...namespaces].sort(), rows, unknownCount };
}

const escapeField = (value) =>
  value.replace(/[\p{Cc}\u2028\u2029,\\]/gu, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function reportText({ namespaces, rows }, labels) {
  const lines = namespaces.length
    ? [`${labels.namespaces}: ${namespaces.map(escapeField).join(', ')}`, labels.note, '']
    : [];
  for (const { id, total, unknown } of rows)
    lines.push(`${escapeField(id)}\t${total}${unknown ? `\t${labels.unknown}` : ''}`);
  return lines.join('\n');
}

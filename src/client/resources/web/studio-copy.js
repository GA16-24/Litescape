// A receipt names a file already verified by Desktop. Nothing in the save path selects it.
export async function saveStudio(api, source, session) {
  const revision = session.revision;
  if (!session.states.length) return;
  const { id, modified } = source;
  const result = await api(`api/file/save?id=${encodeURIComponent(id)}&modified=${encodeURIComponent(modified)}`, {
    method: 'POST',
    body: JSON.stringify({ studio: true, stored: session.stored, revision: source.revision, states: session.states }),
  });
  if (result.canceled || session.revision !== revision || session.comparing) return;
  if (!result.id || result.id === id || !result.revision || !result.name || result.modified == null)
    throw Error('Invalid copy receipt');
  return result;
}

// Stage all reads before touching the selection. The source window may change while sections are in flight.
export async function readStudioCopy(api, sectionsOf, receipt, current, t) {
  const { id, revision, modified } = receipt;
  const data = await api(`api/view?type=file&id=${encodeURIComponent(id)}&revision=${encodeURIComponent(revision)}`);
  if (!current()) return;
  if (data.id !== id || data.revision !== revision || data.modified !== modified)
    throw Error(t('This file changed since you opened it'));
  data.sec = await sectionsOf(data);
  if (!current()) return;
  delete data.blocks;
  delete data.sections;
  const listing = await api('api/state');
  if (!current()) return;
  if (!listing.files.some((f) => f.id === id && f.modified === modified))
    throw Error(t('This file changed since you opened it'));
  return { data, listing };
}

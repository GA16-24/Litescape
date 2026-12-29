// A receipt names a file already verified by Desktop. Nothing in the save path selects it.
export async function saveStudio(api, source, session) {
  if (!session.canSave) return;
  const { revision, states, stored, cells, shifts } = session;
  if (cells === undefined ? !states.length : states.length || !cells.length) throw Error('Invalid Studio draft');
  const { id, modified } = source;
  const result = await api(`api/file/save?id=${encodeURIComponent(id)}&modified=${encodeURIComponent(modified)}`, {
    method: 'POST',
    body: JSON.stringify({ studio: true, stored, revision: source.revision, states, cells, shifts }),
  });
  if (result.canceled || session.revision !== revision || !session.canSave) return;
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

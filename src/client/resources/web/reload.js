export function canReload({ notes, pinDraft, swaps, pendingSwaps, busy }) {
  if (notes.size || swaps.size || pendingSwaps || (pinDraft && pinDraft.text !== pinDraft.was)) return false;
  for (const key of busy) if (key === 'pins' || key === 'swap-save' || key.startsWith('notes:')) return false;
  return true;
}

type ReloadState = {
  notes: { readonly size: number };
  pinDraft: { text: string; was?: string } | null;
  swaps: { readonly size: number };
  pendingSwaps: number;
  busy: ReadonlySet<string>;
};

export function canReload({ notes, pinDraft, swaps, pendingSwaps, busy }: ReloadState): boolean {
  if (notes.size || swaps.size || pendingSwaps || (pinDraft && pinDraft.text !== pinDraft.was)) return false;
  for (const key of busy) if (key === 'pins' || key === 'swap-save' || key.startsWith('notes:')) return false;
  return true;
}

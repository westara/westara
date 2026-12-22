/** Draft vs saved display name and notes. Save shows only when this is true. */
export function positionMetadataDraftDirty(
  draft: { name: string; notes: string },
  saved: { name: string; notes: string },
): boolean {
  return draft.name !== saved.name || draft.notes !== saved.notes;
}

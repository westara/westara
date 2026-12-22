/**
 * Pure helpers for feedback sheet paste behavior.
 * Prefer text paste into note fields; only attach image when appropriate.
 */

export function shouldAttachFeedbackPasteImage(input: {
  hasImageFile: boolean;
  /** Focus is textarea / input / contentEditable. */
  targetIsTextField: boolean;
  /** Non-empty text/plain from clipboard. */
  hasTextPlain: boolean;
}): boolean {
  if (!input.hasImageFile) return false;
  // Typing into the note: keep text paste; only claim pure image pastes.
  if (input.targetIsTextField && input.hasTextPlain) return false;
  return true;
}

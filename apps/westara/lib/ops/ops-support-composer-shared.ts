/**
 * Composer gate for Hilfe & Kontakt.
 * A reply opens a confirm sheet. A note saves on the first click.
 */

export const OPS_SUPPORT_REPLY_PREVIEW_MAX = 240;

export type OpsSupportComposerIntent =
  | "confirm-reply"
  | "save-note"
  | "blocked";

/** What the composer form does. A reply never sends on this step. */
export function opsSupportComposerIntent(input: {
  mode: "reply" | "note";
  body: string;
  spam: boolean;
  pending: boolean;
}): OpsSupportComposerIntent {
  const text = input.body.trim();
  if (input.pending || text.length === 0) return "blocked";
  if (input.mode === "note") return "save-note";
  if (input.spam) return "blocked";
  return "confirm-reply";
}

/** Short body shown on the send sheet. Keeps line breaks. */
export function opsSupportReplyPreview(
  body: string,
  max: number = OPS_SUPPORT_REPLY_PREVIEW_MAX,
): string {
  const text = body.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

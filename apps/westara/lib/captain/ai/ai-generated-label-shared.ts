/**
 * Open/close state for the "KI" chip popover (`AiGeneratedTag`).
 *
 * Legal T2: tap, click or keyboard focus opens the short line; a `title`
 * attribute alone is not enough. A mouse click fires focus first and then a
 * press, so a press right after a focus-open keeps the popover open instead
 * of toggling it shut again.
 */

export const AI_TAG_FOCUS_PRESS_GRACE_MS = 500;

export type AiTagOpenState = {
  open: boolean;
  /** When focus opened the popover (ms epoch); null when opened otherwise. */
  focusOpenedAt: number | null;
};

export type AiTagOpenEvent =
  | { type: "focus" }
  | { type: "press" }
  | { type: "dismiss" };

export const AI_TAG_INITIAL_STATE: AiTagOpenState = {
  open: false,
  focusOpenedAt: null,
};

export function reduceAiTagOpen(
  state: AiTagOpenState,
  event: AiTagOpenEvent,
  now: number,
): AiTagOpenState {
  switch (event.type) {
    case "focus":
      return state.open ? state : { open: true, focusOpenedAt: now };
    case "press": {
      const justFocused =
        state.open &&
        state.focusOpenedAt != null &&
        now - state.focusOpenedAt < AI_TAG_FOCUS_PRESS_GRACE_MS;
      if (justFocused) return { open: true, focusOpenedAt: null };
      return { open: !state.open, focusOpenedAt: null };
    }
    case "dismiss":
      return AI_TAG_INITIAL_STATE;
  }
}

/**
 * Base UI `onOpenChange` reason → chip event. Opening only ever comes from our
 * own press/focus handling; every other reason closes.
 */
export function aiTagEventFromOpenChange(
  open: boolean,
  reason: string | undefined,
): AiTagOpenEvent {
  if (reason === "trigger-press") return { type: "press" };
  if (reason === "trigger-focus" && open) return { type: "focus" };
  return open ? { type: "press" } : { type: "dismiss" };
}

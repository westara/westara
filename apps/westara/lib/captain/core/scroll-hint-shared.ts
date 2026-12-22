/** Pure helpers for horizontal chip rails that fade on overflow. */

export const HORIZONTAL_SCROLL_OVERFLOW_EPSILON_PX = 1;

export type HorizontalScrollOverflowHint = "none" | "start" | "end" | "both";

/**
 * Which edges still have overflow — used as `data-scroll-overflow`.
 * `"end"` = more content to the right (fade the end). `"start"` = scrolled
 * away from the start (fade the start). `"none"` = no overflow (or both
 * edges already flush).
 */
export function resolveHorizontalScrollOverflowHint(input: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  epsilon?: number;
}): HorizontalScrollOverflowHint {
  const epsilon = input.epsilon ?? HORIZONTAL_SCROLL_OVERFLOW_EPSILON_PX;
  const maxScroll = input.scrollWidth - input.clientWidth;
  if (maxScroll <= epsilon) return "none";
  const atStart = input.scrollLeft <= epsilon;
  const atEnd = input.scrollLeft >= maxScroll - epsilon;
  if (atStart) return "end";
  if (atEnd) return "start";
  return "both";
}

/** Child left edge in the container's scroll-content coordinates. */
export function childStartInScrollContent(input: {
  containerLeft: number;
  childLeft: number;
  scrollLeft: number;
}): number {
  return input.childLeft - input.containerLeft + input.scrollLeft;
}

/**
 * Next `scrollLeft` so `child` sits fully inside the padded viewport.
 * Clamped to the scroll range. No-op when already in view.
 */
export function nextInlineScrollLeftToRevealChild(input: {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  childStart: number;
  childSize: number;
  paddingStart?: number;
  paddingEnd?: number;
}): number {
  const padStart = input.paddingStart ?? 0;
  const padEnd = input.paddingEnd ?? 0;
  const maxScroll = Math.max(0, input.scrollWidth - input.clientWidth);
  const viewStart = input.scrollLeft + padStart;
  const viewEnd = input.scrollLeft + input.clientWidth - padEnd;
  const childStart = input.childStart;
  const childEnd = input.childStart + input.childSize;

  let next = input.scrollLeft;
  if (childStart < viewStart) {
    next = childStart - padStart;
  } else if (childEnd > viewEnd) {
    next = childEnd + padEnd - input.clientWidth;
  }

  if (!Number.isFinite(next)) return input.scrollLeft;
  return Math.min(maxScroll, Math.max(0, next));
}

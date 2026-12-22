/**
 * Letzte Treffer stays inside the rule row. These deltas keep that row
 * in place on the rules page scroller (#main-content) when the preview
 * mounts or unmounts — including after the browser's scroll anchoring.
 */

/** Room left between the rule and the scrollport edge. */
export const BUDGET_RULE_PREVIEW_SCROLL_GAP_PX = 8;

/**
 * About four booking rows, and never more than half the visible screen.
 * The match list scrolls inside this cap. At either end, the rest of the
 * gesture scrolls the page (`overscroll-y-auto`).
 */
export const BUDGET_RULE_PREVIEW_LIST_CLASS =
  "max-h-[min(22rem,50dvh)] overflow-y-auto overscroll-y-auto pe-3 [scrollbar-gutter:stable]";

export type BudgetRulePreviewPin = {
  beforeTop: number;
  scrollerTop: number;
  scrollerBottom: number;
};

/**
 * Scroll delta after the preview collapses.
 * A rule that was on screen stays at the same spot. A rule the long list
 * had carried off screen is parked just inside the top of the scrollport.
 */
export function budgetRulePreviewCloseScrollDelta(input: {
  beforeTop: number;
  afterTop: number;
  scrollerTop: number;
  scrollerBottom: number;
  gapPx?: number;
}): number {
  const gap = input.gapPx ?? BUDGET_RULE_PREVIEW_SCROLL_GAP_PX;
  const headerVisible =
    input.beforeTop >= input.scrollerTop &&
    input.beforeTop < input.scrollerBottom;
  if (headerVisible) return input.afterTop - input.beforeTop;
  return input.afterTop - input.scrollerTop - gap;
}

/**
 * Scroll delta after the preview opens.
 * Undoes an anchoring jump back to `beforeTop` (null when there is nothing
 * to undo), then moves the least amount that reveals the capped panel
 * without pushing the rule header above the scrollport.
 */
export function budgetRulePreviewOpenScrollDelta(input: {
  beforeTop: number | null;
  rowTop: number;
  rowBottom: number;
  scrollerTop: number;
  scrollerBottom: number;
  gapPx?: number;
}): number {
  const gap = input.gapPx ?? BUDGET_RULE_PREVIEW_SCROLL_GAP_PX;
  const undo = input.beforeTop == null ? 0 : input.rowTop - input.beforeTop;
  const predictedTop = input.rowTop - undo;
  const predictedBottom = input.rowBottom - undo;
  const overflowBottom = predictedBottom - input.scrollerBottom;
  const roomAbove = predictedTop - input.scrollerTop;
  if (overflowBottom > gap) {
    const nudge = Math.min(overflowBottom + gap, Math.max(0, roomAbove - gap));
    return undo + nudge;
  }
  if (predictedTop < input.scrollerTop + gap) {
    return undo + (predictedTop - input.scrollerTop - gap);
  }
  return undo;
}

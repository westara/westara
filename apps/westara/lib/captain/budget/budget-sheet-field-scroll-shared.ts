/**
 * How far to move a sheet scroller so a focused field stays in view
 * above the footer once the soft keyboard has shortened the sheet.
 */

export function sheetFieldScrollDelta(args: {
  fieldTop: number;
  fieldBottom: number;
  scrollerTop: number;
  scrollerBottom: number;
  marginPx?: number;
}): number {
  const margin = args.marginPx ?? 12;
  const above = args.fieldTop - args.scrollerTop;
  const below = args.fieldBottom - args.scrollerBottom;
  const topHidden = above < margin;
  const bottomHidden = below > -margin;
  const fieldHeight = args.fieldBottom - args.fieldTop;
  const viewHeight = args.scrollerBottom - args.scrollerTop;
  if (fieldHeight > viewHeight - margin * 2) {
    return bottomHidden ? below + margin : 0;
  }
  if (topHidden) return above - margin;
  if (bottomHidden) return below + margin;
  return 0;
}

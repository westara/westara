/** Long calculator schedules start folded to this many rows. */
export const CALCULATOR_TABLE_FOLDED_ROWS = 10;

/**
 * Rows to show while folded, or null when the table should not fold.
 * Never folds away the highlighted row (`lastEmphasisIndex`, -1 for none),
 * and never hides just one or two rows behind a button.
 */
export function calculatorTableFoldedCount(
  rowCount: number,
  lastEmphasisIndex: number,
): number | null {
  const count = Math.max(CALCULATOR_TABLE_FOLDED_ROWS, lastEmphasisIndex + 1);
  return rowCount > count + 2 ? count : null;
}

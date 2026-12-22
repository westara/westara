/**
 * Actuals desktop inbox column widths (table-layout:fixed).
 *
 * Kategorie and Empfänger size to the longest visible label. Konto is the
 * leftover, so a wide table spends empty space on the account line instead
 * of cutting it while Empfänger sits half empty. A long payee still caps
 * and truncates so Konto keeps a share.
 */

/**
 * Floor so a short label ("Abos") still leaves the Kategorie header + sort
 * glyph on one line. Matches the old 10.5rem track once tile and padding
 * are included.
 */
export const BUDGET_INBOX_CATEGORY_COL_CH_MIN = 12;

/** Custom category labels are stored up to 48 characters. */
export const BUDGET_INBOX_CATEGORY_COL_CH_MAX = 48;

/**
 * 32px category tile (`size-8`) + `gap-2` + cell `sm:px-4`.
 * `ch` is already wider than most letters, so the label gets no extra pad.
 * The desktop inbox renders at ≥768px, so the sm padding applies.
 */
export const BUDGET_INBOX_CATEGORY_COL_CHROME_REM = 4.5;

/** Floor so the Konto header still fits when the helper is used as a minimum. */
export const BUDGET_INBOX_ACCOUNT_COL_CH_MIN = 8;

/** Cap kept for the helper. The desktop column itself is leftover, not this cap. */
export const BUDGET_INBOX_ACCOUNT_COL_CH_MAX = 18;

/** Floor so "From / payee" and the sort mark stay on one line. */
export const BUDGET_INBOX_PAYEE_COL_CH_MIN = 16;

/** Cap so a long merchant name still leaves room for the account line. */
export const BUDGET_INBOX_PAYEE_COL_CH_MAX = 36;

/** Logo (when present) + gap + cell pad. Same chrome as the category tile. */
export const BUDGET_INBOX_PAYEE_COL_CHROME_REM = 4.5;

/** Matches inbox cell `px-3.5 sm:px-4`. */
export const BUDGET_INBOX_ACCOUNT_COL_PAD_REM = 2;

export function budgetInboxAccountColumnCh(
  lines: readonly (string | null | undefined)[],
): number {
  let longest = 0;
  for (const line of lines) {
    const n = line?.trim().length ?? 0;
    if (n > longest) longest = n;
  }
  return Math.min(
    BUDGET_INBOX_ACCOUNT_COL_CH_MAX,
    Math.max(BUDGET_INBOX_ACCOUNT_COL_CH_MIN, longest),
  );
}

/** CSS width for the Konto `<col>` — `ch` of the table body type + cell pad. */
export function budgetInboxAccountColumnWidth(
  lines: readonly (string | null | undefined)[],
): string {
  return `calc(${budgetInboxAccountColumnCh(lines)}ch + ${BUDGET_INBOX_ACCOUNT_COL_PAD_REM}rem)`;
}

export function budgetInboxPayeeColumnCh(
  lines: readonly (string | null | undefined)[],
): number {
  let longest = 0;
  for (const line of lines) {
    const n = line?.trim().length ?? 0;
    if (n > longest) longest = n;
  }
  return Math.min(
    BUDGET_INBOX_PAYEE_COL_CH_MAX,
    Math.max(BUDGET_INBOX_PAYEE_COL_CH_MIN, longest),
  );
}

/** CSS width for the Empfänger `<col>` — label `ch` + logo, gap, and cell pad. */
export function budgetInboxPayeeColumnWidth(
  lines: readonly (string | null | undefined)[],
): string {
  return `calc(${budgetInboxPayeeColumnCh(lines)}ch + ${BUDGET_INBOX_PAYEE_COL_CHROME_REM}rem)`;
}

export function budgetInboxCategoryColumnCh(
  labels: readonly (string | null | undefined)[],
): number {
  let longest = 0;
  for (const line of labels) {
    const n = line?.trim().length ?? 0;
    if (n > longest) longest = n;
  }
  return Math.min(
    BUDGET_INBOX_CATEGORY_COL_CH_MAX,
    Math.max(BUDGET_INBOX_CATEGORY_COL_CH_MIN, longest),
  );
}

/** CSS width for the Kategorie `<col>` — label `ch` + tile, gap, and cell pad. */
export function budgetInboxCategoryColumnWidth(
  labels: readonly (string | null | undefined)[],
): string {
  return `calc(${budgetInboxCategoryColumnCh(labels)}ch + ${BUDGET_INBOX_CATEGORY_COL_CHROME_REM}rem)`;
}

/** Below this width the bookings table folds Category under the payee. */
export const BUDGET_INBOX_COMPACT_MAX_PX = 880;

/** Null (not measured yet) keeps the full table. */
export function budgetInboxTableIsCompact(width: number | null): boolean {
  return width != null && width > 0 && width < BUDGET_INBOX_COMPACT_MAX_PX;
}

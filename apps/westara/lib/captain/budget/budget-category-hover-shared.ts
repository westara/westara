/**
 * Pure hover text for Actuals category cells.
 * Reuses the same short definitions as Budget (`categoryHints`) — no plan meta.
 */

/** Prefer definition-only tips; omit empty / whitespace. */
export function buildBudgetCategoryHoverText(
  categoryHint: string | null | undefined,
): string | null {
  const hint = categoryHint?.trim();
  return hint ? hint : null;
}

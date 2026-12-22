/**
 * Unit price (Kurs) for logbook rows.
 * - Equities: explicit trade price when set
 * - Cash: 1 for base cash; base-per-native (FX) for multi-fiat when derivable
 * - BTC / assets: portfolio-base cost per unit when price missing
 *
 * Net-of-fee unit price is intentionally not shown in the table — fees/tax have
 * their own columns, and exits already surface net realized P&L under trade value.
 */

export function deriveLogbookUnitPrice(input: {
  quantity: number;
  /** Absolute portfolio-base amount (cost / settlement). */
  amountBase: number;
  explicitPrice?: number | null;
}): number | null {
  const explicit = input.explicitPrice;
  if (explicit != null && Number.isFinite(explicit) && explicit > 0) {
    return explicit;
  }
  const qty = Math.abs(input.quantity);
  const base = Math.abs(input.amountBase);
  if (!(qty > 0) || !(base > 0)) return null;
  const unit = base / qty;
  return Number.isFinite(unit) && unit > 0 ? unit : null;
}

/** Display helper: stored price or derived from qty × base amount. */
export function resolveLogbookDisplayPrice(row: {
  price?: number | null;
  quantity: number;
  amountEur: number;
}): number | null {
  return deriveLogbookUnitPrice({
    quantity: row.quantity,
    amountBase: row.amountEur,
    explicitPrice: row.price,
  });
}

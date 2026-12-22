/**
 * A booked fee or tax in the base currency, the way the import stores it:
 * the stored base value first; else the native value when the booking is
 * already in the base currency; else native × the booking's FX rate. A
 * foreign booking without a usable rate counts as 0, never as base money.
 * `fx_rate` defaults to 1 in the table, so a foreign booking at exactly 1
 * means "never set", not a real rate.
 */
export function bookedAmountInBase(input: {
  base: number | null;
  native: number | null;
  currency: string | null;
  fxRate: number | null;
  baseCurrency: string;
}): number {
  if (input.base != null && Number.isFinite(input.base)) return input.base;
  const native =
    input.native != null && Number.isFinite(input.native) ? input.native : 0;
  const currency = input.currency?.trim().toUpperCase() ?? "";
  if (currency === input.baseCurrency.trim().toUpperCase()) return native;
  const rate = input.fxRate;
  if (rate == null || !Number.isFinite(rate) || rate <= 0 || rate === 1) {
    return 0;
  }
  return native * rate;
}

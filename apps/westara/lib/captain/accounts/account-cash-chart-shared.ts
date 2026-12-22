/**
 * Konto-sheet saldo chart: the ledger series is the net quantity of the
 * account's native cash symbol (GET /api/fleet/position, assetClass cash),
 * so it is denominated in the account currency. The seed drawn while loading,
 * or when the ledger has no saldo yet, must be in that same currency.
 *
 * `totalValue` is in the home currency (holdings.marketValue), so it is only a
 * valid seed when the account currency is the home currency.
 */
export type AccountCashChartSeedInput = {
  /** Normalized account currency, or null when unknown. */
  nativeCode: string | null;
  /** Home (portfolio base) currency. */
  baseCode: string;
  /** Hero value in the home currency. */
  totalValue: number;
  /** Open quantity of the native cash symbol, in the account currency. */
  nativeCashBalance?: number | null;
};

export type AccountCashChartSeed = {
  /** Currency of both the ledger request and the seed. */
  currency: string;
  /** Seed saldo in `currency`; NaN when no same-currency figure is known. */
  balance: number;
};

export function accountCashChartSeed(
  input: AccountCashChartSeedInput,
): AccountCashChartSeed {
  const currency = input.nativeCode?.trim().toUpperCase() || "EUR";
  const base = input.baseCode.trim().toUpperCase();
  if (
    input.nativeCashBalance != null &&
    Number.isFinite(input.nativeCashBalance)
  ) {
    return { currency, balance: input.nativeCashBalance };
  }
  if (currency === base) {
    return { currency, balance: input.totalValue };
  }
  return { currency, balance: Number.NaN };
}

import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";

type CashIdentityRow = {
  accountName?: string | null;
  name?: string | null;
  symbol?: string | null;
  currency?: string | null;
};

/** ISO code for the cash line — same short language as Bridge legend EUR/USD. */
export function cashCurrencyCode(row: CashIdentityRow): string {
  const fromCurrency = normalizeFleetCurrency(row.currency ?? "", "");
  if (fromCurrency) return fromCurrency;
  const sym = row.symbol?.trim().toUpperCase() ?? "";
  if (/^[A-Z]{3}$/.test(sym) && sym !== "CASH") return sym;
  return sym || "—";
}

/**
 * Account label — omit instrument name when it only restates the currency.
 */
export function cashAccountLine(
  row: CashIdentityRow,
  code: string = cashCurrencyCode(row),
): string | null {
  const account = row.accountName?.trim() ?? "";
  const name = row.name?.trim() ?? "";
  const nameIsCode =
    !name ||
    name.toUpperCase() === code ||
    name.toUpperCase() === "CASH" ||
    name === account;

  if (account && !nameIsCode) return `${account} · ${name}`;
  if (account) return account;
  if (!nameIsCode) return name;
  return null;
}

export function cashAccountLabel(row: CashIdentityRow): string {
  return cashAccountLine(row) ?? cashCurrencyCode(row);
}

import { formatPrice } from "@/lib/captain/core/formatters";

/**
 * Native fee/tax footer. Totals sum trade-currency units (possibly mixed).
 * One ISO code → format in that code; mixed or unknown → em dash (do not
 * relabel as portfolio base).
 *
 * Keep this off logbook-table-shared: that file mixes local exports with a
 * re-export, and Turbopack client bundles can leave new locals undefined.
 */
export function formatLogbookNativeMoneyTotal(
  amount: number,
  currencies: readonly string[] | undefined,
  formatLocale?: string,
): string {
  const codes = [
    ...new Set(
      (currencies ?? [])
        .map((code) => code.trim().toUpperCase())
        .filter((code) => /^[A-Z]{3}$/.test(code) && code !== "BTC"),
    ),
  ];
  if (codes.length !== 1) return "—";
  return formatPrice(amount, formatLocale, codes[0]);
}

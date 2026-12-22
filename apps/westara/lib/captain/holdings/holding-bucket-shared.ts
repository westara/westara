/**
 * Single holding sleeve classifier: account type first, then asset class /
 * symbol. Every Bridge / Fleet / treasury / AI cash-or-debt check routes here.
 */

import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";

export type HoldingBucket = "cash" | "debt" | "securities" | "other";

export type HoldingBucketInput = {
  accountType?: string | null;
  assetClass?: string | null;
  symbol?: string | null;
};

/**
 * - credit_card → debt (never cash, never securities)
 * - cash class, or cash symbol (EUR/USD/…) → cash
 * - asset class other (non-card) → other
 * - everything else → securities
 *
 * Missing accountType falls back to symbol / asset class — never silently to
 * securities for an EUR/CASH symbol (that used to hide card debt as equity).
 */
export function classifyHoldingBucket(
  input: HoldingBucketInput,
): HoldingBucket {
  if (input.accountType === "credit_card") return "debt";

  const assetClass = (input.assetClass ?? "").trim().toLowerCase();
  if (assetClass === "cash") return "cash";

  const symbol = input.symbol ?? "";
  if (isLogbookCashSymbol(symbol)) return "cash";

  if (assetClass === "other") return "other";
  return "securities";
}

export function isHoldingCashBucket(input: HoldingBucketInput): boolean {
  return classifyHoldingBucket(input) === "cash";
}

export function isHoldingDebtBucket(input: HoldingBucketInput): boolean {
  return classifyHoldingBucket(input) === "debt";
}

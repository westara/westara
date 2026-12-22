/**
 * Type pill wash — buy/sell keep money-in/out color; everything else is chrome.
 */

export const TRANSACTION_TYPE_BADGE_MUTED =
  "border-border/80 bg-muted/40 text-muted-foreground";

export const TRANSACTION_TYPE_BADGE_BUY =
  "border-[color-mix(in_srgb,var(--tx-buy)_35%,transparent)] bg-[var(--tx-buy-bg)] text-[var(--tx-buy)]";

export const TRANSACTION_TYPE_BADGE_SELL =
  "border-[color-mix(in_srgb,var(--tx-sell)_35%,transparent)] bg-[var(--tx-sell-bg)] text-[var(--tx-sell)]";

export function transactionTypeBadgeClass(type: string): string {
  if (type === "buy") return TRANSACTION_TYPE_BADGE_BUY;
  if (type === "sell") return TRANSACTION_TYPE_BADGE_SELL;
  return TRANSACTION_TYPE_BADGE_MUTED;
}

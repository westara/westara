/**
 * Phone Depotumsätze amount tone.
 * A buy is cash leaving, not a loss. Fees and real losses use the loss token.
 * Sales and dividends use the existing gain token (gold).
 */

export type LogbookMobileAmountTone = "neutral" | "inflow" | "loss" | "muted";

const NEUTRAL_CASH_OUT = new Set([
  "buy",
  "transfer_out",
  "opening_balance",
  "stock_split",
  "snapshot",
]);

export function logbookMobileAmountTone(row: {
  transactionType: string;
  amountEur: number;
}): LogbookMobileAmountTone {
  const type = row.transactionType;
  if (type === "fee") return row.amountEur === 0 ? "muted" : "loss";
  if (NEUTRAL_CASH_OUT.has(type)) return "neutral";
  if (row.amountEur > 0) return "inflow";
  if (row.amountEur < 0) return "loss";
  return "muted";
}

/** Existing gain/loss tokens. Neutral cash stays foreground. */
export function logbookMobileAmountClass(
  tone: LogbookMobileAmountTone,
): string {
  switch (tone) {
    case "inflow":
      return "text-[var(--captain-gold)]";
    case "loss":
      return "text-[var(--captain-crimson)]";
    case "muted":
      return "text-muted-foreground";
    default:
      return "text-foreground";
  }
}

/**
 * Realized gain or loss on an exit row.
 * Cash proceeds stay on their own tone. A sale that lost money is crimson.
 */
export function logbookMobileRealizedClass(
  value: number | null | undefined,
): string {
  if (value == null || value === 0) return "text-muted-foreground";
  return value > 0
    ? "text-[var(--captain-gold)]"
    : "text-[var(--captain-crimson)]";
}

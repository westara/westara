import { parseGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import type { ReceivableEventKind } from "@/lib/captain/receivables/receivable-types-shared";

/**
 * Cash the captain typed. Accepts `5000`, `5000,00`, and `5.000,50`.
 * More than two decimal places is rejected. Zero and blank are rejected.
 */
export function parseReceivableAmount(raw: string): number | null {
  const parsed = parseGermanMoneyInput(raw);
  if (parsed == null || parsed <= 0) return null;
  const scaled = parsed * 100;
  const cents = Math.round(scaled);
  if (Math.abs(scaled - cents) > 1e-4) return null;
  return cents / 100;
}

/** Interest percent. Comma or dot, two decimals, no thousands groups. */
export function parseReceivableRate(raw: string): number | null {
  const normalized = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

/** Amount, date, and currency stay put once anything follows the payout. */
export function receivablePayoutLocked(
  events: readonly { kind: string }[],
): boolean {
  return events.length !== 1 || events[0]?.kind !== "payout";
}

export function receivableEventLabelKey(
  kind: ReceivableEventKind,
):
  | "eventPayout"
  | "eventRepayment"
  | "eventInterest"
  | "eventForgiveness"
  | "eventWriteOff"
  | "eventAdjustment" {
  switch (kind) {
    case "payout":
      return "eventPayout";
    case "repayment":
      return "eventRepayment";
    case "interest":
      return "eventInterest";
    case "forgiveness":
      return "eventForgiveness";
    case "write_off":
      return "eventWriteOff";
    default:
      return "eventAdjustment";
  }
}

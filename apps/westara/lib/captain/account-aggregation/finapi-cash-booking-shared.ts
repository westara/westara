/**
 * finAPI `type` is the bank's own Buchungstext ("GA", "Geldautomat",
 * "Lastschrift"), or a short English enum. ATM labels must survive so
 * Autopilot can see Sparkasse and ING, not only a Volksbank purpose line.
 */

import { cashWithdrawalBookingMemo } from "@/lib/captain/budget/budget-cash-withdrawal-shared";

const FINAPI_CASH_TYPE_KEY = new Set([
  "directdebit",
  "debit",
  "transfer",
  "credit",
  "atm",
  "cashwithdrawal",
  "charge",
  "fee",
  "interest",
  "unknown",
]);

function finapiCashTypeKey(raw: string): string {
  return raw.replace(/[\s_-]+/g, "").toLowerCase();
}

export function isKnownFinapiCashType(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return FINAPI_CASH_TYPE_KEY.has(finapiCashTypeKey(raw));
}

/**
 * German booking label the resolver can drop, or an ATM memo it must keep.
 * Unknown bank text is kept only when it names the machine.
 */
export function mapFinapiCashBookingType(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const atm = cashWithdrawalBookingMemo(raw);
  if (atm) return atm;
  const key = finapiCashTypeKey(raw);
  if (key === "directdebit" || key === "debit") return "Lastschrift";
  if (key === "transfer" || key === "credit") return "Überweisung";
  if (key === "cashwithdrawal") return "Cash withdrawal";
  if (key === "charge" || key === "fee") return "Entgelt";
  if (key === "interest") return "Gutschrift";
  return null;
}

/** ATM word wins when it sits in additionalInformation instead of type. */
export function finapiCashBookingType(
  typeLabel: string | null | undefined,
  extra: string | null | undefined,
): string | null {
  const fromType = mapFinapiCashBookingType(typeLabel);
  const fromExtra = cashWithdrawalBookingMemo(extra);
  if (fromExtra && !cashWithdrawalBookingMemo(fromType)) return fromExtra;
  return fromType;
}

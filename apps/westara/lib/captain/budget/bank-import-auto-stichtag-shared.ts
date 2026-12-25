import {
  type BankImportFleetCashEligibility,
  isIsoDateString,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import type { StatementIntegrityStatus } from "@/lib/captain/budget/budget-statement-integrity-shared";
import { formatEur } from "@/lib/captain/core/formatters";

export type BankImportAutoStichtagSkipReason =
  | "switch_off"
  | "card_slips"
  | "not_eligible"
  | "card_account"
  | "not_balanced"
  | "no_period_end"
  | "not_newer";

export type BankImportAutoStichtagDecision =
  | { advance: true; closing: number; asOfDate: string }
  | { advance: false; reason: BankImportAutoStichtagSkipReason };

/**
 * Auto-Stichtag after a bank import: the statement closing as of period end
 * becomes the cash snapshot only when the Fleet-cash eligibility passed
 * (bank_cash, EUR, one statement, not a card statement, not stale), the
 * target is not a card account, the file check is balanced, and the period
 * end is later than the current Stichtag (none yet: first Stichtag).
 * Backfill, card and stale files never move the Stichtag. A switch the user
 * turned off (S2-2) and a file whose lines are card slips, even when the
 * file is named as a Giro (S3-7), never advance it either. Default is on.
 *
 * A balance the bank printed in a CSV (`printedByBank`) has no opening to
 * check against, so the balanced check does not apply. Every other guard does.
 */
export function decideBankImportAutoStichtag(input: {
  eligibility: BankImportFleetCashEligibility;
  /** File-only check: opening + Σ rows = closing. */
  fileStatus: StatementIntegrityStatus | null | undefined;
  periodEnd: string | null | undefined;
  storedOpeningAsOf: string | null | undefined;
  /** The user switched "set balance" off (this import or remembered). */
  switchIntentionallyOff?: boolean;
  /** The file's lines read as card slips (S3-7: never moves the Stichtag). */
  statementCardSlips?: boolean;
  /** The figure is the bank's own printed balance; `periodEnd` is its day. */
  printedByBank?: boolean;
}): BankImportAutoStichtagDecision {
  const { eligibility } = input;
  if (input.switchIntentionallyOff) {
    return { advance: false, reason: "switch_off" };
  }
  if (input.statementCardSlips) {
    return { advance: false, reason: "card_slips" };
  }
  if (!eligibility.eligible || eligibility.closing == null) {
    return { advance: false, reason: "not_eligible" };
  }
  if (eligibility.requiresCardConfirm) {
    return { advance: false, reason: "card_account" };
  }
  if (input.fileStatus !== "balanced" && input.printedByBank !== true) {
    return { advance: false, reason: "not_balanced" };
  }
  const periodEnd = isIsoDateString(input.periodEnd)
    ? (input.periodEnd as string).slice(0, 10)
    : null;
  if (!periodEnd) return { advance: false, reason: "no_period_end" };
  const stored = isIsoDateString(input.storedOpeningAsOf)
    ? (input.storedOpeningAsOf as string).slice(0, 10)
    : null;
  if (stored != null && periodEnd <= stored) {
    return { advance: false, reason: "not_newer" };
  }
  return { advance: true, closing: eligibility.closing, asOfDate: periodEnd };
}

/**
 * The switch counts as off only when the user chose it: turned off in this
 * import, or remembered off for the account. Untouched with no pref = on.
 */
export function bankImportFleetCashSwitchIntentionallyOff(input: {
  edited: boolean;
  draft: boolean;
  remembered: boolean | null | undefined;
}): boolean {
  return input.edited ? !input.draft : input.remembered === false;
}

/** Statement balances and gaps show cents (S2-3): a 0,40 € gap is not "0 €". */
export function formatBankImportStatementAmount(
  value: number,
  formatLocale: string,
): string {
  return formatEur(value, true, formatLocale);
}

/**
 * Signed difference for the change line ("+200,00 €", "−12,40 €", "±0,00 €"
 * is never shown: an unchanged figure has no change line). No copy key: the
 * sign and the currency read the same in every locale.
 */
export function formatBankImportSignedDifference(
  value: number,
  formatLocale: string,
): string {
  const text = formatBankImportStatementAmount(value, formatLocale);
  return value > 0 ? `+${text}` : text;
}

export function bankImportShouldRememberFleetCashPref(input: {
  edited: boolean;
  switchOn: boolean;
}): boolean {
  return input.edited || input.switchOn;
}

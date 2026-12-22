/**
 * Card vs Giro from the statement itself, not from an account name.
 *
 * A VR card CAMT names only the holder and looks like a Giro file; its booking
 * codes are not a card signal either. Its IBAN is: at German cooperative banks
 * (Volksbank / Raiffeisenbank, BLZ banking-group digit 6 or 9) the credit-card
 * account number is `900` + the customer stem and the current account is
 * `0…` with the same tail. Any other bank or prefix is unknown (null), so
 * callers keep their existing behaviour.
 */

import {
  isValidIbanFormat,
  normalizeIban,
} from "@/lib/captain/accounts/account-iban-shared";

export type BankImportProductKind = "card" | "giro";

/** 4th BLZ digit of the cooperative banking group (Genossenschaftsbanken). */
const COOPERATIVE_BANK_GROUP_DIGITS: ReadonlySet<string> = new Set(["6", "9"]);

/** Card or Giro from a full German IBAN. Null when not clearly one of them. */
export function bankImportIbanProductKind(
  iban: string | null | undefined,
): BankImportProductKind | null {
  if (!isValidIbanFormat(iban)) return null;
  const normalized = normalizeIban(iban);
  if (normalized?.length !== 22 || !normalized.startsWith("DE")) return null;
  const sortCode = normalized.slice(4, 12);
  if (!COOPERATIVE_BANK_GROUP_DIGITS.has(sortCode.charAt(3))) return null;
  const accountNumber = normalized.slice(12);
  if (accountNumber.startsWith("900")) return "card";
  if (accountNumber.startsWith("0")) return "giro";
  return null;
}

/** Both kinds known and different: not the same bank account. */
export function bankImportProductKindsConflict(
  left: BankImportProductKind | null | undefined,
  right: BankImportProductKind | null | undefined,
): boolean {
  return Boolean(left && right && left !== right);
}

/**
 * An account the captain typed in has a balance but no IBAN, so the bank's copy
 * of it cannot be recognised by number. Left alone it is created a second time
 * and the same money counts twice.
 *
 * Client-safe. No vendor, DB, or React.
 */

import {
  bankAisHoldersLikelySamePerson,
  usableAisDisplayName,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  type BankAisRemoteKind,
  bankAisCurrenciesConflict,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { savingsPotNameMatch } from "@/lib/captain/budget/savings-shared";

export type BankAisTypedAccountRow = {
  id: string;
  userId?: string | null;
  name?: string | null;
  iban?: string | null;
  ibanLast4?: string | null;
  hasStoredFullIban?: boolean | null;
  nativeCurrency?: string | null;
  accountType?: string | null;
  ownerLabel?: string | null;
  institutionName?: string | null;
  isActive?: boolean | null;
  isPortemonnaie?: boolean | null;
  savingsAccount?: boolean | null;
  hasBankLink?: boolean | null;
  hasEtoroConnect?: boolean | null;
  hasIbkrConnect?: boolean | null;
  hasWealthapiConnect?: boolean | null;
};

export type BankAisTypedRemote = {
  kind?: BankAisRemoteKind | null;
  displayName?: string | null;
  holderName?: string | null;
  institutionName?: string | null;
  /** Known on the server. The assignment sheet does not carry it. */
  currency?: string | null;
};

/** The name the first-balance question saves, in every app language. */
export const BANK_AIS_PLAIN_GIRO_NAMES: ReadonlySet<string> = new Set([
  "lønkonto",
  "girokonto",
  "τρεχούμενος λογαριασμός",
  "checking account",
  "cuenta corriente",
  "compte courant",
  "conto corrente",
  "betaalrekening",
  "rachunek bieżący",
  "conta à ordem",
  "текущий счёт",
]);

function textKey(raw: string | null | undefined): string {
  return raw?.replace(/\s+/g, " ").trim().toLocaleLowerCase() ?? "";
}

/** Typed by hand: money at a bank, no number, and no source that fills it. */
export function bankAisIsTypedAccount(row: BankAisTypedAccountRow): boolean {
  return (
    (row.accountType ?? "bank_cash") === "bank_cash" &&
    row.isActive !== false &&
    !row.isPortemonnaie &&
    !row.iban?.trim() &&
    !row.ibanLast4?.trim() &&
    !row.hasStoredFullIban &&
    !row.hasBankLink &&
    !row.hasEtoroConnect &&
    !row.hasIbkrConnect &&
    !row.hasWealthapiConnect
  );
}

/** Typed accounts that may be this bank account. Never another person's. */
export function listTypedAccountsForAisRemote<
  T extends BankAisTypedAccountRow,
>(input: {
  remote: BankAisTypedRemote;
  accounts: readonly T[];
  takenIds?: ReadonlySet<string>;
  /** Whose bank login this is. Omitted when the list is already theirs. */
  ownerUserId?: string | null;
}): T[] {
  const { remote } = input;
  if (remote.kind !== "cash" && remote.kind !== "savings") return [];
  const product = textKey(usableAisDisplayName(remote.displayName));
  return input.accounts.filter((row) => {
    if (!bankAisIsTypedAccount(row) || input.takenIds?.has(row.id)) {
      return false;
    }
    if (input.ownerUserId && row.userId && row.userId !== input.ownerUserId) {
      return false;
    }
    if (bankAisCurrenciesConflict(remote.currency, row.nativeCurrency)) {
      return false;
    }
    if (
      row.ownerLabel?.trim() &&
      remote.holderName?.trim() &&
      !bankAisHoldersLikelySamePerson(row.ownerLabel, remote.holderName)
    ) {
      return false;
    }
    if (product && textKey(row.name) === product) return true;
    return remote.kind === "savings"
      ? row.savingsAccount === true && !isPlainGiro(row)
      : !savingsPotNameMatch(row);
  });
}

/**
 * The captain can tick Sparkonto on any account, so the switch alone does not
 * tell a Girokonto from savings. The name does.
 */
function isPlainGiro(row: BankAisTypedAccountRow): boolean {
  return BANK_AIS_PLAIN_GIRO_NAMES.has(textKey(row.name));
}

function namesTheBank(
  row: BankAisTypedAccountRow,
  institutionName: string | null | undefined,
): boolean {
  const bank = textKey(institutionName);
  if (bank.length < 3) return false;
  const own = textKey(row.institutionName);
  return own === bank || ` ${textKey(row.name)} `.includes(` ${bank} `);
}

function hasPlainName(
  row: BankAisTypedAccountRow,
  remote: BankAisTypedRemote,
): boolean {
  // A bank the captain named is not this one, or it would have matched above.
  if (row.institutionName?.trim()) return false;
  const name = textKey(row.name);
  if (!name) return false;
  if (name === textKey(usableAisDisplayName(remote.displayName))) return true;
  return remote.kind === "cash" && BANK_AIS_PLAIN_GIRO_NAMES.has(name);
}

/**
 * The one typed account this must be, or null when the captain has to say.
 * It names the bank, or it is the only one and carries just a plain name.
 * Without a known currency only a euro account is certain enough.
 */
export function pickTypedAccountForAisRemote<T extends BankAisTypedAccountRow>(
  candidates: readonly T[],
  remote: BankAisTypedRemote,
): T | null {
  // "ING" with the switch on may be a Girokonto: for savings, ask.
  const named = candidates.filter(
    (row) =>
      namesTheBank(row, remote.institutionName) &&
      (remote.kind !== "savings" || savingsPotNameMatch(row)),
  );
  const only = candidates.length === 1 ? candidates[0] : null;
  const picked =
    named.length === 1
      ? named[0]
      : only && hasPlainName(only, remote)
        ? only
        : null;
  return picked &&
    !bankAisCurrenciesConflict(remote.currency ?? "EUR", picked.nativeCurrency)
    ? picked
    : null;
}

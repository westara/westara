/**
 * Import-run label helpers for Actuals bank import.
 * Default: locale-aware date + time when the captain leaves the label blank.
 */

import { inferAggregationKindFromProductName } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  accountKnownBank,
  type KnownBank,
} from "@/lib/captain/accounts/account-bank-name-shared";
import {
  ibanLast4 as ibanLast4FromRaw,
  isValidIbanFormat,
  normalizeIban as normalizeStoredIban,
} from "@/lib/captain/accounts/account-iban-shared";
import { buildAisCaptainAccountName } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  type BankImportProductKind,
  bankImportIbanProductKind,
  bankImportProductKindsConflict,
} from "@/lib/captain/budget/bank-import-card-signal-shared";
import {
  type BankImportBalanceCandidate,
  type BankImportFileBalances,
  pickClosestBalanceAccountId,
  pickExactBalanceAccountId,
} from "@/lib/captain/budget/budget-import-account-balance-shared";
import { bankImportIbanMemoryKey } from "@/lib/captain/budget/budget-import-account-memory-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  protectNumericDisplay,
} from "@/lib/captain/core/formatters";

/** Matches budget_transactions.import_note max length. */
export const BUDGET_IMPORT_NOTE_MAX_LEN = 500;

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

function dateTimeFormatter(formatLocale: string): Intl.DateTimeFormat {
  let fmt = dateTimeFormatters.get(formatLocale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(formatLocale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    dateTimeFormatters.set(formatLocale, fmt);
  }
  return fmt;
}

/**
 * Calm run stamp for the Account-column tooltip — e.g. "16 Jul 2026, 14:32" (en-US)
 * or "16. Juli 2026, 14:32" (de-DE).
 */
export function formatBudgetImportRunLabel(
  when: Date = new Date(),
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string {
  if (Number.isNaN(when.getTime())) {
    return formatBudgetImportRunLabel(new Date(), formatLocale);
  }
  return protectNumericDisplay(dateTimeFormatter(formatLocale).format(when));
}

/**
 * Prefer a trimmed custom label; otherwise a file-derived default
 * (e.g. CAMT account name); otherwise date + time of the import.
 * Empty / whitespace → default stamp. Clamped to import_note max length.
 */
export function resolveBudgetImportRunLabel(
  userLabel: string | null | undefined,
  options?: {
    formatLocale?: string;
    now?: Date;
    /** CAMT Acct/Nm or Ownr/Nm — used when the field is left blank. */
    preferredDefault?: string | null;
  },
): string {
  const formatLocale = options?.formatLocale ?? DEFAULT_FORMAT_LOCALE;
  const now = options?.now ?? new Date();
  const custom = userLabel?.trim() ?? "";
  if (custom.length > 0) {
    return custom.slice(0, BUDGET_IMPORT_NOTE_MAX_LEN);
  }
  const preferred = options?.preferredDefault?.trim() ?? "";
  if (preferred.length > 0) {
    return preferred.slice(0, BUDGET_IMPORT_NOTE_MAX_LEN);
  }
  return formatBudgetImportRunLabel(now, formatLocale).slice(
    0,
    BUDGET_IMPORT_NOTE_MAX_LEN,
  );
}

/**
 * Default import-run label: the Westara account name as shown on /accounts
 * (picked account, or the name a create-from-file account will get). Never the
 * statement file's owner name. Empty when no account is known (date stamp applies).
 */
export function resolveBankImportDefaultLabel(input: {
  selectedAccountName?: string | null;
  createFromFileName?: string | null;
}): string {
  return (
    input.selectedAccountName?.trim() || input.createFromFileName?.trim() || ""
  );
}

/**
 * True when `note` is the auto date-time stamp (`16 Jul 2026, 14:32` /
 * `16. Aug. 2026, 10:39`) — hide from the Import cell, keep in tooltip.
 */
export function isBudgetImportRunStamp(
  note: string | null | undefined,
): boolean {
  const trimmed = note?.trim() ?? "";
  if (!trimmed || trimmed.length > 48) return false;
  return /\b20\d{2}\b/.test(trimmed) && /\d{1,2}:\d{2}/.test(trimmed);
}

export type BankImportAccountOption = {
  id: string;
  name: string;
  accountType: string;
  isActive: boolean;
  /** Normalized IBAN when known — preferred match key for CAMT/AIS. */
  iban?: string | null;
  /** Last four of IBAN when the full number is not stored. */
  ibanLast4?: string | null;
  institutionName?: string | null;
  /** Cash balance in `nativeCurrency`. Feeds the balance signal only. */
  nativeCashBalance?: number | null;
  nativeCurrency?: string | null;
};

export type BankImportAccountMatchSource =
  | "iban"
  | "iban_last4"
  | "name"
  | "create_from_file"
  | "remembered"
  | "remembered_iban"
  | "balance"
  | "bank"
  | "sole"
  | null;

/** Picker sentinel while a Giro is created from the statement on Save. */
export const BANK_IMPORT_CREATE_FROM_FILE_ID = "create:file";

export type BankImportCreateFromFileDraft = {
  name: string;
  accountType: "bank_cash";
  nativeCurrency: string;
  iban: string | null;
  ibanLast4: string | null;
  institutionName: string | null;
  ownerLabel: string | null;
};

export type BankImportAccountMatch = {
  id: string | null;
  source: BankImportAccountMatchSource;
};

function normalizeIban(value: string | null | undefined): string {
  return (value ?? "").replace(/[\s-]+/g, "").toUpperCase();
}

function ibanLast4(value: string | null | undefined): string | null {
  const normalized = normalizeIban(value);
  return normalized.length >= 4 ? normalized.slice(-4) : null;
}

export function accountLast4(
  account: Pick<BankImportAccountOption, "iban" | "ibanLast4">,
): string | null {
  const fromIban = isValidIbanFormat(account.iban)
    ? ibanLast4(account.iban)
    : null;
  if (fromIban) return fromIban;
  const stored = (account.ibanLast4 ?? "").replace(/\s+/g, "").toUpperCase();
  return stored.length === 4 ? stored : null;
}

/** Kreditkartenkonto / Visa card — not a Giro treasury host. */
export function isBankImportCardLikeAccountName(
  name: string | null | undefined,
): boolean {
  return inferAggregationKindFromProductName(name) === "card";
}

/**
 * Giro / Kontokorrent, or a savings product (Tagesgeld, Sparbuch, Festgeld).
 * A holder name ("Test Person") is neither this nor a card.
 */
export function isBankImportGiroOrSavingsLikeAccountName(
  name: string | null | undefined,
): boolean {
  if (isBankImportCardLikeAccountName(name)) return false;
  if (isBankImportSavingsLikeAccountName(name)) return true;
  if (inferAggregationKindFromProductName(name) === "cash") return true;
  return /\b(giro|girokonto|kontokorrent|checking)\b/.test(
    foldEuropeanLetters(name ?? ""),
  );
}

/**
 * Termineinlage, Tagesgeld, Sparbuch, Festgeld.
 * A bare "Giro" in the account name is not savings.
 */
function isBankImportSavingsLikeAccountName(
  name: string | null | undefined,
): boolean {
  if (inferAggregationKindFromProductName(name) === "savings") return true;
  const folded = foldEuropeanLetters(name ?? "");
  return /\b(sparbuch|festgeld)\b/.test(folded);
}

/**
 * Card or Giro of a statement: a product name first; the file IBAN only fills
 * an unknown name. The IBAN `0…` = Giro leg is weak (zero-padded short
 * account numbers at cooperative banks), so it never overrides a known card
 * name (#400 S2-1).
 */
export function bankImportStatementProductKind(input: {
  fileIban?: string | null;
  fileAccountName?: string | null;
}): BankImportProductKind | null {
  return (
    bankImportNamedProductKind(input.fileAccountName) ??
    bankImportIbanProductKind(input.fileIban)
  );
}

/**
 * Card or Giro of a Captain account: account type, then the product name,
 * then a full stored IBAN (legacy plaintext only; ciphertext is unknown).
 * The stored IBAN only fills an unknown name (#400 S2-1). A holder name or a
 * blank name is unknown.
 */
export function bankImportAccountProductKind(account: {
  accountType?: string | null;
  name?: string | null;
  iban?: string | null;
}): BankImportProductKind | null {
  if (account.accountType === "credit_card") return "card";
  return (
    bankImportNamedProductKind(account.name) ??
    bankImportIbanProductKind(account.iban)
  );
}

/** Card vs Giro/savings by product name. A holder name or blank is unknown. */
export function bankImportNamedProductKind(
  name: string | null | undefined,
): BankImportProductKind | null {
  if (isBankImportCardLikeAccountName(name)) return "card";
  if (isBankImportGiroOrSavingsLikeAccountName(name)) return "giro";
  return null;
}

/**
 * Active **Bank cash** accounts for the bank-import picker (name-sorted).
 * Brokerage / depot / BTC / etc. are excluded — statement lines and Fleet
 * closing balance only make sense on `bank_cash`.
 * Empty when the household has no cash accounts yet.
 */
export function accountsForBankImportPicker<T extends BankImportAccountOption>(
  accounts: readonly T[],
): T[] {
  return [...accounts]
    .filter(
      (account) =>
        account.isActive &&
        (account.accountType === "bank_cash" ||
          account.accountType === "credit_card"),
    )
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
}

/**
 * Manual Istwert picker: active cash only.
 * Loan/`other` shells may still host imported lines; edit keeps the stored host
 * even when it is not in this list. Depot / BTC never feed Actuals.
 */
export function accountsForActualsPicker<T extends BankImportAccountOption>(
  accounts: readonly T[],
): T[] {
  return accountsForBankImportPicker(accounts);
}

/** Soft default from an already-filtered picker pool. */
export function defaultAccountIdFromOptions(
  options: readonly { id: string }[],
  rememberedId?: string | null,
): string | null {
  if (options.length === 0) return null;
  if (rememberedId && options.some((account) => account.id === rememberedId)) {
    return rememberedId;
  }
  if (options.length === 1) return options[0]?.id ?? null;
  return null;
}

/**
 * Soft default for the account picker (cash-only pool):
 * 1. remembered id when still an active bank_cash account
 * 2. sole cash account (zero choice friction)
 * 3. otherwise null — multi-cash households opt in
 */
export function defaultBankImportAccountId(
  accounts: readonly BankImportAccountOption[],
  rememberedId?: string | null,
): string | null {
  return defaultAccountIdFromOptions(
    accountsForBankImportPicker(accounts),
    rememberedId,
  );
}

function normalizeAccountMatchKey(value: string): string {
  return foldEuropeanLetters(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Match a Captain account by normalized IBAN (exact).
 * Returns null when missing or ambiguous.
 */
export function matchBankImportAccountIdByIban(
  accounts: readonly BankImportAccountOption[],
  fileIban: string | null | undefined,
): string | null {
  const needle = normalizeIban(fileIban);
  if (!needle) return null;
  const pool = accountsForBankImportPicker(accounts).filter(
    (a) => normalizeIban(a.iban) === needle,
  );
  if (pool.length === 1) return pool[0]?.id ?? null;
  return null;
}

/**
 * Unique last-4 among cash accounts (full IBAN or stored ibanLast4).
 * VR products often share a customer-number tail. Drop the card unless the
 * file is a card statement (IBAN signal or card product name), then drop savings unless the file itself is
 * a savings product. One current account left wins. Null when still tied.
 */
export function matchBankImportAccountIdByIbanLast4(
  accounts: readonly BankImportAccountOption[],
  fileIban: string | null | undefined,
  fileAccountName?: string | null,
): string | null {
  const needle = ibanLast4(fileIban);
  if (!needle) return null;
  const pool = accountsForBankImportPicker(accounts).filter(
    (a) => accountLast4(a) === needle,
  );
  if (pool.length === 0) return null;
  const fileKind = bankImportStatementProductKind({
    fileIban,
    fileAccountName,
  });
  if (pool.length === 1) {
    const only = pool[0];
    // A card CAMT must not auto-pick the Giro on a shared tail, nor the reverse.
    if (
      !only ||
      bankImportProductKindsConflict(
        fileKind,
        bankImportAccountProductKind(only),
      )
    ) {
      return null;
    }
    return only.id;
  }
  // The file IBAN is the card signal when the bank has one (S2-8), else the
  // file name. A credit_card account is a card even with a holder name.
  const wantCard = fileKind === "card";
  const narrowed = pool.filter((a) =>
    wantCard
      ? bankImportAccountProductKind(a) === "card"
      : bankImportAccountProductKind(a) !== "card",
  );
  if (wantCard) {
    return narrowed.length === 1 ? (narrowed[0]?.id ?? null) : null;
  }
  if (narrowed.length === 0) return null;
  // A Tagesgeld file must not land on the Giro that shares the tail.
  if (isBankImportSavingsLikeAccountName(fileAccountName)) return null;
  const current = narrowed.filter(
    (account) => !isBankImportSavingsLikeAccountName(account.name),
  );
  if (current.length !== 1) return null;
  // An owner name is not a product. A savings account on the same tail stays blank.
  const savingsSharesTail = narrowed.some((account) =>
    isBankImportSavingsLikeAccountName(account.name),
  );
  const fileNamesCurrent =
    inferAggregationKindFromProductName(fileAccountName) === "cash";
  if (savingsSharesTail && !fileNamesCurrent) return null;
  return current[0]?.id ?? null;
}

/**
 * Match a Captain account to a CAMT account name (Acct/Nm or Ownr/Nm).
 * Exact normalized name first; then unique substring either way.
 * Returns null when ambiguous or no signal — never guesses among ties.
 */
export function matchBankImportAccountIdByName(
  accounts: readonly BankImportAccountOption[],
  fileAccountName: string | null | undefined,
  options?: { exact?: boolean },
): string | null {
  const needle = normalizeAccountMatchKey(fileAccountName ?? "");
  if (!needle) return null;
  const pool = accountsForBankImportPicker(accounts);
  if (pool.length === 0) return null;

  const exact = pool.filter((a) => normalizeAccountMatchKey(a.name) === needle);
  if (exact.length === 1) return exact[0]?.id ?? null;
  if (exact.length > 1) return null;
  if (options?.exact) return null;

  const partial = pool.filter((a) => {
    const key = normalizeAccountMatchKey(a.name);
    return key.includes(needle) || needle.includes(key);
  });
  if (partial.length === 1) return partial[0]?.id ?? null;
  return null;
}

function balanceCandidates(
  accounts: readonly BankImportAccountOption[],
): BankImportBalanceCandidate[] {
  return accounts.map((account) => ({
    id: account.id,
    balance: account.nativeCashBalance,
    currency: account.nativeCurrency,
  }));
}

function pickBalanceTiebreak(
  tied: readonly BankImportAccountOption[],
  fileBalances: BankImportFileBalances | null | undefined,
): string | null {
  if (!fileBalances) return null;
  return pickClosestBalanceAccountId(balanceCandidates(tied), fileBalances);
}

/** A remembered IBAN only counts when the file really carries an IBAN. */
function fileHasUsableIban(iban: string | null | undefined): boolean {
  return Boolean(bankImportIbanMemoryKey(iban));
}

function cashAccountsMatchingFileLast4(
  accounts: readonly BankImportAccountOption[],
  fileIban: string | null | undefined,
): BankImportAccountOption[] {
  const needle = ibanLast4(fileIban);
  if (!needle) return [];
  return accountsForBankImportPicker(accounts).filter(
    (account) => accountLast4(account) === needle,
  );
}

/**
 * Resolve which Captain Bank cash account to select for an import:
 * 1. unique IBAN match (CAMT / AIS) among bank_cash
 * 2. unique last-4 when the full IBAN is not stored (Giro over card / savings)
 * 3. several last-4 hits still tied → exact name inside that set, else blank
 * 4. unmatched file IBAN → exact name only (empty-IBAN adopt); else create
 * 5. unique CAMT name match among bank_cash (substring allowed without IBAN)
 * 6. no cash yet → create Giro from the statement
 * 7. the one account named after the file's bank
 * 8. soft default (remembered / sole cash) when the file has no last-4 hit,
 *    never an account named after another bank
 *
 * Never auto-select a starter when the file names a different product.
 * `"Giro"` must not substring-match `"Giro (Start)"` when the file has an IBAN.
 * A remembered account outside the file last-4 set is not a match.
 * A tied last-4 does not create a twin.
 */
export function resolveBankImportAccountMatch(input: {
  accounts: readonly BankImportAccountOption[];
  rememberedId?: string | null;
  /** Account the user confirmed for this file IBAN on an earlier import. */
  rememberedIbanAccountId?: string | null;
  /** Statement opening/closing, for the balance signal. */
  fileBalances?: BankImportFileBalances | null;
  fileAccountName?: string | null;
  fileIban?: string | null;
  /** Bank whose own file layout this is. Null for CAMT and plain CSV. */
  fileBank?: KnownBank | null;
  multiStatement?: boolean;
  /**
   * Treat a shared last 4 as identity (the old rule: no full-IBAN filter, no
   * blank on a shared tail). Only the analyze-key evidence uses it; the import
   * picker never does.
   */
  tailIsIdentity?: boolean;
}): BankImportAccountMatch {
  const fileIbanFull =
    !input.tailIsIdentity && isValidIbanFormat(input.fileIban)
      ? normalizeIban(input.fileIban)
      : null;
  // A valid full file IBAN is the identity. An account with a different known
  // full IBAN is never a candidate, whatever the tail or name says.
  const knownOtherIban = (account: BankImportAccountOption): boolean =>
    fileIbanFull !== null &&
    isValidIbanFormat(account.iban) &&
    normalizeIban(account.iban) !== fileIbanFull;
  const allAccounts = input.accounts;
  const accounts = fileIbanFull
    ? allAccounts.filter((account) => !knownOtherIban(account))
    : allAccounts;
  const fromIban = matchBankImportAccountIdByIban(accounts, input.fileIban);
  if (fromIban) return { id: fromIban, source: "iban" };
  // The user already confirmed this IBAN for an account that is still a
  // valid cash target. It outranks the last-4 guesses.
  // A stored last 4 that contradicts the file means the memory is stale.
  const rememberedIbanId = input.rememberedIbanAccountId;
  const rememberedAccount = rememberedIbanId
    ? accountsForBankImportPicker(accounts).find(
        (account) => account.id === rememberedIbanId,
      )
    : undefined;
  if (rememberedAccount && fileHasUsableIban(input.fileIban)) {
    const storedLast4 = accountLast4(rememberedAccount);
    if (!storedLast4 || storedLast4 === ibanLast4(input.fileIban)) {
      return { id: rememberedAccount.id, source: "remembered_iban" };
    }
  }
  // No account owns the full file IBAN. A shared tail (VR products share the
  // customer-number tail) is not an identity: the user picks.
  if (
    fileIbanFull &&
    cashAccountsMatchingFileLast4(allAccounts, input.fileIban).length > 0
  ) {
    return { id: null, source: null };
  }
  const fromLast4 = matchBankImportAccountIdByIbanLast4(
    accounts,
    input.fileIban,
    input.fileAccountName,
  );
  if (fromLast4) return { id: fromLast4, source: "iban_last4" };

  const last4Hits = cashAccountsMatchingFileLast4(accounts, input.fileIban);
  const cashPool = accountsForBankImportPicker(accounts);
  const fileHasIban = Boolean(ibanLast4(input.fileIban));
  // The file already names this tail. Do not fall through to a remembered
  // account from another product, or to a household-wide name guess.
  if (fileHasIban && last4Hits.length > 1) {
    const fromExactName = matchBankImportAccountIdByName(
      last4Hits,
      input.fileAccountName,
      { exact: true },
    );
    if (fromExactName) return { id: fromExactName, source: "name" };
    const fromBalance = pickBalanceTiebreak(last4Hits, input.fileBalances);
    return fromBalance
      ? { id: fromBalance, source: "balance" }
      : { id: null, source: null };
  }
  const unmatchedFileIban =
    fileHasIban && last4Hits.length === 0 && input.multiStatement !== true;

  if (unmatchedFileIban) {
    const fromExactName = matchBankImportAccountIdByName(
      accounts,
      input.fileAccountName,
      { exact: true },
    );
    if (fromExactName) return { id: fromExactName, source: "name" };
    return { id: null, source: "create_from_file" };
  }

  const fromFile = matchBankImportAccountIdByName(
    accounts,
    input.fileAccountName,
  );
  if (fromFile) return { id: fromFile, source: "name" };

  // A file with an IBAN was settled above. Without one, an exact balance is
  // the only signal left before the soft default.
  if (!fileHasIban && input.multiStatement !== true && input.fileBalances) {
    const fromBalance = pickExactBalanceAccountId(
      balanceCandidates(cashPool),
      input.fileBalances,
    );
    if (fromBalance) return { id: fromBalance, source: "balance" };
  }

  if (input.multiStatement !== true && cashPool.length === 0) {
    return { id: null, source: "create_from_file" };
  }

  const { fileBank } = input;
  if (fileBank) {
    const sameBank = cashPool.filter(
      (account) => accountKnownBank(account) === fileBank,
    );
    if (sameBank.length === 1 && sameBank[0]) {
      return { id: sameBank[0].id, source: "bank" };
    }
  }

  const fallback = defaultBankImportAccountId(accounts, input.rememberedId);
  if (!fallback) return { id: null, source: null };
  // The file's balance goes to this account. Another bank's is never a guess.
  const fallbackAccount = cashPool.find((account) => account.id === fallback);
  const fallbackBank = fallbackAccount && accountKnownBank(fallbackAccount);
  if (fileBank && fallbackBank && fallbackBank !== fileBank) {
    return { id: null, source: null };
  }
  if (
    input.rememberedId &&
    fallback === input.rememberedId &&
    cashPool.some((account) => account.id === input.rememberedId)
  ) {
    return { id: fallback, source: "remembered" };
  }
  return { id: fallback, source: "sole" };
}

export function resolveBankImportAccountId(input: {
  accounts: readonly BankImportAccountOption[];
  rememberedId?: string | null;
  fileAccountName?: string | null;
  fileIban?: string | null;
  multiStatement?: boolean;
}): string | null {
  return resolveBankImportAccountMatch(input).id;
}

export function bankImportAccountMatchIsFromFile(
  source: BankImportAccountMatchSource,
): boolean {
  return (
    source === "iban" ||
    source === "iban_last4" ||
    source === "name" ||
    source === "remembered_iban" ||
    source === "balance"
  );
}

export function bankImportAccountMatchIsCreateFromFile(
  source: BankImportAccountMatchSource,
): boolean {
  return source === "create_from_file";
}

/** Draft Giro from CAMT/CSV identity. Always a bank_cash row. */
export function buildBankImportCreateFromFileDraft(input: {
  fileIban?: string | null;
  fileAccountName?: string | null;
  institutionName?: string | null;
  currency?: string | null;
  takenNames?: readonly string[];
}): BankImportCreateFromFileDraft {
  const storedIban = normalizeStoredIban(input.fileIban);
  const iban = storedIban && isValidIbanFormat(storedIban) ? storedIban : null;
  const last4 = ibanLast4FromRaw(iban ?? input.fileIban);
  const institution =
    input.institutionName?.replace(/\s+/g, " ").trim() || null;
  const product = input.fileAccountName?.replace(/\s+/g, " ").trim() || null;
  const name = buildAisCaptainAccountName({
    displayName: product || "Giro",
    institutionName: institution,
    iban,
    takenNames: input.takenNames,
  });
  const currency = (input.currency ?? "").trim().toUpperCase();

  return {
    name,
    accountType: "bank_cash",
    nativeCurrency: /^[A-Z]{3}$/.test(currency) ? currency : "EUR",
    iban,
    ibanLast4: last4,
    institutionName: institution,
    ownerLabel: null,
  };
}

/** True when the recap should append ····last4 (name is not already suffixed). */
export function bankImportCreateFromFileTitleNeedsLast4(
  name: string,
  last4: string | null | undefined,
): boolean {
  const digits = last4?.replace(/\D/g, "") ?? "";
  if (digits.length !== 4) return false;
  return !name.includes(digits);
}

/** Institution · holder for the create-from-file recap (no last-4 — title has it). */
export function formatBankImportCreateFromFileMeta(
  draft: Pick<BankImportCreateFromFileDraft, "institutionName" | "ownerLabel">,
): string | null {
  const parts = [draft.institutionName, draft.ownerLabel]
    .map((part) => part?.replace(/\s+/g, " ").trim() || "")
    .filter(Boolean);
  if (parts.length === 0) return null;
  return [...new Set(parts)].join(" · ");
}

export function bankImportIbanLast4(
  iban: string | null | undefined,
): string | null {
  return ibanLast4(iban);
}

export type BankImportFileAccountHintKind = "match" | "mismatch" | "pick";

export type BankImportFileAccountHint = {
  kind: BankImportFileAccountHintKind;
  last4: string;
};

/** One line under the Giro picker: file last-4 vs the selected cash account. */
export function resolveBankImportFileAccountHint(input: {
  fileIban?: string | null;
  selected?: Pick<BankImportAccountOption, "iban" | "ibanLast4"> | null;
}): BankImportFileAccountHint | null {
  const last4 = ibanLast4(input.fileIban);
  if (!last4) return null;
  if (!input.selected) return { kind: "pick", last4 };
  const selectedLast4 = accountLast4(input.selected);
  // No stored IBAN and no last-4: nothing to disagree with.
  if (!selectedLast4) return null;
  if (selectedLast4 === last4) return { kind: "match", last4 };
  return { kind: "mismatch", last4 };
}

/**
 * Matching last-4 first so the right Giro is at the top of the picker.
 */
export function prioritizeBankImportAccountsByFileIban<
  T extends BankImportAccountOption,
>(accounts: readonly T[], fileIban?: string | null): T[] {
  const pool = accountsForBankImportPicker(accounts);
  const last4 = ibanLast4(fileIban);
  if (!last4) return pool;
  return [...pool].sort((a, b) => {
    const aHit = accountLast4(a) === last4 ? 0 : 1;
    const bHit = accountLast4(b) === last4 ? 0 : 1;
    if (aHit !== bHit) return aHit - bHit;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

/**
 * Fill empty IBAN / bank / Inhaber from the file.
 * Never write an IBAN onto a Giro whose last-4 already belongs to another product.
 */
export function buildBankImportAccountIdentityPatch(
  account: {
    iban?: string | null;
    ibanLast4?: string | null;
    institutionName?: string | null;
    ownerLabel?: string | null;
  },
  file: {
    iban?: string | null;
    institutionName?: string | null;
    accountName?: string | null;
  },
): {
  ibanLast4?: string;
  institutionName?: string;
  ownerLabel?: string;
} | null {
  const fileLast4 = ibanLast4(file.iban);
  const selectedLast4 = accountLast4(account);
  const ibanSafe =
    fileLast4 && selectedLast4 && fileLast4 !== selectedLast4
      ? null
      : fileLast4;
  const owner = file.accountName?.replace(/\s+/g, " ").trim() || null;
  const looksLikeIban =
    owner != null &&
    owner.replace(/[\s-]+/g, "").length >= 15 &&
    /^[A-Za-z]{2}\d{2}[A-Za-z0-9]+$/.test(owner.replace(/[\s-]+/g, ""));
  const patch: {
    ibanLast4?: string;
    institutionName?: string;
    ownerLabel?: string;
  } = {};
  const hasIbanIdentity = Boolean(
    account.iban?.trim() || account.ibanLast4?.trim(),
  );
  if (!hasIbanIdentity && ibanSafe) patch.ibanLast4 = ibanSafe;
  const institution = file.institutionName?.trim() || null;
  if (!account.institutionName?.trim() && institution) {
    patch.institutionName = institution;
  }
  if (!account.ownerLabel?.trim() && owner && !looksLikeIban) {
    patch.ownerLabel = owner.slice(0, 64);
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Bridge bank-statement closing balance → Fleet cash (logbook opening_balance).
 * Pure eligibility + client apply; server write stays on POST /api/import/cash.
 */

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { isValidIbanFormat } from "@/lib/captain/accounts/account-iban-shared";
import { bankImportIbanProductKind } from "@/lib/captain/budget/bank-import-card-signal-shared";
import {
  budgetActualsCardSlipDay,
  budgetActualsCardSlipLineText,
} from "@/lib/captain/budget/budget-actuals-card-date-slot-shared";
import { budgetActualsIncomingSlotText } from "@/lib/captain/budget/budget-actuals-identity-shared";
import {
  bankImportNamedProductKind,
  isBankImportCardLikeAccountName,
} from "@/lib/captain/budget/budget-import-label-shared";
import type { StatementIntegrityStatus } from "@/lib/captain/budget/budget-statement-integrity-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type BankImportFleetCashAccount = {
  id: string;
  name: string;
  accountType: string;
  /** ISO currency; cash snapshot path is EUR-only today. */
  nativeCurrency?: string | null;
};

export type BankImportFleetCashEligibilityReason =
  | "no_account"
  | "not_cash"
  | "not_eur"
  | "no_closing"
  | "card_account"
  | "card_statement"
  | "multi_statement"
  | "currency_mismatch"
  | "no_statement_date"
  | "stale_statement"
  | "unknown_ledger";

export type BankImportFleetCashEligibility = {
  eligible: boolean;
  reason: BankImportFleetCashEligibilityReason | null;
  accountId: string | null;
  accountName: string | null;
  closing: number | null;
  asOfDate: string | null;
  integrityStatus: StatementIntegrityStatus | null;
  /**
   * The switch starts on (card 353242427): eligible (so not older than the
   * stored balance or the latest booking), the figure is the CAMT closing
   * (CLBD) of this file, and the file's full IBAN equals the account's full
   * IBAN. Last-4 alone never counts (Giro and card share it). A zero
   * closing still needs an intentional on-toggle. Nothing is written until
   * the captain saves; the change line shows old, new and the difference.
   */
  defaultOn: boolean;
  /** True when eligible but integrity is not balanced or closing is zero (warn in UI). */
  requiresConfirm: boolean;
  /** Closing is exactly 0 — can clear Fleet cash with an intentional toggle. */
  zeroClosing: boolean;
  /**
   * Eligible and the target account is card-like: the save asks for an
   * explicit confirm with the new card balance before any write.
   */
  requiresCardConfirm: boolean;
};

/** i18n key under bankCsv.saveSection for ineligibility reasons. */
export type BankImportFleetCashReasonCopyKey =
  | "fleetCashNeedAccount"
  | "fleetCashNeedCashAccount"
  | "fleetCashNeedEur"
  | "fleetCashNeedClosing"
  | "fleetCashCardAccount"
  | "fleetCashCardStatement"
  | "fleetCashMultiStatement"
  | "fleetCashCurrencyMismatch"
  | "fleetCashNoStatementDate"
  | "fleetCashStale"
  | "fleetCashUnknownLedger";

/** Map eligibility reason → saveSection message key (always explain, never hide). */
export function bankImportFleetCashReasonCopyKey(
  reason: BankImportFleetCashEligibilityReason,
): BankImportFleetCashReasonCopyKey {
  switch (reason) {
    case "no_account":
      return "fleetCashNeedAccount";
    case "not_cash":
      return "fleetCashNeedCashAccount";
    case "not_eur":
      return "fleetCashNeedEur";
    case "no_closing":
      return "fleetCashNeedClosing";
    case "card_account":
      return "fleetCashCardAccount";
    case "card_statement":
      return "fleetCashCardStatement";
    case "multi_statement":
      return "fleetCashMultiStatement";
    case "currency_mismatch":
      return "fleetCashCurrencyMismatch";
    case "no_statement_date":
      return "fleetCashNoStatementDate";
    case "stale_statement":
      return "fleetCashStale";
    case "unknown_ledger":
      return "fleetCashUnknownLedger";
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDateString(value: string | null | undefined): boolean {
  return typeof value === "string" && ISO_DATE.test(value);
}

export function normalizeMoneyCurrency(
  raw: string | null | undefined,
): string | null {
  if (raw == null) return null;
  const c = raw.trim().toUpperCase();
  return c.length > 0 ? c : null;
}

/**
 * Resolve statement currency for manual open/close integrity (CSV path).
 * Prefer a single unambiguous tx currency, then parse/CAMT currency, then account.
 * Returns null when mixed or unknown — integrity may still flag mismatch from tx tags.
 */
export function resolveManualStatementCurrency(input: {
  transactionCurrencies?: readonly string[] | null;
  parseCurrency?: string | null;
  accountCurrency?: string | null;
}): string | null {
  const fromTx = [
    ...new Set(
      (input.transactionCurrencies ?? [])
        .map((c) => normalizeMoneyCurrency(c))
        .filter((c): c is string => c != null),
    ),
  ];
  if (fromTx.length === 1) return fromTx[0] ?? null;
  if (fromTx.length > 1) return null;
  return (
    normalizeMoneyCurrency(input.parseCurrency) ??
    normalizeMoneyCurrency(input.accountCurrency)
  );
}

/**
 * Statement date: period end, else the latest dated row.
 * No date → null. Never falls back to today.
 */
export function resolveBankImportFleetCashAsOfDate(input: {
  periodEnd?: string | null;
  lastTxDate?: string | null;
}): string | null {
  if (isIsoDateString(input.periodEnd)) return input.periodEnd as string;
  if (isIsoDateString(input.lastTxDate)) return input.lastTxDate as string;
  return null;
}

/** Latest YYYY-MM-DD among parsed bank rows (null when none). */
export function latestBankImportTxDate(
  rows: readonly { date?: string | null }[],
): string | null {
  let max: string | null = null;
  for (const row of rows) {
    const d = row.date?.trim() ?? "";
    if (!isIsoDateString(d)) continue;
    if (max == null || d > max) max = d;
  }
  return max;
}

/**
 * Holder-only card statement (VR card CAMT): at least 3 rows and at least
 * 80 % of them carry a card slip date ("Umsatz vom dd.mm.yyyy"). A Giro file
 * has at most a single VISA settlement line.
 */
export function bankImportStatementLooksLikeCardSlips(
  rows: readonly {
    description?: string | null;
    payee?: string | null;
    bankPayee?: string | null;
    slotMatchText?: string | null;
  }[],
): boolean {
  if (rows.length < 3) return false;
  const slips = rows.filter((row) =>
    budgetActualsCardSlipDay(
      budgetActualsCardSlipLineText(
        budgetActualsIncomingSlotText(row),
        row.slotMatchText,
      ),
    ),
  ).length;
  return slips * 5 >= rows.length * 4;
}

/**
 * Fleet cash runs only after a budget persist with no failed rows.
 * A cash-only save (no budget write) is still allowed.
 */
export function bankImportMayWriteFleetCash(input: {
  persistedBudget: boolean;
  failed: number;
}): boolean {
  if (!input.persistedBudget) return true;
  return input.failed === 0;
}

/**
 * The server said the file's full IBAN equals this account's stored full
 * IBAN (`POST /api/settings/accounts/iban-match`). The browser never holds
 * `accounts.iban` (the settings DTO sends null), so it cannot decide this
 * itself. Unknown (request pending or failed) or creating from the file → false.
 * The match must be unique and be the selected account: a file for account A
 * never defaults account B, and when several accounts carry the same full
 * IBAN the default stays off (ambiguous; the captain can still switch it on).
 */
export function bankImportAccountFullIbanMatched(input: {
  accountId: string | null | undefined;
  creatingFromFile: boolean;
  matchAccountIds: readonly string[] | null | undefined;
}): boolean {
  const id = input.accountId?.trim();
  if (input.creatingFromFile || !id || !input.matchAccountIds) return false;
  const unique = new Set(input.matchAccountIds);
  return unique.size === 1 && unique.has(id);
}

/**
 * Whether this import can safely set Fleet cash from statement closing.
 * Cash snapshot is bank_cash + EUR. A negative closing is a Giro overdraft.
 */
export function resolveBankImportFleetCashEligibility(input: {
  accountId: string | null | undefined;
  account: BankImportFleetCashAccount | null | undefined;
  closing: number | null | undefined;
  /** Statement / integrity currency when known. */
  currency?: string | null;
  multiStatement?: boolean;
  integrityStatus?: StatementIntegrityStatus | null;
  periodEnd?: string | null;
  lastTxDate?: string | null;
  /**
   * Account name from the file (CAMT Acct/Nm or CSV header). A card
   * statement may stamp the matching Kreditkartenkonto. A Giro or
   * unknown file must not, even when the last-4 is shared. A card file
   * must not stamp a Giro account (`card_statement`).
   */
  fileAccountName?: string | null;
  /**
   * Canonical EUR opening_balance date for the selected cash account.
   * The import sheet passes `AccountSettingsRow.cashOpeningAsOf`.
   * A statement dated before that snapshot is stale. Unknown stays null
   * and does not add a stale reason by itself.
   */
  storedOpeningAsOf?: string | null;
  /**
   * Max booking date of `ledgerExisting` rows for this account.
   * Meaningful only when `ledgerDatesKnown` is true.
   * Null means the loaded months have no booking on this account.
   */
  latestBookingDate?: string | null;
  /**
   * False or omitted: the ledger for this statement is not loaded yet (or
   * failed), so the latest booking date is unknown and the statement is not
   * eligible. True: a null `latestBookingDate` is a known absence.
   */
  ledgerDatesKnown?: boolean;
  /**
   * The captain picked this account in the dropdown (not auto-matched or
   * remembered). A card CAMT often names only the holder, so an explicit
   * card pick is trusted; the save then asks before writing.
   */
  accountExplicit?: boolean;
  /**
   * The file reads as card slips (`bankImportStatementLooksLikeCardSlips`).
   * Counts as a card statement like a card-named file.
   */
  statementCardSlips?: boolean;
  /**
   * Statement IBAN. Where the bank has a card signal in the IBAN (VR), it
   * decides card vs Giro even for a 1–2 line file (#392 S2-3, #359 S2-8).
   */
  fileIban?: string | null;
  /**
   * Server-decided: the file's full IBAN equals the target account's stored
   * full IBAN (`bankImportAccountFullIbanMatched`). Only used for
   * `defaultOn`. Never derive it from `AccountSettingsRow.iban` (always null).
   */
  fullIbanMatch?: boolean;
  /**
   * `closing` is the CAMT statement's own closing (CLBD), not a typed
   * manual figure or a CSV printed balance. Only used for `defaultOn`.
   */
  closingFromCamt?: boolean;
}): BankImportFleetCashEligibility {
  const integrityStatus = input.integrityStatus ?? null;
  const base = {
    accountId: null as string | null,
    accountName: null as string | null,
    closing: null as number | null,
    asOfDate: null as string | null,
    integrityStatus,
    defaultOn: false,
    requiresConfirm: false,
    zeroClosing: false,
    requiresCardConfirm: false,
  };

  const accountId = input.accountId?.trim() || null;
  if (!accountId) {
    return { eligible: false, reason: "no_account", ...base };
  }

  const account = input.account;
  if (!account || account.id !== accountId) {
    return { eligible: false, reason: "no_account", ...base };
  }

  if (account.accountType !== "bank_cash") {
    return {
      eligible: false,
      reason: "not_cash",
      ...base,
      accountId,
      accountName: account.name,
    };
  }

  // Giro / unknown files must never stamp a sibling Kreditkartenkonto
  // (shared last-4). The card's own statement may set Fleet cash, the
  // same way a Giro statement stamps the Giro. A holder-only card CAMT
  // counts when its lines are card slips, or when the captain picked the
  // card account explicitly.
  const accountIsCard = isBankImportCardLikeAccountName(account.name);
  // File kind: product name, then the IBAN, then card slips. The IBAN only
  // fills an unknown name (#400 S2-1: the weak `0…` = Giro leg must not
  // override a card-named file).
  const fileIbanKind = bankImportIbanProductKind(input.fileIban);
  const fileNameKind = bankImportNamedProductKind(input.fileAccountName);
  const fileKind =
    fileNameKind ??
    fileIbanKind ??
    (input.statementCardSlips === true ? "card" : null);
  const statementIsCard = fileKind === "card";
  // An explicit card pick is trusted only while the file itself is unknown
  // by IBAN (unchanged).
  const trustCardPick = input.accountExplicit === true && fileIbanKind == null;
  if (accountIsCard && !statementIsCard && !trustCardPick) {
    return {
      eligible: false,
      reason: "card_account",
      ...base,
      accountId,
      accountName: account.name,
    };
  }
  // C387-3, the reverse: a card statement (card-named or card-slip file) must
  // not stamp a Giro (non-card) account. An unknown file stays eligible.
  // A card statement on a *different* card account without a file IBAN still
  // passes here; there is no last-4 match in this guard.
  if (statementIsCard && !accountIsCard) {
    return {
      eligible: false,
      reason: "card_statement",
      ...base,
      accountId,
      accountName: account.name,
    };
  }

  const accountCcy = normalizeMoneyCurrency(account.nativeCurrency);
  if (accountCcy != null && accountCcy !== "EUR") {
    return {
      eligible: false,
      reason: "not_eur",
      ...base,
      accountId,
      accountName: account.name,
    };
  }

  if (input.multiStatement) {
    return {
      eligible: false,
      reason: "multi_statement",
      ...base,
      accountId,
      accountName: account.name,
    };
  }

  const statementCcy = normalizeMoneyCurrency(input.currency);
  if (statementCcy != null && statementCcy !== "EUR") {
    return {
      eligible: false,
      reason: "currency_mismatch",
      ...base,
      accountId,
      accountName: account.name,
    };
  }

  const closing = input.closing;
  if (typeof closing !== "number" || !Number.isFinite(closing)) {
    return {
      eligible: false,
      reason: "no_closing",
      ...base,
      accountId,
      accountName: account.name,
    };
  }

  // A card balance is owed money (closing <= 0). A positive closing on a
  // card account is most likely the sibling Giro statement.
  if (accountIsCard && closing > 0) {
    return {
      eligible: false,
      reason: "card_account",
      ...base,
      accountId,
      accountName: account.name,
    };
  }

  const asOfDate = resolveBankImportFleetCashAsOfDate({
    periodEnd: input.periodEnd,
    lastTxDate: input.lastTxDate,
  });
  if (!asOfDate) {
    return {
      eligible: false,
      reason: "no_statement_date",
      ...base,
      accountId,
      accountName: account.name,
      closing,
    };
  }

  if (!input.ledgerDatesKnown) {
    return {
      eligible: false,
      reason: "unknown_ledger",
      ...base,
      accountId,
      accountName: account.name,
      closing,
      asOfDate,
    };
  }
  const storedOpeningAsOf = isIsoDateString(input.storedOpeningAsOf)
    ? (input.storedOpeningAsOf as string)
    : null;
  const latestBookingDate = isIsoDateString(input.latestBookingDate)
    ? (input.latestBookingDate as string)
    : null;
  if (
    (storedOpeningAsOf != null && asOfDate < storedOpeningAsOf) ||
    (latestBookingDate != null && asOfDate < latestBookingDate)
  ) {
    return {
      eligible: false,
      reason: "stale_statement",
      ...base,
      accountId,
      accountName: account.name,
      closing,
      asOfDate,
    };
  }

  const zeroClosing = closing === 0;
  const balanced = integrityStatus === "balanced";
  const requiresConfirm = !balanced || zeroClosing;
  // A gap does not block the default: the statement check keeps showing the
  // Differenz, so a missing booking still surfaces after the save.
  const defaultOn =
    input.closingFromCamt === true &&
    !zeroClosing &&
    isValidIbanFormat(input.fileIban) &&
    input.fullIbanMatch === true;

  return {
    eligible: true,
    reason: null,
    accountId,
    accountName: account.name,
    closing,
    asOfDate,
    integrityStatus,
    defaultOn,
    requiresConfirm,
    zeroClosing,
    requiresCardConfirm: accountIsCard,
  };
}

/**
 * "aktuell X € (Stichtag D) → neu Y € (Stichtag D2)" when the switch is on
 * and the stored figure would change. `currentAsOf` is null when the client
 * has no stored date (the line then omits it).
 */
export function bankImportFleetCashChangeLine(input: {
  toggleOn: boolean;
  currentBalance: number | null | undefined;
  currentAsOf?: string | null;
  nextBalance: number | null | undefined;
  nextAsOf: string | null | undefined;
}): {
  currentBalance: number;
  currentAsOf: string | null;
  nextBalance: number;
  nextAsOf: string;
  /** next − current, rounded to cents (shown signed next to the line). */
  difference: number;
} | null {
  if (!input.toggleOn) return null;
  if (
    typeof input.currentBalance !== "number" ||
    !Number.isFinite(input.currentBalance) ||
    typeof input.nextBalance !== "number" ||
    !Number.isFinite(input.nextBalance) ||
    !isIsoDateString(input.nextAsOf)
  ) {
    return null;
  }
  const currentAsOf = isIsoDateString(input.currentAsOf)
    ? (input.currentAsOf as string)
    : null;
  if (
    input.currentBalance === input.nextBalance &&
    (currentAsOf == null || currentAsOf === input.nextAsOf)
  ) {
    return null;
  }
  return {
    currentBalance: input.currentBalance,
    currentAsOf,
    nextBalance: input.nextBalance,
    nextAsOf: input.nextAsOf as string,
    difference:
      Math.round((input.nextBalance - input.currentBalance) * 100) / 100,
  };
}

/** Server refused an older as-of (HTTP 409, code `staleAsOf`). */
export function isCashSnapshotStaleRefusal(input: {
  status?: number | null;
  code?: string | null;
}): boolean {
  return input.status === 409 && input.code === "staleAsOf";
}

/**
 * Retry with `force: true` only after a 409 `staleAsOf` AND an explicit
 * captain confirm. Every other failure, or no confirm, stops.
 */
export function cashSnapshotStaleRetryDecision(input: {
  status?: number | null;
  code?: string | null;
  confirmed: boolean;
}): "retry_force" | "stop" {
  if (!isCashSnapshotStaleRefusal(input)) return "stop";
  return input.confirmed === true ? "retry_force" : "stop";
}

/**
 * Apply, and on a 409 `staleAsOf` ask once; force only on confirm.
 * `confirmStale` is never called for any other result.
 */
export async function applyBankImportFleetCashConfirmingStale(
  input: Parameters<typeof applyBankImportFleetCashSnapshot>[0],
  confirmStale: () => boolean | Promise<boolean>,
): Promise<BankImportFleetCashApplyResult> {
  const first = await applyBankImportFleetCashSnapshot({
    ...input,
    force: false,
  });
  if (first.ok || !isCashSnapshotStaleRefusal(first)) return first;
  const confirmed = await confirmStale();
  if (
    cashSnapshotStaleRetryDecision({ ...first, confirmed }) !== "retry_force"
  ) {
    return first;
  }
  return applyBankImportFleetCashSnapshot({ ...input, force: true });
}

/** Deep link to Fleet cash for the account after a successful snapshot. */
export function bankImportFleetCashHref(accountId: string): string {
  const id = accountId.trim();
  if (!id) return "/fleet?view=cash";
  return `/fleet?view=cash&accountId=${encodeURIComponent(id)}`;
}

/**
 * Effective toggle: user override wins; else the per-account pref; else
 * `eligibility.defaultOn` (newest CAMT CLBD on its full-IBAN account).
 * When not eligible, always false.
 *
 * `rememberedPref` is the pref for this account id only.
 * - `true` → on when eligible
 * - `false` → off (an intentional off beats the default)
 * - omitted / null → `defaultOn`
 */
export function resolveBankImportFleetCashToggle(input: {
  eligibility: BankImportFleetCashEligibility;
  userEdited: boolean;
  userValue: boolean;
  rememberedPref?: boolean | null;
}): boolean {
  if (!input.eligibility.eligible) return false;
  if (input.userEdited) return input.userValue;
  if (input.rememberedPref === true) return true;
  if (input.rememberedPref === false) return false;
  return input.eligibility.defaultOn === true;
}

/**
 * Save may proceed when there is budget work OR a fleet cash update to apply.
 */
export function bankImportSaveWouldProceed(input: {
  hasBudgetSavePlan: boolean;
  saveWouldChangeNothing: boolean;
  updateFleetCash: boolean;
  fleetCashEligible: boolean;
  /** Bank cash account selected — required for Actuals lines and cash snapshot. */
  hasAccountId: boolean;
}): boolean {
  if (!input.hasAccountId) return false;
  const cashOnly =
    input.updateFleetCash &&
    input.fleetCashEligible &&
    (input.saveWouldChangeNothing || !input.hasBudgetSavePlan);
  if (cashOnly) return true;
  if (!input.hasBudgetSavePlan) return false;
  if (input.saveWouldChangeNothing) return false;
  return true;
}

export type BankImportFleetCashApplyResult =
  | {
      ok: true;
      balanceEur: number;
      asOfDate: string;
      message?: string;
      /** Snapshot this write replaced (null: first). Undo of the auto-Stichtag. */
      previous?: {
        balanceEur: number;
        asOfDate: string;
        notes: string | null;
      } | null;
      /** Server-signed Undo token for exactly this write. */
      undoToken?: string;
    }
  | { ok: false; error: string; code?: string; status?: number };

/**
 * Client POST /api/settings/accounts/iban-match: ids of the accounts (in the
 * same household scope as the account list) whose stored full IBAN equals
 * the file's. Only the file IBAN goes up (in the body, never the URL); only
 * ids come back. Null when there is no valid file IBAN or the request fails:
 * then there is no default (fail closed).
 */
export async function fetchBankImportFullIbanMatchAccountIds(
  fileIban: string | null | undefined,
  signal?: AbortSignal,
): Promise<string[] | null> {
  if (!isValidIbanFormat(fileIban)) return null;
  try {
    const body = await captainFetchJson<{
      ok?: boolean;
      accountIds?: unknown;
    }>(withHouseholdPersonQuery("/api/settings/accounts/iban-match"), {
      method: "POST",
      body: JSON.stringify({ iban: fileIban }),
      ...(signal ? { signal } : {}),
    });
    if (!body.ok || !Array.isArray(body.accountIds)) return null;
    return body.accountIds.filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    );
  } catch {
    return null;
  }
}

/**
 * Client POST /api/import/cash — same path as Cash snapshot on Import.
 * Never throws; callers toast and keep Actuals save success.
 */
export async function applyBankImportFleetCashSnapshot(input: {
  accountId: string;
  balanceEur: number;
  asOfDate: string;
  /** Localized notes (e.g. "Bank statement closing · label"). Server falls back via notesKind. */
  notes?: string | null;
  /** Localized network / empty-body fallback (server errors already localized). */
  fallbackError?: string | null;
  /** Set only after the captain confirms a 409 staleAsOf. */
  force?: boolean;
  /** Statement IBAN so the server can refuse a card file on a Giro (S2-3). */
  statementIban?: string | null;
  /** `snapshot`: the captain typed it. Default: the bank's statement said so. */
  notesKind?: "snapshot" | "statement_closing";
  /**
   * The switch is on only because of the CLBD default (card 353242427): the
   * server re-checks the statement's full IBAN against `accounts.iban` and
   * refuses on a mismatch. A manual on never sets this.
   */
  requireFullIbanMatch?: boolean;
}): Promise<BankImportFleetCashApplyResult> {
  const fallback = input.fallbackError?.trim() || "Could not update Fleet cash";
  try {
    const notes = input.notes?.trim() || undefined;
    const body = await captainFetchJson<{
      ok?: boolean;
      result?: {
        message?: string;
        balanceEur?: number;
        asOfDate?: string;
        previous?: {
          balanceEur: number;
          asOfDate: string;
          notes: string | null;
        } | null;
        undoToken?: string;
      };
    }>(withHouseholdPersonQuery("/api/import/cash"), {
      method: "POST",
      body: JSON.stringify({
        accountId: input.accountId,
        balanceEur: input.balanceEur,
        asOfDate: input.asOfDate,
        notesKind: input.notesKind ?? "statement_closing",
        ...(notes ? { notes } : {}),
        ...(input.force ? { force: true } : {}),
        ...(input.statementIban ? { statementIban: input.statementIban } : {}),
        ...(input.requireFullIbanMatch ? { requireFullIbanMatch: true } : {}),
      }),
    });
    if (!body.ok) {
      return { ok: false, error: fallback };
    }
    return {
      ok: true,
      balanceEur: input.balanceEur,
      asOfDate: input.asOfDate,
      message: body.result?.message,
      previous: body.result?.previous ?? null,
      undoToken: body.result?.undoToken,
    };
  } catch (err) {
    if (err instanceof CaptainFetchError) {
      return {
        ok: false,
        error: err.message.trim() || fallback,
        code: err.code,
        status: err.status,
      };
    }
    const message =
      err instanceof Error && err.message.trim()
        ? err.message.trim()
        : fallback;
    return { ok: false, error: message || fallback };
  }
}

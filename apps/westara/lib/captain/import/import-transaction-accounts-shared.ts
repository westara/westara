/** Client-safe helpers for linking imported transactions to existing fleet accounts. */

import { slugifyAccountName } from "@/lib/captain/accounts/accounts-settings-shared";
import type { ParsedTransaction } from "@/lib/captain/core/types";
import type { ImportGateReason } from "@/lib/captain/import/import-copy-loader";
import type { ImportSourceAccount } from "@/lib/captain/import/import-source-account-shared";

/** Workbook rows with no Account column value map under this key. */
export const IMPORT_UNASSIGNED_ACCOUNT_KEY = "__unassigned__";

export type ImportAccountOption = {
  id: string;
  name: string;
  accountType: string;
  /** End-value depot. Trade import does not offer it. */
  statementBook?: boolean;
  ownerLabel?: string | null;
  /** Last 4 of a stored IBAN. Never a full IBAN. */
  ibanLast4?: string | null;
  /** Depot number or other external account id. */
  externalRef?: string | null;
};

export function toImportAccountOption(account: {
  id: string;
  name: string;
  accountType: string;
  statementBook?: boolean;
  ownerLabel?: string | null;
  ibanLast4?: string | null;
  externalRef?: string | null;
}): ImportAccountOption {
  return {
    id: account.id,
    name: account.name,
    accountType: account.accountType,
    statementBook: account.statementBook,
    ownerLabel: account.ownerLabel,
    ibanLast4: account.ibanLast4,
    externalRef: account.externalRef,
  };
}

/** Name, plus the owner when the name does not already say it. */
export function importAccountOptionLabel(account: ImportAccountOption): string {
  const owner = account.ownerLabel?.trim();
  if (!owner) return account.name;
  if (account.name.toLocaleLowerCase().includes(owner.toLocaleLowerCase())) {
    return account.name;
  }
  return `${account.name} · ${owner}`;
}

export type TransactionAccountMapping = Record<string, string>;

export function transactionAccountKey(accountName: string | undefined): string {
  const trimmed = accountName?.trim();
  return trimmed ? trimmed : IMPORT_UNASSIGNED_ACCOUNT_KEY;
}

/** @deprecated Use useImportCopy().txAccountKeyLabel() */
export function transactionAccountKeyLabel(key: string): string {
  return key === IMPORT_UNASSIGNED_ACCOUNT_KEY
    ? "(No account in workbook)"
    : key;
}

export function collectTransactionAccountKeys(
  transactions: Pick<ParsedTransaction, "accountName">[],
): string[] {
  const keys = new Set<string>();
  for (const tx of transactions) {
    keys.add(transactionAccountKey(tx.accountName));
  }
  return [...keys].sort((a, b) => {
    if (a === IMPORT_UNASSIGNED_ACCOUNT_KEY) return -1;
    if (b === IMPORT_UNASSIGNED_ACCOUNT_KEY) return 1;
    return a.localeCompare(b);
  });
}

export function countTransactionsByAccountKey(
  transactions: Pick<ParsedTransaction, "accountName">[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const tx of transactions) {
    const key = transactionAccountKey(tx.accountName);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

const BROKER_WORKBOOK_ACCOUNT_HINTS: Record<string, RegExp[]> = {
  "Volksbank Depot": [/^vr\b/i, /volksbank/i, /vr[\s-]?port/i],
  "Comdirect Depot": [/comdirect/i],
  "Trade Republic": [/trade\s*republic/i, /^tr\b/i],
  "Consorsbank Depot": [/consors/i],
  "Interactive Brokers": [/interactive\s*brokers/i, /^ibkr?\b/i],
  DEGIRO: [/degiro/i],
  eToro: [/etoro/i],
};

const ROBINHOOD_WORKBOOK_HINTS: RegExp[] = [/robinhood/i];

function brokerWorkbookHints(workbookKey: string): RegExp[] | undefined {
  const exact = BROKER_WORKBOOK_ACCOUNT_HINTS[workbookKey];
  if (exact) return exact;
  if (/^robinhood\b/i.test(workbookKey)) return ROBINHOOD_WORKBOOK_HINTS;
  return undefined;
}

function portfolioAccounts(
  accounts: ImportAccountOption[],
): ImportAccountOption[] {
  return accounts.filter(
    (account) =>
      account.accountType === "bank_portfolio" &&
      account.statementBook !== true,
  );
}

/**
 * Accounts shown in the logbook import picker for one workbook group.
 * Broker depot files (Volksbank, Comdirect, …) and unnamed groups stay on
 * `bank_portfolio`. A named group that already matches a fleet account keeps
 * that account’s type (e.g. Kraken → BTC exchange only).
 */
export function accountsForImportTransactionPicker(
  workbookKey: string,
  accounts: ImportAccountOption[],
): ImportAccountOption[] {
  if (
    workbookKey === IMPORT_UNASSIGNED_ACCOUNT_KEY ||
    brokerWorkbookHints(workbookKey)
  ) {
    return portfolioAccounts(accounts);
  }
  const slug = slugifyAccountName(workbookKey);
  const named = accounts.find(
    (account) =>
      account.name === workbookKey || slugifyAccountName(account.name) === slug,
  );
  if (named && named.statementBook !== true) {
    return accounts.filter(
      (account) => account.accountType === named.accountType,
    );
  }
  return portfolioAccounts(accounts);
}

function brokerWorkbookAccountHintScore(
  workbookKey: string,
  accountName: string,
): number {
  const hints = brokerWorkbookHints(workbookKey);
  if (!hints) return 0;
  return hints.reduce(
    (score, pattern) => (pattern.test(accountName) ? score + 1 : score),
    0,
  );
}

function sortByBrokerLikelihood(
  workbookKey: string,
  accounts: ImportAccountOption[],
): ImportAccountOption[] {
  return [...accounts].sort((left, right) => {
    const scoreDiff =
      brokerWorkbookAccountHintScore(workbookKey, right.name) -
      brokerWorkbookAccountHintScore(workbookKey, left.name);
    if (scoreDiff !== 0) return scoreDiff;
    return left.name.localeCompare(right.name);
  });
}

/** Portfolio accounts that match broker workbook default labels (e.g. VR Port*). */
export function listBrokerWorkbookAccountCandidates(
  workbookKey: string,
  accounts: ImportAccountOption[],
): ImportAccountOption[] {
  const hints = brokerWorkbookHints(workbookKey);
  if (!hints) return [];
  const matches = accountsForImportTransactionPicker(
    workbookKey,
    accounts,
  ).filter((account) => hints.some((pattern) => pattern.test(account.name)));
  return sortByBrokerLikelihood(workbookKey, matches);
}

function suggestBrokerWorkbookAccount(
  workbookKey: string,
  accounts: ImportAccountOption[],
): string | undefined {
  const matches = listBrokerWorkbookAccountCandidates(workbookKey, accounts);
  if (matches.length > 1) return undefined;
  if (matches.length === 1) return matches[0]?.id;
  const picker = accountsForImportTransactionPicker(workbookKey, accounts);
  if (picker.length === 1) return picker[0]?.id;
  return undefined;
}

function digitsOnly(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

function foldLabel(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

type SourceMatch = "one" | "ambiguous" | "none";

function firstUniqueSignal(
  pool: ImportAccountOption[],
  signal: (account: ImportAccountOption) => boolean,
): { status: SourceMatch; id?: string } {
  const matches = pool.filter(signal);
  if (matches.length === 1 && matches[0])
    return { status: "one", id: matches[0].id };
  if (matches.length > 1) return { status: "ambiguous" };
  return { status: "none" };
}

/** Depot number the file states, digits only, or "" when it states none. */
function statedDepotNumber(
  source: ImportSourceAccount | null | undefined,
): string {
  const depot = digitsOnly(source?.depotNumber);
  return depot.length >= 4 ? depot : "";
}

/**
 * Match the file's depot number or holder to one fleet depot.
 * When the file states a depot number, only the full number counts
 * (externalRef or a whole digit run in the name). No match or two matches
 * leave the group for the captain to pick; holder, IBAN last 4 and depot
 * last 4 are not tried, so a file never lands in another member's depot.
 * Without a depot number: holder, then IBAN last 4; a tie falls through.
 */
function matchImportSourceAccount(
  accounts: ImportAccountOption[],
  source: ImportSourceAccount | null | undefined,
): { status: SourceMatch; id?: string } {
  if (!source) return { status: "none" };
  const pool = portfolioAccounts(accounts);
  if (pool.length === 0) return { status: "none" };

  const depot = statedDepotNumber(source);
  if (depot) {
    const depotRun = new RegExp(`(?:^|\\D)${depot}(?:\\D|$)`);
    return firstUniqueSignal(pool, (account) => {
      if (digitsOnly(account.externalRef) === depot) return true;
      return depotRun.test(account.name);
    });
  }

  const holder = source.holder?.trim();
  if (holder) {
    const folded = foldLabel(holder);
    const byHolder = firstUniqueSignal(pool, (account) => {
      if (account.ownerLabel && foldLabel(account.ownerLabel) === folded) {
        return true;
      }
      const name = foldLabel(account.name);
      return (
        name === folded ||
        name.endsWith(` · ${folded}`) ||
        name.endsWith(` ${folded}`)
      );
    });
    if (byHolder.status === "one") return byHolder;
  }

  if (source.ibanLast4) {
    const last4 = source.ibanLast4.toUpperCase();
    const byIban = firstUniqueSignal(
      pool,
      (account) => account.ibanLast4?.toUpperCase() === last4,
    );
    if (byIban.status === "one") return byIban;
  }

  return { status: "none" };
}

/**
 * True when this workbook group still needs a depot pick.
 * A filled mapping, or a fleet with one depot, is not a pick.
 */
export function workbookAccountNeedsExplicitPick(
  workbookKey: string,
  accounts: ImportAccountOption[],
  mapping?: TransactionAccountMapping,
): boolean {
  if (mapping?.[workbookKey]) return false;
  return accountsForImportTransactionPicker(workbookKey, accounts).length > 1;
}

export function suggestTransactionAccountMapping(
  keys: string[],
  accounts: ImportAccountOption[],
  source?: ImportSourceAccount | null,
): TransactionAccountMapping {
  const assignable = accounts.filter(
    (account) => account.statementBook !== true,
  );
  const byName = new Map(
    assignable.map((account) => [account.name, account.id]),
  );
  const bySlug = new Map(
    assignable.map((account) => [slugifyAccountName(account.name), account.id]),
  );
  const mapping: TransactionAccountMapping = {};
  const portfolioOnly = portfolioAccounts(accounts);
  const statedDepot = statedDepotNumber(source) !== "";
  const sourceMatch =
    statedDepot || keys.length === 1
      ? matchImportSourceAccount(accounts, source)
      : null;

  for (const key of keys) {
    // One file states one depot: every group in it goes to the depot with
    // that full number, or stays unmapped until the captain picks. No name,
    // broker or single-depot guess.
    if (statedDepot) {
      if (sourceMatch?.status === "one" && sourceMatch.id) {
        mapping[key] = sourceMatch.id;
      }
      continue;
    }
    if (key === IMPORT_UNASSIGNED_ACCOUNT_KEY) {
      const picker = accountsForImportTransactionPicker(key, accounts);
      if (picker.length === 1 && picker[0]) mapping[key] = picker[0].id;
      continue;
    }
    const exact = byName.get(key);
    if (exact) {
      mapping[key] = exact;
      continue;
    }
    const slug = bySlug.get(slugifyAccountName(key));
    if (slug) {
      mapping[key] = slug;
      continue;
    }

    if (sourceMatch?.status === "one" && sourceMatch.id) {
      mapping[key] = sourceMatch.id;
      continue;
    }
    const brokerMatch = suggestBrokerWorkbookAccount(key, accounts);
    if (brokerMatch) {
      mapping[key] = brokerMatch;
      continue;
    }

    if (keys.length === 1 && portfolioOnly.length === 1) {
      mapping[key] = portfolioOnly[0]?.id ?? mapping[key];
    }
  }

  return mapping;
}

/** Fleet portfolio account names — used as economic-match aliases before link. */
export function portfolioAccountNames(
  accounts: ImportAccountOption[],
): string[] {
  return portfolioAccounts(accounts).map((account) => account.name);
}

/** Resolve fleet account id for a parsed transaction (mapping id wins over name). */
export function listUnresolvedImportTransactionKeys(
  transactions: Pick<ParsedTransaction, "accountName">[],
  mapping: TransactionAccountMapping | undefined,
  accountIdByName: Map<string, string>,
): string[] {
  const missing = new Set<string>();
  for (const tx of transactions) {
    if (!resolveImportTransactionAccountId(tx, mapping, accountIdByName)) {
      missing.add(transactionAccountKey(tx.accountName));
    }
  }
  return [...missing];
}

/** Commit refused: at least one transaction group has no depot. Nothing written. */
export class ImportUnmappedTransactionGroupsError extends Error {
  readonly code = "IMPORT_UNMAPPED_TRANSACTION_GROUPS";
  readonly reason: ImportGateReason;

  constructor(readonly keys: string[]) {
    const sample = keys.slice(0, 3).join(", ");
    super(
      `Link every transaction group to an account before import (${sample})`,
    );
    this.name = "ImportUnmappedTransactionGroupsError";
    this.reason = {
      key: "linkTransactionGroups",
      params: {
        sample: keys.slice(0, 3).map(transactionAccountKeyLabel).join(", "),
        suffix: keys.length > 3 ? ` (+${keys.length - 3} more)` : "",
      },
    };
  }
}

/** Server-side commit guard — call before the first write. */
export function assertImportTransactionGroupsMapped(
  transactions: Pick<ParsedTransaction, "accountName">[],
  mapping: TransactionAccountMapping | undefined,
  accountIdByName: Map<string, string>,
): void {
  const unresolved = listUnresolvedImportTransactionKeys(
    transactions,
    mapping,
    accountIdByName,
  );
  if (unresolved.length > 0) {
    throw new ImportUnmappedTransactionGroupsError(unresolved);
  }
}

export function resolveImportTransactionAccountId(
  tx: Pick<ParsedTransaction, "accountName">,
  mapping: TransactionAccountMapping | undefined,
  accountIdByName: Map<string, string>,
): string | undefined {
  const key = transactionAccountKey(tx.accountName);
  const mappedId = mapping?.[key];
  if (mappedId) return mappedId;
  return accountIdByName.get(tx.accountName);
}

export function isTransactionAccountMappingComplete(
  keys: string[],
  mapping: TransactionAccountMapping,
  allowedAccountIds: Set<string>,
): boolean {
  if (keys.length === 0) return true;
  return keys.every((key) => {
    const accountId = mapping[key];
    return Boolean(accountId && allowedAccountIds.has(accountId));
  });
}

export function parseTransactionAccountMappingInput(
  raw: FormDataEntryValue | null,
): TransactionAccountMapping | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const mapping: TransactionAccountMapping = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof key !== "string" || typeof value !== "string") continue;
      if (!key || !value) continue;
      mapping[key] = value;
    }
    return Object.keys(mapping).length > 0 ? mapping : null;
  } catch {
    return null;
  }
}

export function transactionAccountMappingGate(
  importsTransactions: boolean,
  accountKeys: string[],
  mapping: TransactionAccountMapping,
  accounts: ImportAccountOption[],
): { ok: boolean; reason?: ImportGateReason } {
  if (!importsTransactions || accountKeys.length === 0) {
    return { ok: true };
  }

  const allowed = new Set<string>();
  for (const key of accountKeys) {
    for (const account of accountsForImportTransactionPicker(key, accounts)) {
      allowed.add(account.id);
    }
  }
  if (allowed.size === 0) {
    return {
      ok: false,
      reason: { key: "createAccountFirst" },
    };
  }
  if (!isTransactionAccountMappingComplete(accountKeys, mapping, allowed)) {
    const pending = accountKeys.filter((key) => {
      const accountId = mapping[key];
      return !accountId || !allowed.has(accountId);
    });
    const sample = pending
      .slice(0, 3)
      .map((key) => transactionAccountKeyLabel(key))
      .join(", ");
    const suffix = pending.length > 3 ? ` (+${pending.length - 3} more)` : "";
    return {
      ok: false,
      reason: {
        key: "linkTransactionGroups",
        params: { sample, suffix },
      },
    };
  }

  return { ok: true };
}

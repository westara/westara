/**
 * Phase 0 habit layer for bank imports — client-only, no vendor.
 * - Remember last format / save prefs
 * - Gentle reminder when imports go stale
 * Deep link target: budgetSpendImportHref() → ?import=1
 */

import type { BankCsvFormat } from "@/lib/captain/ai/bank-csv-parsers";
import type { BankCsvSaveMergeMode } from "@/lib/captain/ai/bank-csv-shared";
import { budgetSpendImportHref } from "@/lib/captain/budget/budget-bank-import-shared";
import {
  type BankImportIbanMemory,
  rememberBankImportIban,
} from "@/lib/captain/budget/budget-import-account-memory-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

export const BANK_IMPORT_LAST_KEY = "captain.budget.bank-import.last";
export const BANK_IMPORT_PREFS_KEY = "captain.budget.bank-import.prefs";
export const BANK_IMPORT_REMINDER_DISMISS_KEY =
  "captain.budget.bank-import.reminder-dismiss";
export const BANK_IMPORT_HABIT_CHANGE_EVENT =
  "captain-budget-bank-import-habit-change";

/** Days without a bank import before the calm reminder may appear. */
export const BANK_IMPORT_REMINDER_STALE_DAYS = 14;

/** After dismiss, wait this many days before reminding again. */
export const BANK_IMPORT_REMINDER_SNOOZE_DAYS = 7;

export type BankImportLastRecord = {
  /** ISO timestamp of last successful save to Actuals. */
  at: string;
  format: string;
  integrityStatus?: "balanced" | "gap" | "unknown";
  txCount?: number;
};

export type BankImportPrefs = {
  mergeMode?: BankCsvSaveMergeMode;
  excludeAccountTransfers?: boolean;
  /** Last detected/used format label for UI. */
  lastFormat?: BankCsvFormat | string;
  /** Last Captain account linked on bank import (optional). */
  lastAccountId?: string | null;
  /**
   * Legacy global switch. Ignored: never read, never copied onto accounts.
   * Kept so old localStorage JSON still parses.
   */
  updateFleetCash?: boolean;
  /**
   * File IBAN (hash only) → account the user confirmed for it. Written on a
   * confirmed import, read to preselect the account next time.
   */
  ibanAccountMemory?: BankImportIbanMemory;
  /** Per-account "Update Fleet cash" choice. Missing id → off. */
  updateFleetCashByAccount?: Record<string, boolean>;
};

/** Per-account pref. The legacy global `updateFleetCash` key is not read. */
export function readFleetCashPrefForAccount(
  accountId: string | null | undefined,
  prefs: BankImportPrefs = readBankImportPrefs(),
): boolean | null {
  const id = accountId?.trim() ?? "";
  if (!id) return null;
  const value = prefs.updateFleetCashByAccount?.[id];
  return typeof value === "boolean" ? value : null;
}

export function writeFleetCashPrefForAccount(
  accountId: string,
  value: boolean,
): void {
  const id = accountId.trim();
  if (!id) return;
  const prev = readBankImportPrefs();
  const updateFleetCashByAccount = {
    ...(prev.updateFleetCashByAccount ?? {}),
    [id]: value,
  };
  writeBankImportPrefs({ updateFleetCashByAccount });
}

/**
 * Remember "this file IBAN → this account". Call only after the user
 * confirmed and saved the import. A multi-account file carries no single IBAN.
 */
export function writeBankImportIbanMemory(
  statement:
    | { iban?: string | null; multiStatement?: boolean }
    | null
    | undefined,
  accountId: string | null | undefined,
): void {
  if (!statement || statement.multiStatement === true) return;
  const prev = readBankImportPrefs().ibanAccountMemory;
  const next = rememberBankImportIban(prev, statement.iban, accountId);
  if (Object.keys(next).length === 0) return;
  writeBankImportPrefs({ ibanAccountMemory: next });
}

const DAY_MS = 24 * 60 * 60 * 1000;

function emitHabitChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(BANK_IMPORT_HABIT_CHANGE_EVENT));
}

export function readBankImportLast(): BankImportLastRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BANK_IMPORT_LAST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BankImportLastRecord;
    if (!parsed?.at || typeof parsed.at !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeBankImportLast(record: BankImportLastRecord): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BANK_IMPORT_LAST_KEY, JSON.stringify(record));
    emitHabitChange();
  } catch {
    // private browsing / quota
  }
}

export function readBankImportPrefs(): BankImportPrefs {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(BANK_IMPORT_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as BankImportPrefs;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeBankImportPrefs(prefs: BankImportPrefs): void {
  if (typeof window === "undefined") return;
  try {
    const prev = readBankImportPrefs();
    window.localStorage.setItem(
      BANK_IMPORT_PREFS_KEY,
      JSON.stringify({ ...prev, ...prefs }),
    );
    emitHabitChange();
  } catch {
    // ignore
  }
}

export function readBankImportReminderDismissedAt(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(BANK_IMPORT_REMINDER_DISMISS_KEY);
  } catch {
    return null;
  }
}

export function writeBankImportReminderDismissed(now: Date = new Date()): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      BANK_IMPORT_REMINDER_DISMISS_KEY,
      now.toISOString(),
    );
    emitHabitChange();
  } catch {
    // ignore
  }
}

export function subscribeBankImportHabit(
  onStoreChange: () => void,
): () => void {
  const handler = () => onStoreChange();
  window.addEventListener(BANK_IMPORT_HABIT_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BANK_IMPORT_HABIT_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export type BankImportHabitSnapshot = {
  last: BankImportLastRecord | null;
  dismissedAt: string | null;
};

/** Stable empty snapshot for SSR / first paint. */
export const BANK_IMPORT_HABIT_SERVER_SNAPSHOT: BankImportHabitSnapshot = {
  last: null,
  dismissedAt: null,
};

function bankImportHabitSnapshotKey(state: BankImportHabitSnapshot): string {
  // last is re-parsed from JSON each read — key by raw fields, not identity.
  const last = state.last;
  const lastKey = last
    ? `${last.at}|${last.format}|${last.integrityStatus ?? ""}|${last.txCount ?? ""}`
    : "";
  return `${state.dismissedAt ?? ""}::${lastKey}`;
}

const bankImportHabitSnapshotCache = createKeyedObjectSnapshotCache(
  (): BankImportHabitSnapshot => ({
    last: readBankImportLast(),
    dismissedAt: readBankImportReminderDismissedAt(),
  }),
  bankImportHabitSnapshotKey,
  BANK_IMPORT_HABIT_SERVER_SNAPSHOT,
);

/**
 * Stable snapshot for useSyncExternalStore — must not allocate each call.
 * Returning a fresh object every getSnapshot() triggers React error #185
 * (maximum update depth exceeded).
 */
export function getBankImportHabitClientSnapshot(): BankImportHabitSnapshot {
  return bankImportHabitSnapshotCache.getClientSnapshot();
}

export function getBankImportHabitServerSnapshot(): BankImportHabitSnapshot {
  return bankImportHabitSnapshotCache.getServerSnapshot();
}

/**
 * Pure: should the calm "time to import" strip show?
 * - Never shown if last import is fresh (< stale days)
 * - Never shown during snooze after dismiss
 * - If never imported: show when user has any actuals activity (caller passes hasActuals)
 *   OR always allow when hasActuals is true and no last import (habit formation)
 */
export function shouldShowBankImportReminder(input: {
  lastImportAt: string | null | undefined;
  dismissedAt: string | null | undefined;
  /** When true, user already logs spending — reminder is more useful. */
  hasActualsActivity: boolean;
  now?: Date;
  staleDays?: number;
  snoozeDays?: number;
}): boolean {
  if (!input.hasActualsActivity) return false;

  const now = input.now ?? new Date();
  const staleDays = input.staleDays ?? BANK_IMPORT_REMINDER_STALE_DAYS;
  const snoozeDays = input.snoozeDays ?? BANK_IMPORT_REMINDER_SNOOZE_DAYS;

  if (input.dismissedAt) {
    const dismissed = new Date(input.dismissedAt);
    if (
      !Number.isNaN(dismissed.getTime()) &&
      now.getTime() - dismissed.getTime() < snoozeDays * DAY_MS
    ) {
      return false;
    }
  }

  if (!input.lastImportAt) {
    // No bank import yet, but they use Actuals — soft nudge once (until snooze)
    return true;
  }

  const last = new Date(input.lastImportAt);
  if (Number.isNaN(last.getTime())) return true;

  return now.getTime() - last.getTime() >= staleDays * DAY_MS;
}

export function bankImportReminderHref(period?: {
  year: number;
  month: number;
}): string {
  return budgetSpendImportHref(period);
}

export function daysSinceBankImport(
  lastImportAt: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!lastImportAt) return null;
  const last = new Date(lastImportAt);
  if (Number.isNaN(last.getTime())) return null;
  return Math.floor((now.getTime() - last.getTime()) / DAY_MS);
}

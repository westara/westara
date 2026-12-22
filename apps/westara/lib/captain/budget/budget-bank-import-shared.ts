/** Client-safe bank statement import entry points (Actuals SSOT). */

import { normalizeCaptainPathname } from "@/lib/captain/nav/captain-nav";

export const BUDGET_SPEND_IMPORT_PARAM = "import";
export const BUDGET_SPEND_IMPORT_OPEN_VALUE = "1";

/**
 * Lifted save chrome for BankStatementImportSheet footer.
 * Keeps the gold CTA pinned outside the scroll body without sticky-inside-scroll.
 */
export type BankImportModalSaveChrome = {
  ready: boolean;
  saveDisabled: boolean;
  applying: boolean;
  saveLabel: string;
  /** One-line plan summary (e.g. "3 spending lines · Mar 2026"). */
  summary: string;
  /** Tooltip when save is disabled (all duplicates, etc.). */
  disabledTitle?: string;
  onSave: () => void;
};

/** Routes where ⌘⇧I / Quick Import FAB opens the bank statement sheet. */
export function isCaptainBankQuickImportPath(pathname: string): boolean {
  const path = normalizeCaptainPathname(pathname);
  return path === "/budget" || path === "/budget/spend";
}

export function isBudgetSpendImportOpen(
  raw: string | string[] | undefined,
): boolean {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === BUDGET_SPEND_IMPORT_OPEN_VALUE;
}

export function budgetSpendImportHref(period?: {
  year: number;
  month: number;
}): string {
  const params = new URLSearchParams();
  params.set(BUDGET_SPEND_IMPORT_PARAM, BUDGET_SPEND_IMPORT_OPEN_VALUE);
  if (period) {
    params.set("year", String(period.year));
    params.set("month", String(period.month));
  }
  return `/budget/spend?${params.toString()}`;
}

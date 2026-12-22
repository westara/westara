/** Shared calm Accounts table / list chrome (Bridge / Radar rhythm). */

import { accountConnectionBadge } from "@/lib/captain/accounts/accounts-settings-shared";

/** Clicks inside this subtree must not activate account row navigation. */
export const ACCOUNT_ROW_INTERACTIVE_SELECTOR =
  "[data-account-row-interactive]";

export const ACCOUNTS_TABLE_SHELL_CLASS =
  "captain-desktop-only fleet-table-shell fleet-table-shell--calm overflow-x-auto rounded-none";

export const ACCOUNTS_ROW_BASE_CLASS =
  "fleet-row fleet-row--calm cursor-pointer border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/40";

export const ACCOUNTS_EMPTY_CALM_CLASS =
  "accounts-empty-calm captain-empty-calm text-center text-sm text-muted-foreground";

export const ACCOUNTS_MOBILE_ITEM_CLASS =
  "fleet-mobile-card--calm captain-touch w-full px-1 py-4 text-left transition-colors hover:bg-[var(--foreground-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/30";

/** Type column: status mark gutter (connected / slashed-link) + stacked type labels. */
export const ACCOUNTS_TYPE_STATUS_GUTTER_CLASS =
  "inline-flex h-4 w-4 shrink-0 items-center justify-center";

export type AccountTypeStatusMark = "wallet" | "link" | "unlinked";

/**
 * Typ gutter. The tin keeps the wallet. A live link keeps its mark.
 * A book with no link gets the quiet crossed link.
 */
export function accountTypeStatusMark(input: {
  connectionStatus?: string | null;
  portemonnaie?: boolean;
}): AccountTypeStatusMark {
  if (input.portemonnaie) return "wallet";
  if (accountConnectionBadge(input.connectionStatus)) return "link";
  return "unlinked";
}

export const ACCOUNTS_TYPE_CELL_CLASS = "inline-flex items-center gap-1.5";

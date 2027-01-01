import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";

/** Dedicated illiquid-assets surface on the existing Accounts route. */
export type AccountsSurfaceView = "registry" | "illiquid";

export const ACCOUNTS_ILLIQUID_HREF = "/accounts?view=illiquid";

export const ILLIQUID_HELP_HREF = "/help?item=accounts-illiquid";

export function parseAccountsSurfaceView(
  value: string | null | undefined,
): AccountsSurfaceView {
  return value === "illiquid" ? "illiquid" : "registry";
}

/**
 * Product split: illiquid rows are stored like accounts, but they are not
 * Accounts. Registry lists book accounts, including a given loan.
 * Sachwerte lists only illiquid rows.
 */
export function accountsRowsForSurface<T extends { accountType: string }>(
  rows: readonly T[],
  surfaceView: AccountsSurfaceView,
): T[] {
  if (surfaceView === "illiquid") {
    return rows.filter((row) => isIlliquidAccountType(row.accountType));
  }
  return rows.filter((row) => !isIlliquidAccountType(row.accountType));
}

/** Dispatched from page toolbar to open the account create sheet. */
export const ACCOUNTS_OPEN_CREATE_EVENT = "captain-accounts-open-create";

export type AccountsListView = "list" | "owner" | "bank";

export const ACCOUNTS_LIST_VIEW_DEFAULT: AccountsListView = "owner";

export const ACCOUNTS_LIST_VIEW_STORAGE_KEY = "captain.accounts.list-view.v2";

const ACCOUNTS_LIST_VIEW_CHANGE_EVENT = "captain-accounts-list-view-change";

export function parseAccountsListView(
  value: string | null | undefined,
): AccountsListView | null {
  if (value === "list" || value === "owner" || value === "bank") return value;
  return null;
}

/**
 * Stored layout, limited to segments the page is showing.
 * One owner or one bank falls back to the flat list. The stored value stays.
 */
export function resolveAccountsListView(
  stored: AccountsListView,
  options: { canGroupByOwner: boolean; canGroupByBank: boolean },
): AccountsListView {
  if (stored === "owner" && options.canGroupByOwner) return "owner";
  if (stored === "bank" && options.canGroupByBank) return "bank";
  return "list";
}

export function readAccountsListView(): AccountsListView {
  if (typeof window === "undefined") return ACCOUNTS_LIST_VIEW_DEFAULT;
  try {
    return (
      parseAccountsListView(
        window.localStorage.getItem(ACCOUNTS_LIST_VIEW_STORAGE_KEY),
      ) ?? ACCOUNTS_LIST_VIEW_DEFAULT
    );
  } catch {
    return ACCOUNTS_LIST_VIEW_DEFAULT;
  }
}

export function subscribeAccountsListView(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(ACCOUNTS_LIST_VIEW_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(ACCOUNTS_LIST_VIEW_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeAccountsListView(mode: AccountsListView): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACCOUNTS_LIST_VIEW_STORAGE_KEY, mode);
    window.dispatchEvent(new Event(ACCOUNTS_LIST_VIEW_CHANGE_EVENT));
  } catch {
    /* private mode / quota */
  }
}

export type AccountsPageStats = {
  positions: number;
  events: number;
  totalValue: number;
  cashValue: number;
  btcValue: number;
  equitiesValue: number;
};

export function dispatchAccountsOpenCreate() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ACCOUNTS_OPEN_CREATE_EVENT));
}

/** Accounts with the "add account" form open. */
export const ACCOUNTS_CREATE_HREF = "/accounts?create=1";

/** `?create=1` opens the form once; the address drops it for a reload. */
export function openAccountsCreateFromLink() {
  const url = new URL(window.location.href);
  if (url.searchParams.get("create") !== "1") return;
  url.searchParams.delete("create");
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  dispatchAccountsOpenCreate();
}

/** Refetch the Accounts table after AIS map / sync / disconnect. */
export const ACCOUNTS_ROWS_REFRESH_EVENT = "captain-accounts-rows-refresh";

export function dispatchAccountsRowsRefresh() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ACCOUNTS_ROWS_REFRESH_EVENT));
}

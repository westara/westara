/** Client-safe IBKR Flex connect types — never secrets. */

export type IbkrConnectConnectionStatus = "active" | "error" | "disconnected";

export type IbkrConnectConnectionPublic = {
  id: string;
  accountId: string;
  cashShell: boolean;
  accountLast4: string;
  queryId: string;
  status: IbkrConnectConnectionStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  lastImported: number | null;
  lastSkipOptions: number | null;
  lastSkipFutures: number | null;
  lastSkipShorts: number | null;
  lastSkipUnmapped: number | null;
  openQtyGap: boolean;
  createdAt: string;
  updatedAt: string;
};

export type IbkrConnectPreview = {
  accountLast4: string;
  ibkrAccountIdMasked: string;
  queryId: string;
};

export type IbkrConnectImportedSample = {
  symbol: string;
  type: string;
};

export type IbkrConnectSyncResult = {
  imported: number;
  skippedExisting: number;
  skippedOptions: number;
  skippedFutures: number;
  skippedShorts: number;
  skippedUnmapped: number;
  cashAccounts: number;
  importedSample?: IbkrConnectImportedSample | null;
  partial: boolean;
  openQtyGap: boolean;
};

export const IBKR_CONNECT_SYNC_BUDGET_MS_DEFAULT = 100_000;
export const IBKR_CONNECT_MAX_PER_USER_DEFAULT = 5;
export const IBKR_CONNECT_PARTIAL_CODE = "PARTIAL";

export const IBKR_CONNECT_HELP_ITEM = "data-broker-import";
export const IBKR_CONNECT_HELP_HREF = `/help?item=${IBKR_CONNECT_HELP_ITEM}`;
export const IBKR_FLEX_EXTERNAL_HREF =
  "https://www.interactivebrokers.com/en/trading/reporting.php";

export const IBKR_CONNECT_PICKER_ID = "ibkr:connect";
export const IBKR_CONNECT_PICKER_NAME = "Interactive Brokers";
export const IBKR_CONNECT_PICKER_LOGO_HREF = "/institutions/ibkr-mark.svg";

export function isIbkrConnectPickerId(id: string | null | undefined): boolean {
  return id === IBKR_CONNECT_PICKER_ID;
}

/** Same shape as a bank picker row — logo tile, no BLZ/city meta. */
export function ibkrConnectPickerInstitution(): {
  id: typeof IBKR_CONNECT_PICKER_ID;
  name: typeof IBKR_CONNECT_PICKER_NAME;
  bic: null;
  blz: null;
  city: null;
  logo: typeof IBKR_CONNECT_PICKER_LOGO_HREF;
  countries: string[];
  transactionTotalDays: null;
} {
  return {
    id: IBKR_CONNECT_PICKER_ID,
    name: IBKR_CONNECT_PICKER_NAME,
    bic: null,
    blz: null,
    city: null,
    logo: IBKR_CONNECT_PICKER_LOGO_HREF,
    countries: [],
    transactionTotalDays: null,
  };
}

/** Prepend IBKR into the same institution list captains already scan. */
export function withIbkrConnectPicker<T extends { id: string }>(
  institutions: readonly T[],
  include: boolean,
  row: T,
): T[] {
  if (!include) return institutions.slice();
  return [row, ...institutions.filter((item) => item.id !== row.id)];
}

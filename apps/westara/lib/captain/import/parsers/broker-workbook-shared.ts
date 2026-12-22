/** Build multi-sheet import documents from broker-parsed transaction rows. */

import {
  accountTypeLabel,
  mapAccountType,
} from "@/lib/captain/accounts/accounts-settings-shared";
import type { ImportSourceAccount } from "@/lib/captain/import/import-source-account-shared";
import {
  encodeWestaraImportDocument,
  westaraImportFileFromBuffer,
} from "@/lib/captain/import/westara-import-document-shared";

export type BrokerTransactionRow = {
  Date: string | number | Date;
  Account: string;
  Symbol: string;
  Name?: string;
  Type: string;
  Qty?: number | string | null;
  Price?: number | string | null;
  Amount?: number | string | null;
  Fee?: number | string | null;
  Tax?: number | string | null;
  Currency?: string;
  /** Native currency → portfolio base (e.g. CAD→EUR). Defaults to 1 when omitted. */
  "FX Rate"?: number | string | null;
  Exchange?: string;
  ISIN?: string;
  WKN?: string;
  /** eToro CSV "Asset type" (Crypto, Stocks). Not the buy/sell Type. */
  "Asset Type"?: string;
  Notes?: string;
  /** Broker order / position id when available. */
  "External Ref"?: string;
};

function str(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

/**
 * Broker exports carry no holder field. Never guess an owner from the account
 * name (a first-name regex would mislabel other tenants' accounts); the user
 * assigns owners after import.
 */
function inferOwnerLabel(_accountName: string): string {
  return "Primary";
}

function accountTypeWorkbookLabel(accountName: string): string {
  const accountType = mapAccountType(undefined, accountName);
  return accountTypeLabel(accountType);
}

function modeCurrency(values: string[]): string {
  if (!values.length) return "EUR";
  const counts = new Map<string, number>();
  for (const value of values) {
    const code = value.trim().toUpperCase() || "EUR";
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "EUR";
}

function deriveAccountsFromTransactions(
  transactions: BrokerTransactionRow[],
): Record<string, unknown>[] {
  const currenciesByAccount = new Map<string, string[]>();
  for (const tx of transactions) {
    const account = str(tx.Account);
    if (!account) continue;
    const list = currenciesByAccount.get(account) ?? [];
    list.push(str(tx.Currency) || "EUR");
    currenciesByAccount.set(account, list);
  }

  return [...currenciesByAccount.keys()].sort().map((name) => ({
    Name: name,
    Type: accountTypeWorkbookLabel(name),
    Owner: inferOwnerLabel(name),
    Currency: modeCurrency(currenciesByAccount.get(name) ?? ["EUR"]),
  }));
}

export function buildWestaraImportFromBrokerRows(
  transactions: BrokerTransactionRow[],
  options?: { defaultAccount?: string; source?: ImportSourceAccount },
): ArrayBuffer {
  const normalized = transactions
    .map((row) => ({
      ...row,
      Account: str(row.Account) || options?.defaultAccount || "Imported Broker",
      Symbol: str(row.Symbol) || "UNKNOWN",
      Type: str(row.Type),
      Name: str(row.Name) || undefined,
    }))
    .filter((row) => row.Type.length > 0 && row.Account.length > 0);

  if (normalized.length === 0) {
    throw new Error("No importable transaction rows found");
  }

  const accounts = deriveAccountsFromTransactions(normalized);
  return encodeWestaraImportDocument(
    {
      Accounts: accounts,
      Transactions: normalized as unknown as Record<string, unknown>[],
    },
    options?.source,
  );
}

export { westaraImportFileFromBuffer };

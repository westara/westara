/** Client-safe logbook create defaults. */

import {
  defaultTransactionTypeForAccountType,
  isBtcAccountType,
  isCashAccountType,
  quickLogActionForAccount,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  isXbtForkSymbol,
  XBT_FORK_BOOK_SYMBOL,
} from "@/lib/captain/pricing/xbt-live-shared";

export type QuickLogDefaults = {
  accountId?: string;
  symbol?: string;
  transactionType: TransactionType;
};

function accountById(accounts: FleetAccount[], accountId?: string) {
  if (!accountId) return undefined;
  return accounts.find((account) => account.id === accountId);
}

function firstAccountOfType(
  accounts: FleetAccount[],
  predicate: (account: FleetAccount) => boolean,
) {
  return accounts.find(predicate);
}

function defaultsForAccount(
  account: FleetAccount,
  symbolOverride?: string,
): QuickLogDefaults {
  const action = quickLogActionForAccount(account, { symbolOverride });
  if (!action) {
    return { transactionType: "buy" };
  }
  return {
    accountId: account.id,
    symbol: action.symbol,
    transactionType: action.transactionType,
  };
}

function defaultsForSymbol(
  accounts: FleetAccount[],
  symbol: string,
  accountId?: string,
): QuickLogDefaults {
  const normalized = symbol.trim().toUpperCase();
  const account =
    accountById(accounts, accountId) ??
    accounts[0] ??
    firstAccountOfType(accounts, () => true);

  if (!account) {
    return { transactionType: "buy" };
  }

  if (isLogbookCashSymbol(normalized)) {
    const action = quickLogActionForAccount(account);
    if (!action) {
      return { transactionType: "buy" };
    }
    return {
      accountId: account.id,
      symbol: action.symbol,
      transactionType: action.transactionType,
    };
  }

  if (isXbtForkSymbol(normalized)) {
    return {
      accountId: account.id,
      symbol: XBT_FORK_BOOK_SYMBOL,
      transactionType: "buy",
    };
  }

  if (isBtcSymbol(normalized)) {
    const btcAccount =
      accountById(accounts, accountId) ??
      firstAccountOfType(accounts, (entry) =>
        isBtcAccountType(entry.accountType),
      ) ??
      account;
    return {
      accountId: btcAccount.id,
      symbol: "BTC",
      transactionType: "buy",
    };
  }

  return {
    accountId: account.id,
    symbol: normalized,
    transactionType: "buy",
  };
}

/** Route + URL aware defaults for logbook create sheets. */
export function resolveQuickLogDefaults(input: {
  pathname: string;
  searchParams: URLSearchParams;
  accounts: FleetAccount[];
}): QuickLogDefaults {
  const { pathname, searchParams, accounts } = input;
  const accountId = searchParams.get("accountId") ?? undefined;
  const highlight = searchParams.get("highlight")?.trim();

  if (pathname.startsWith("/fleet") && highlight) {
    return defaultsForSymbol(accounts, highlight, accountId);
  }

  if (pathname.startsWith("/fleet")) {
    const scoped = accountById(accounts, accountId);
    if (scoped) return defaultsForAccount(scoped);
  }

  if (pathname.startsWith("/accounts")) {
    const cashAccount = firstAccountOfType(accounts, (account) =>
      isCashAccountType(account.accountType),
    );
    if (cashAccount) return defaultsForAccount(cashAccount);
  }

  if (pathname.startsWith("/log")) {
    const scoped = accountById(accounts, accountId);
    if (scoped) {
      const type = searchParams.get("type");
      const transactionType =
        type === "sell" ||
        type === "buy" ||
        type === "transfer_in" ||
        type === "transfer_out" ||
        type === "opening_balance"
          ? (type as TransactionType)
          : defaultTransactionTypeForAccountType(scoped.accountType);
      const base = defaultsForAccount(scoped);
      return { ...base, transactionType };
    }
  }

  const portfolioAccount = firstAccountOfType(
    accounts,
    (account) =>
      account.accountType === "bank_portfolio" &&
      account.statementBook !== true,
  );
  if (portfolioAccount) return defaultsForAccount(portfolioAccount);
  const other = accounts.find((account) => account.statementBook !== true);
  if (other) return defaultsForAccount(other);

  return { transactionType: "buy" };
}

/**
 * Project a wallet's cash holdings from its logbook inside the caller's
 * transaction. Fleet, the AUM snapshot, and AI context read `holdings`.
 */

import "server-only";

import { createHash } from "node:crypto";

import { and, eq, ne } from "drizzle-orm";

import { accountHubAisOwnsCash } from "@/lib/captain/accounts/account-hub-actions-shared";
import {
  cashWithdrawalLogbookExternalRef,
  isCashWithdrawalSplitSource,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  computeCashPositionFromEvents,
  type LogbookPositionEvent,
} from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";
import { defaultSymbolForAccountType } from "@/lib/captain/pricing/instrument-identity-shared";
import type { CaptainDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import {
  accounts,
  bankAisConnections,
  holdings,
  transactions,
} from "@/lib/db/domain-schema";

/** Cash symbol stored on a `bank_cash` book (EUR, CHF, …). */
export function walletCashSymbol(
  nativeCurrency: string | null | undefined,
): string {
  return defaultSymbolForAccountType(
    "bank_cash",
    nativeCurrency?.trim() || "EUR",
  );
}

/** Public account id for recompute output. Never the raw uuid. */
export function walletHoldingAccountHash(accountId: string): string {
  return createHash("sha256").update(accountId).digest("hex").slice(0, 12);
}

export function formatWalletHoldingSum(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2);
}

/** True when the cent-rounded sums differ (20 vs 20.004 does not). */
export function walletHoldingSumsDrift(
  oldSum: number,
  newSum: number,
): boolean {
  return Math.round(oldSum * 100) !== Math.round(newSum * 100);
}

function cashSymbol(raw: string | null | undefined): string | null {
  const symbol = raw?.trim().toUpperCase() ?? "";
  return symbol && isLogbookCashSymbol(symbol) ? symbol : null;
}

function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

type CashBook = {
  symbols: string[];
  oldSum: number;
  newSum: number;
};

/**
 * Native currency plus every cash symbol already on the book. A stale CASH
 * sibling has to move when the logbook rows are EUR.
 */
async function loadWalletCashBook(
  db: CaptainDb,
  userId: string,
  accountId: string,
  nativeCurrency: string | null,
): Promise<CashBook> {
  const symbols = new Set<string>();
  const native = cashSymbol(walletCashSymbol(nativeCurrency));
  if (native) symbols.add(native);

  const [held, booked] = await Promise.all([
    db
      .select({ symbol: holdings.symbol, quantity: holdings.quantity })
      .from(holdings)
      .where(
        and(eq(holdings.userId, userId), eq(holdings.accountId, accountId)),
      ),
    db
      .select({
        symbol: transactions.symbol,
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
        price: transactions.price,
        amountEur: transactions.amountEur,
        transactionDate: transactions.transactionDate,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
        ),
      ),
  ]);

  let oldSum = 0;
  for (const row of held) {
    const symbol = cashSymbol(row.symbol);
    if (!symbol) continue;
    symbols.add(symbol);
    oldSum += num(row.quantity);
  }

  const events = new Map<string, LogbookPositionEvent[]>();
  for (const row of booked) {
    const symbol = cashSymbol(row.symbol);
    if (!symbol) continue;
    symbols.add(symbol);
    const list = events.get(symbol) ?? [];
    list.push({
      transactionType: row.transactionType,
      quantity: num(row.quantity),
      price: row.price == null ? null : num(row.price),
      amountEur: num(row.amountEur),
      transactionDate: normalizeLedgerEventDate(row.transactionDate),
      createdAt: row.createdAt,
    });
    events.set(symbol, list);
  }

  let newSum = 0;
  for (const symbol of symbols) {
    newSum += computeCashPositionFromEvents(events.get(symbol) ?? []).quantity;
  }
  return { symbols: [...symbols], oldSum, newSum };
}

/**
 * Rebuild every cash symbol on one wallet. No-op when the account is gone
 * or is not `bank_cash`. Caller owns the transaction.
 */
export async function refreshWalletHoldingWithDb(
  db: CaptainDb,
  userId: string,
  walletAccountId: string,
): Promise<void> {
  const [account] = await db
    .select({
      id: accounts.id,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
    })
    .from(accounts)
    .where(and(eq(accounts.id, walletAccountId), eq(accounts.userId, userId)))
    .limit(1);
  if (account?.accountType !== "bank_cash") return;
  const book = await loadWalletCashBook(
    db,
    userId,
    account.id,
    account.nativeCurrency,
  );
  for (const symbol of book.symbols) {
    await rebuildHoldingForSymbol(db, userId, account.id, symbol);
  }
}

/** Deposit rows plus the current link target, after a cash-withdrawal split. */
export async function refreshSplitWalletHoldings(
  db: CaptainDb,
  userId: string,
  identityId: string,
  bankAccountId: string | null,
  bookingText: { payee: string | null; bankPayee: string | null },
): Promise<void> {
  if (!isCashWithdrawalSplitSource(bookingText.payee, bookingText.bankPayee)) {
    return;
  }
  const ids = new Set<string>();
  const deposits = await db
    .select({ accountId: transactions.accountId })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(
          transactions.externalRef,
          cashWithdrawalLogbookExternalRef(identityId),
        ),
      ),
    );
  for (const row of deposits) ids.add(row.accountId);
  if (bankAccountId) {
    const links = await db
      .select({ id: cashWalletLinks.walletAccountId })
      .from(cashWalletLinks)
      .where(
        and(
          eq(cashWalletLinks.userId, userId),
          eq(cashWalletLinks.bankAccountId, bankAccountId),
        ),
      );
    for (const link of links) ids.add(link.id);
  }
  for (const accountId of ids) {
    await refreshWalletHoldingWithDb(db, userId, accountId);
  }
}

export type WalletHoldingDrift = {
  accountHash: string;
  oldSum: string;
  newSum: string;
};

export type WalletHoldingRecomputeResult = {
  accounts: number;
  unchanged: number;
  drifted: number;
  drifts: WalletHoldingDrift[];
};

/**
 * Diff (and, when `apply`, rewrite) cash holdings for this user's wallets.
 * Scope: active `bank_cash` that is the Portemonnaie or a wallet-link target,
 * not an open-banking book, in a logbook cash currency.
 */
export async function recomputeWalletHoldingsForUserWithDb(
  db: CaptainDb,
  userId: string,
  options: { apply: boolean },
): Promise<WalletHoldingRecomputeResult> {
  const [rows, links, aisRows] = await Promise.all([
    db
      .select({
        id: accounts.id,
        accountType: accounts.accountType,
        isActive: accounts.isActive,
        nativeCurrency: accounts.nativeCurrency,
        connectionStatus: accounts.connectionStatus,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(
        and(eq(accounts.userId, userId), eq(accounts.accountType, "bank_cash")),
      ),
    db
      .select({ walletAccountId: cashWalletLinks.walletAccountId })
      .from(cashWalletLinks)
      .where(eq(cashWalletLinks.userId, userId)),
    db
      .select({ accountId: bankAisConnections.accountId })
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          ne(bankAisConnections.status, "revoked"),
        ),
      ),
  ]);
  const linked = new Set(links.map((row) => row.walletAccountId));
  const aisIds = new Set(
    aisRows.flatMap((row) => (row.accountId ? [row.accountId] : [])),
  );
  const drifts: WalletHoldingDrift[] = [];
  let accountCount = 0;
  let unchanged = 0;
  for (const account of rows) {
    if (account.isActive === false) continue;
    const native = cashSymbol(walletCashSymbol(account.nativeCurrency));
    if (!native) continue;
    if (!account.isPortemonnaie && !linked.has(account.id)) continue;
    if (
      accountHubAisOwnsCash({
        accountType: account.accountType,
        connectionStatus: account.connectionStatus,
        hasBankLink: aisIds.has(account.id),
      })
    ) {
      continue;
    }
    accountCount += 1;
    const book = await loadWalletCashBook(
      db,
      userId,
      account.id,
      account.nativeCurrency,
    );
    if (!walletHoldingSumsDrift(book.oldSum, book.newSum)) {
      unchanged += 1;
      continue;
    }
    drifts.push({
      accountHash: walletHoldingAccountHash(account.id),
      oldSum: formatWalletHoldingSum(book.oldSum),
      newSum: formatWalletHoldingSum(book.newSum),
    });
    if (options.apply) {
      await refreshWalletHoldingWithDb(db, userId, account.id);
    }
  }
  drifts.sort((a, b) => a.accountHash.localeCompare(b.accountHash));
  return {
    accounts: accountCount,
    unchanged,
    drifted: drifts.length,
    drifts,
  };
}

/**
 * A designated EUR Portemonnaie is cash in hand. A write that leaves it
 * below zero rolls back. Giro, savings, and cards are not checked here.
 * An already-negative wallet stays until a write would keep it there.
 */

import "server-only";

import { and, eq, inArray, or, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import {
  type CashTinAccount,
  isDesignatedPortemonnaie,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { CaptainDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, bankAisConnections } from "@/lib/db/domain-schema";

export const PORTEMONNAIE_NON_NEGATIVE_MESSAGE =
  "A wallet is cash in hand and cannot go below zero.";

/** True when the derived balance is below zero at cent precision. */
export function portemonnaieBalanceIsNegative(balance: number): boolean {
  if (!Number.isFinite(balance)) return true;
  return Math.round(balance * 100) / 100 < 0;
}

/** Refuse a stored balance that is already below zero. Does not clamp. */
export function assertPortemonnaieBalance(balance: number): void {
  if (!portemonnaieBalanceIsNegative(balance)) return;
  throw new DomainError("PORTEMONNAIE_NON_NEGATIVE", {
    httpStatus: 409,
    message: PORTEMONNAIE_NON_NEGATIVE_MESSAGE,
  });
}

/**
 * The floor covers the wallet the card shows: a flagged EUR Portemonnaie,
 * or the wallet side of a cash link. Open banking, a Giro/savings/card
 * title, an inactive book, and a non-EUR book stay out.
 */
export function portemonnaieFloorApplies(
  account: CashTinAccount & { isPortemonnaie?: boolean },
  linkedAsWallet: boolean,
): boolean {
  if (account.isPortemonnaie !== true && !linkedAsWallet) return false;
  return isDesignatedPortemonnaie({
    ...account,
    isPortemonnaie: true,
  });
}

/**
 * After a consistent write, refuse when any of these accounts is a
 * designated EUR Portemonnaie and its derived balance is below zero.
 * No-op when none of the ids is flagged or linked as that wallet.
 */
export async function assertDesignatedPortemonnaieNonNegative(
  db: CaptainDb,
  userId: string,
  accountIds: readonly (string | null | undefined)[],
): Promise<void> {
  const ids = [
    ...new Set(accountIds.filter((id): id is string => Boolean(id?.trim()))),
  ];
  if (ids.length === 0 || !userId.trim()) return;

  const links = await db
    .select({ walletAccountId: cashWalletLinks.walletAccountId })
    .from(cashWalletLinks)
    .where(
      and(
        eq(cashWalletLinks.userId, userId),
        inArray(cashWalletLinks.walletAccountId, ids),
      ),
    );
  const linkedIds = new Set(links.map((row) => row.walletAccountId));
  const membership =
    linkedIds.size > 0
      ? or(
          eq(accounts.isPortemonnaie, true),
          inArray(accounts.id, [...linkedIds]),
        )
      : eq(accounts.isPortemonnaie, true);

  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      accountType: accounts.accountType,
      isActive: accounts.isActive,
      connectionStatus: accounts.connectionStatus,
      nativeCurrency: accounts.nativeCurrency,
      isPortemonnaie: accounts.isPortemonnaie,
    })
    .from(accounts)
    .where(
      and(eq(accounts.userId, userId), inArray(accounts.id, ids), membership),
    );
  if (rows.length === 0) return;

  const bankLinks = await db
    .select({ accountId: bankAisConnections.accountId })
    .from(bankAisConnections)
    .where(
      and(
        eq(bankAisConnections.userId, userId),
        inArray(
          bankAisConnections.accountId,
          rows.map((row) => row.id),
        ),
        sql`${bankAisConnections.status} <> 'revoked'`,
      ),
    );
  const bankLinked = new Set(
    bankLinks
      .map((row) => row.accountId)
      .filter((id): id is string => Boolean(id)),
  );
  const designated = rows.filter((row) =>
    portemonnaieFloorApplies(
      { ...row, hasBankLink: bankLinked.has(row.id) },
      linkedIds.has(row.id),
    ),
  );
  if (designated.length === 0) return;

  const balances = await loadCashWalletBalances(
    db,
    [userId],
    designated.map((row) => row.id),
  );
  for (const row of designated) {
    assertPortemonnaieBalance(balances.get(row.id) ?? 0);
  }
}

/**
 * Portemonnaie S5 (D4, S4 scope exception closed): stored AUM snapshots
 * (price-service) skip foreign-currency Portemonnaie wallets, with the same
 * predicate as getNetWorthFleetRows (only is_portemonnaie or a
 * cash_wallet_links wallet; never a bank-linked or connected account).
 */

import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { isFxCashWallet } from "@/lib/captain/budget/budget-cash-fx-networth-shared";
import { linkedAccountIds } from "@/lib/captain/budget/budget-cash-linked-accounts";
import { isPortemonnaieEnabledForUserInDb } from "@/lib/captain/budget/portemonnaie-enabled";
import type { CaptainDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts } from "@/lib/db/domain-schema";

export async function fxCashWalletAccountIdsForUser(
  db: CaptainDb,
  userId: string,
): Promise<ReadonlySet<string>> {
  if (!(await isPortemonnaieEnabledForUserInDb(db, userId))) return new Set();
  const found = await db
    .select({
      id: accounts.id,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      connectionStatus: accounts.connectionStatus,
      isPortemonnaie: accounts.isPortemonnaie,
    })
    .from(accounts)
    .where(
      and(eq(accounts.userId, userId), eq(accounts.accountType, "bank_cash")),
    );
  if (found.length === 0) return new Set();
  const ids = found.map((row) => row.id);
  const walletLinks = await db
    .select({ walletAccountId: cashWalletLinks.walletAccountId })
    .from(cashWalletLinks)
    .where(inArray(cashWalletLinks.walletAccountId, ids));
  const linkedWallets = new Set(walletLinks.map((l) => l.walletAccountId));
  const bankLinked = await linkedAccountIds(db, userId, ids);
  return new Set(
    found
      .filter((row) =>
        isFxCashWallet({
          ...row,
          hasBankLink: bankLinked.has(row.id),
          isLinkedWallet: linkedWallets.has(row.id),
        }),
      )
      .map((row) => row.id),
  );
}

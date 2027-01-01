/**
 * Bargeld Portemonnaie account guards: write check and promote.
 * Split from budget-cash-wallet.ts (file-size cap); re-exported there.
 */

import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { assertPortemonnaieBalance } from "@/lib/captain/budget/budget-cash-floor";
import { linkedAccountIds } from "@/lib/captain/budget/budget-cash-linked-accounts";
import { canWriteCashWalletAccount } from "@/lib/captain/budget/budget-cash-members-shared";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { isEligibleCashTinAccount } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { CaptainDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/**
 * Portemonnaie writes need an explicit same-household ?person= pick when the
 * wallet is not the actor's. Outside the household → 403.
 */
export async function assertCashWalletWriteAllowed(
  db: CaptainDb,
  input: {
    actorUserId: string;
    personFilter: HouseholdPersonFilter;
    memberUserIds: readonly string[];
    accountId: string | null | undefined;
  },
): Promise<void> {
  if (!input.accountId) return;
  const [row] = await db
    .select({
      userId: accounts.userId,
      isPortemonnaie: accounts.isPortemonnaie,
    })
    .from(accounts)
    .where(eq(accounts.id, input.accountId))
    .limit(1);
  if (!row) return;
  if (
    !canWriteCashWalletAccount({
      actorUserId: input.actorUserId,
      accountUserId: row.userId,
      isPortemonnaie: row.isPortemonnaie,
      personFilter: input.personFilter,
      householdMemberUserIds: input.memberUserIds,
    })
  ) {
    throw new DomainError("CASH_WALLET_OWN_ONLY", { httpStatus: 403 });
  }
}

/**
 * Turn one manual EUR Bargeld account into this member's Portemonnaie.
 * Refuses a Giro/savings/card title, open banking, and a second EUR wallet.
 */
export async function promoteCashAccountToPortemonnaie(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<void> {
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);
  await withHouseholdLedgerWrite(ledger, async (db) => {
    const [row] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        name: accounts.name,
        accountType: accounts.accountType,
        isActive: accounts.isActive,
        connectionStatus: accounts.connectionStatus,
        nativeCurrency: accounts.nativeCurrency,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
      .limit(1);
    if (!row) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    if (row.isPortemonnaie) return;
    const linked = await linkedAccountIds(db, userId, [row.id]);
    if (
      !isEligibleCashTinAccount({ ...row, hasBankLink: linked.has(row.id) })
    ) {
      throw new DomainError("PORTEMONNAIE_NOT_CASH", { httpStatus: 409 });
    }
    const [other] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.isPortemonnaie, true),
          sql`upper(${accounts.nativeCurrency}) = 'EUR'`,
          sql`${accounts.id} <> ${row.id}`,
        ),
      )
      .limit(1);
    if (other)
      throw new DomainError("PORTEMONNAIE_EXISTS", { httpStatus: 409 });
    const balance =
      (await loadCashWalletBalances(db, [userId], [row.id])).get(row.id) ?? 0;
    assertPortemonnaieBalance(balance);
    await db
      .update(accounts)
      // Cash in hand is never a savings account, and the form has no switch.
      .set({ isPortemonnaie: true, savingsAccount: false })
      .where(and(eq(accounts.id, row.id), eq(accounts.userId, userId)));
    await refreshWalletHoldingWithDb(db, userId, row.id);
  });
}

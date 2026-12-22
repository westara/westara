/**
 * One Ausgabe from the Portemonnaie. Deposited ATM slips take the oldest
 * euros first; the rest is a wallet expense. Auto-category must not rewrite
 * the unspent remainder, or euros the captain did not spend leave the tin.
 */

import "server-only";

import { and, inArray, like } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import {
  cashActiveWalletId,
  cashFaceBalance,
  cashFaceWallets,
} from "@/lib/captain/budget/budget-cash-members-shared";
import {
  cashSpendAmountAllowed,
  isDepositedSpendSlip,
  planPortemonnaieSpend,
} from "@/lib/captain/budget/budget-cash-spend-shared";
import { loadCashOverview } from "@/lib/captain/budget/budget-cash-wallet";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { getBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories";
import { splitBudgetTransactionInDb } from "@/lib/captain/budget/budget-split";
import { createBudgetTransactionInDb } from "@/lib/captain/budget/budget-transactions";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { accounts, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const AUSGABE_PAYEE = "Ausgabe";

export async function spendCashFromWallet(
  actorUserId: string,
  input: {
    amount: number;
    category: string;
    date: string;
    notes?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ walletExpense: number; slips: number }> {
  if (!(await isPortemonnaieEnabledForUser(actorUserId))) {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
  const category = input.category.trim();
  if (!category || isBudgetAccountTransferCategory(category)) {
    throw new DomainError("INVALID_CATEGORY");
  }
  const overview = await loadCashOverview(actorUserId, personFilter);
  const memberUserId =
    personFilter.kind === "person" ? personFilter.userId : null;
  const face = cashFaceWallets(overview.wallets, memberUserId, actorUserId);
  const walletId = cashActiveWalletId(
    overview.wallets,
    memberUserId,
    actorUserId,
  );
  if (!walletId || face.length === 0) {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
  const stand = cashFaceBalance(face);
  const faceIds = face.map((row) => row.id);
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const depositedIdentityIds = await withHouseholdLedgerDb(
    ledger,
    async (db) => {
      const rows = await db
        .select({ externalRef: transactions.externalRef })
        .from(transactions)
        .where(
          and(
            ledgerUserIdPredicate(transactions.userId, ledger.filterUserIds),
            inArray(transactions.accountId, faceIds),
            like(
              transactions.externalRef,
              `${CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX}%`,
            ),
          ),
        );
      const ids: string[] = [];
      for (const row of rows) {
        const ref = row.externalRef?.trim() ?? "";
        if (!ref.toLowerCase().startsWith(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX)) {
          continue;
        }
        const id = ref.slice(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX.length);
        if (id) ids.push(id);
      }
      return ids;
    },
  );
  const slips = overview.open
    .filter(
      (row) =>
        faceIds.includes(row.walletAccountId) &&
        isDepositedSpendSlip({
          autoRest: row.autoRest,
          identityId: row.budgetTransactionId,
          depositedIdentityIds,
        }),
    )
    .map((row) => ({
      id: row.budgetTransactionId,
      date: row.date,
      amount: row.amount,
      autoRest: row.autoRest,
    }));
  const plan = planPortemonnaieSpend({
    stand,
    amount: input.amount,
    slips,
  });
  if (!plan.ok) {
    throw new DomainError(
      plan.reason === "empty" ? "CASH_SPEND_EMPTY" : "CASH_SPEND_OVER_BALANCE",
      { httpStatus: plan.reason === "empty" ? 400 : 409 },
    );
  }
  // One transaction for the whole spend: the face wallets are locked first,
  // the stand is read under that lock, and both writes (the slip splits and
  // the wallet leg) run inside it. A second spend on the same member waits
  // for the lock and then measures the balance the first spend left.
  await withHouseholdLedgerWrite(ledger, async (db) => {
    await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          ledgerUserIdPredicate(accounts.userId, ledger.filterUserIds),
          inArray(accounts.id, faceIds),
        ),
      )
      .for("update");
    const balances = await loadCashWalletBalances(
      db,
      ledger.filterUserIds,
      faceIds,
    );
    const lockedStand = cashFaceBalance(
      face.map((wallet) => ({
        ...wallet,
        balance: balances.get(wallet.id) ?? 0,
      })),
    );
    if (!cashSpendAmountAllowed(input.amount, lockedStand)) {
      throw new DomainError("CASH_SPEND_OVER_BALANCE", { httpStatus: 409 });
    }
    // Slips first, then the wallet rest. Both write the tin down, so both
    // run under the same lock.
    for (const allocation of plan.allocations) {
      await splitBudgetTransactionInDb(
        db,
        ledger,
        actorUserId,
        allocation.slipId,
        {
          mode: "append",
          parts: [
            {
              amount: allocation.amount,
              category,
              notes: input.notes?.trim() || null,
            },
          ],
          remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        },
        {
          recordCashStack: true,
          skipCashAutoCategory: true,
          allowSingleSpendLeg: true,
        },
      );
    }
    if (plan.walletExpense > 0) {
      const custom = await getBudgetCustomCategories(
        ledger.writeUserId ?? actorUserId,
      );
      await createBudgetTransactionInDb(
        db,
        ledger,
        ledger.writeUserId ?? actorUserId,
        actorUserId,
        custom,
        {
          date: input.date,
          payee: AUSGABE_PAYEE,
          amount: plan.walletExpense,
          flow: "expense",
          category,
          notes: input.notes?.trim() || null,
          accountId: walletId,
        },
      );
    }
    for (const wallet of face) {
      await refreshWalletHoldingWithDb(db, wallet.userId, wallet.id);
    }
  });
  return { walletExpense: plan.walletExpense, slips: plan.allocations.length };
}

import "server-only";

import { and, eq, gte, isNull } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { cfoPackTodayIso } from "@/lib/captain/ai/cfo-pack-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { budgetSplitRoleOf } from "@/lib/captain/budget/budget-split-shared";
import { updateBudgetTransaction } from "@/lib/captain/budget/budget-transactions";
import {
  activeOwnTransferDismissalKeys,
  normalizeOwnTransferDismissals,
  type OwnTransferApplyChange,
  type OwnTransferDismissal,
  type OwnTransferProposalCard,
  type OwnTransferProposalGroup,
  type OwnTransferProposalLine,
  ownTransferApplyChanges,
  ownTransferDetailLines,
  ownTransferLookbackStart,
  parseOwnTransferPairKey,
  planOwnAccountTransferProposals,
  toOwnTransferProposalCard,
  withOwnTransferDismissal,
} from "@/lib/captain/budget/own-account-transfer-proposal-shared";
import {
  planSavingsSuggestions,
  type SavingsSuggestionGroup,
  savingsSuggestionApplyIds,
} from "@/lib/captain/budget/savings-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { ensureCaptainProfileShell } from "@/lib/captain/profile/ensure-captain-profile";
import { userSettings } from "@/lib/db/auth-schema";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type OwnTransferProposalDetail = OwnTransferProposalCard & {
  lines: OwnTransferProposalLine[];
  remaining: number;
};

async function todayIso(userId: string): Promise<string> {
  const profile = await getCaptainProfile(userId);
  return cfoPackTodayIso(new Date(), profile.timezone);
}

type LoadedTransferBooks = {
  today: string;
  dismissals: OwnTransferDismissal[];
  accounts: {
    id: string;
    name: string;
    accountType: string;
    isActive: boolean;
    savingsAccount: boolean | null;
    statementBook: boolean;
  }[];
  legs: {
    id: string;
    date: string;
    amount: number;
    flow: "income" | "expense";
    accountId: string | null;
    category: string;
    cleared: boolean;
    transferPairId: string | null;
  }[];
};

async function loadBooks(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<LoadedTransferBooks> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return {
      today: cfoPackTodayIso(new Date()),
      dismissals: [],
      accounts: [],
      legs: [],
    };
  }
  const today = await todayIso(actorUserId);
  return withHouseholdLedgerDb(scope, async (db) => {
    const [settings] = await db
      .select({ dismissals: userSettings.ownTransferDismissals })
      .from(userSettings)
      .where(eq(userSettings.userId, actorUserId))
      .limit(1);
    const accountRows = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        accountType: accounts.accountType,
        isActive: accounts.isActive,
        savingsAccount: accounts.savingsAccount,
        statementBook: accounts.statementBook,
      })
      .from(accounts)
      .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds));
    const bookingRows = await db
      .select({
        id: budgetTransactions.id,
        date: budgetTransactions.date,
        amount: budgetTransactions.amount,
        flow: budgetTransactions.flow,
        accountId: budgetTransactions.accountId,
        category: budgetTransactions.category,
        cleared: budgetTransactions.cleared,
        transferPairId: budgetTransactions.transferPairId,
        splitRole: budgetTransactions.splitRole,
      })
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
          gte(budgetTransactions.date, ownTransferLookbackStart(today)),
          eq(budgetTransactions.cleared, false),
          isNull(budgetTransactions.transferPairId),
        ),
      );
    return {
      today,
      dismissals: normalizeOwnTransferDismissals(settings?.dismissals),
      accounts: accountRows.map((row) => ({
        id: row.id,
        name: row.name,
        accountType: row.accountType,
        isActive: row.isActive,
        savingsAccount: row.savingsAccount,
        statementBook: row.statementBook === true,
      })),
      legs: bookingRows.flatMap((row) => {
        // Identity and legs are frozen. Planners must not pair them.
        const role = budgetSplitRoleOf(row.splitRole);
        if (role === "identity" || role === "leg") return [];
        return [
          {
            id: row.id,
            date: String(row.date).slice(0, 10),
            amount: Number(row.amount),
            flow:
              row.flow === "income"
                ? ("income" as const)
                : ("expense" as const),
            accountId: row.accountId,
            category: row.category,
            cleared: row.cleared,
            transferPairId: row.transferPairId,
          },
        ];
      }),
    };
  });
}

async function loadGroups(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<{ today: string; groups: OwnTransferProposalGroup[] }> {
  const books = await loadBooks(actorUserId, personFilter);
  return {
    today: books.today,
    groups: planOwnAccountTransferProposals({
      todayIso: books.today,
      onOrAfter: ownTransferLookbackStart(books.today),
      dismissals: books.dismissals,
      accounts: books.accounts,
      legs: books.legs,
    }),
  };
}

function savingsGroupsFromBooks(
  books: LoadedTransferBooks,
): SavingsSuggestionGroup[] {
  return planSavingsSuggestions({
    legs: books.legs,
    accounts: books.accounts,
    dismissedPairKeys: [
      ...activeOwnTransferDismissalKeys(books.dismissals, books.today),
    ],
  });
}

export async function listOwnAccountTransferProposals(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<OwnTransferProposalCard[]> {
  const { groups } = await loadGroups(actorUserId, personFilter);
  return groups.map(toOwnTransferProposalCard);
}

/** Rules-page pairs plus Sparen suggestions. One read of the books. */
export async function listOwnTransferInbox(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<{
  groups: OwnTransferProposalCard[];
  savingsSuggestions: SavingsSuggestionGroup[];
}> {
  const books = await loadBooks(actorUserId, personFilter);
  const groups = planOwnAccountTransferProposals({
    todayIso: books.today,
    onOrAfter: ownTransferLookbackStart(books.today),
    dismissals: books.dismissals,
    accounts: books.accounts,
    legs: books.legs,
  });
  return {
    groups: groups.map(toOwnTransferProposalCard),
    savingsSuggestions: savingsGroupsFromBooks(books),
  };
}

export async function readOwnAccountTransferProposal(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  pairKey: string,
): Promise<OwnTransferProposalDetail | null> {
  if (!parseOwnTransferPairKey(pairKey)) return null;
  const { groups } = await loadGroups(actorUserId, personFilter);
  const group = groups.find(
    (row) => row.pairKey === pairKey.trim().toLowerCase(),
  );
  if (!group) return null;
  const detail = ownTransferDetailLines(group.lines);
  return {
    ...toOwnTransferProposalCard(group),
    lines: detail.lines,
    remaining: detail.remaining,
  };
}

async function saveDismissals(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  next: OwnTransferDismissal[],
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  await ensureCaptainProfileShell(actorUserId);
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .insert(userSettings)
      .values({
        userId: actorUserId,
        ownTransferDismissals: next,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          ownTransferDismissals: next,
          updatedAt: new Date(),
        },
      });
  });
}

export async function dismissOwnAccountTransferPair(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  pairKey: string,
): Promise<void> {
  if (!parseOwnTransferPairKey(pairKey)) {
    throw new DomainError("VALIDATION_ERROR", {
      httpStatus: 400,
      message: "Invalid pair.",
    });
  }
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const today = await todayIso(actorUserId);
  const current = await withHouseholdLedgerDb(scope, async (db) => {
    const [settings] = await db
      .select({ dismissals: userSettings.ownTransferDismissals })
      .from(userSettings)
      .where(eq(userSettings.userId, actorUserId))
      .limit(1);
    return normalizeOwnTransferDismissals(settings?.dismissals);
  });
  await saveDismissals(
    actorUserId,
    personFilter,
    withOwnTransferDismissal(current, pairKey, today),
  );
}

/**
 * Switch the confirmed pair to Kontotransfer, one booking at a time.
 * A failure — including a frozen split — restores bookings already switched.
 */
async function applyConfirmedTransferChanges(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  planned: readonly OwnTransferApplyChange[],
): Promise<OwnTransferApplyChange[]> {
  const applied: OwnTransferApplyChange[] = [];
  try {
    for (const change of planned) {
      const updated = await updateBudgetTransaction(
        actorUserId,
        change.transactionId,
        { category: change.toCategory, flow: change.toFlow },
        personFilter,
      );
      if (updated) applied.push(change);
    }
  } catch (err) {
    if (applied.length > 0) {
      try {
        await revertOwnTransferChanges(actorUserId, personFilter, applied);
      } catch {
        // The route reports the original failure. The revert is best-effort.
      }
    }
    throw err;
  }
  return applied;
}

/**
 * Switch the confirmed pair to Kontotransfer. One booking at a time so
 * rollups stay ordered. A failure restores the bookings already switched.
 */
export async function acceptOwnAccountTransferPair(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  pairKey: string,
): Promise<{
  applied: number;
  remaining: number;
  changes: OwnTransferApplyChange[];
}> {
  const parsed = parseOwnTransferPairKey(pairKey);
  if (!parsed) {
    throw new DomainError("VALIDATION_ERROR", {
      httpStatus: 400,
      message: "Invalid pair.",
    });
  }
  const { groups } = await loadGroups(actorUserId, personFilter);
  const group = groups.find(
    (row) => row.pairKey === `${parsed.fromAccountId}:${parsed.toAccountId}`,
  );
  if (!group) {
    throw new DomainError("NOT_FOUND", {
      httpStatus: 404,
      message: "Not found.",
    });
  }
  const planned = ownTransferApplyChanges(group.lines);
  const applied = await applyConfirmedTransferChanges(
    actorUserId,
    personFilter,
    planned,
  );
  return {
    applied: applied.length,
    remaining: Math.max(0, planned.length - applied.length),
    changes: applied,
  };
}

/**
 * Confirm one Sparen pair, or every remaining line of that same pair.
 * The 1-day rules-page accept is unchanged. This uses the 3-day matcher.
 */
export async function acceptSavingsTransferSuggestion(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  pairKey: string,
  mode: "one" | "similar",
): Promise<{ applied: number; remaining: number }> {
  const parsed = parseOwnTransferPairKey(pairKey);
  if (!parsed) {
    throw new DomainError("VALIDATION_ERROR", {
      httpStatus: 400,
      message: "Invalid pair.",
    });
  }
  const books = await loadBooks(actorUserId, personFilter);
  const key = `${parsed.fromAccountId}:${parsed.toAccountId}`;
  const group = savingsGroupsFromBooks(books).find(
    (row) => row.pairKey === key,
  );
  if (!group) {
    throw new DomainError("NOT_FOUND", {
      httpStatus: 404,
      message: "Not found.",
    });
  }
  const targets =
    mode === "one"
      ? savingsSuggestionApplyIds(group, "one")
      : [
          ...savingsSuggestionApplyIds(group, "one"),
          ...savingsSuggestionApplyIds(group, "similar"),
        ];
  const byId = new Map(books.legs.map((leg) => [leg.id, leg]));
  const planned: OwnTransferApplyChange[] = [];
  for (const target of targets) {
    for (const id of [target.expenseId, target.incomeId]) {
      const leg = byId.get(id);
      if (!leg || isBudgetAccountTransferCategory(leg.category)) continue;
      planned.push({
        transactionId: id,
        fromCategory: leg.category,
        fromFlow: leg.flow,
        toCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        toFlow: leg.flow,
      });
    }
  }
  const applied = await applyConfirmedTransferChanges(
    actorUserId,
    personFilter,
    planned,
  );
  const similarLeft = mode === "one" ? group.similarExpenseIds.length : 0;
  return {
    applied: applied.length,
    remaining:
      applied.length < planned.length
        ? planned.length - applied.length
        : similarLeft,
  };
}

async function revertOwnTransferChanges(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  changes: readonly OwnTransferApplyChange[],
): Promise<void> {
  for (const change of [...changes].reverse()) {
    await updateBudgetTransaction(
      actorUserId,
      change.transactionId,
      { category: change.fromCategory, flow: change.fromFlow },
      personFilter,
    );
  }
}

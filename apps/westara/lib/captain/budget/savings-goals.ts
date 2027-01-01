import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { getAccountsSettings } from "@/lib/captain/accounts/accounts-settings-query";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { SavingsGoalWriteInput } from "@/lib/captain/budget/savings-goal-api-shared";
import {
  goalMatchesPersonFilter,
  isoDateInTimeZone,
  isSavingsGoalPot,
  type SavingsGoalCard,
  type SavingsGoalPotOption,
  savingsGoalKind,
  savingsGoalLimit,
  savingsGoalLimitReason,
  savingsGoalPaceTick,
  savingsGoalPotLines,
  savingsGoalProgress,
  savingsGoalSharing,
} from "@/lib/captain/budget/savings-goals-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  accounts as ledgerAccounts,
  savingsGoalAccounts,
  savingsGoals,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { getUserEntitlements } from "@/lib/entitlements/access";
import {
  type HouseholdLedgerScope,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { canWriteHouseholdLedgerRow } from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

export type { SavingsGoalCard, SavingsGoalPotOption };

export type SavingsGoalsPageData = {
  goals: SavingsGoalCard[];
  pots: SavingsGoalPotOption[];
  currency: string;
  today: string;
  canWrite: boolean;
  limit: number;
  count: number;
  limitReason: "upgrade" | "cap";
};

type LinkRow = {
  goalId: string;
  accountId: string;
  ownerId: string;
  name: string;
};

function homeCurrency(raw: string | null | undefined): string {
  const code = (raw ?? "EUR").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function goalWhere(scope: HouseholdLedgerScope) {
  if (scope.householdId) return eq(savingsGoals.householdId, scope.householdId);
  return eq(savingsGoals.userId, scope.actorUserId);
}

function requireWriteScope(scope: HouseholdLedgerScope): string {
  if (scope.isReadOnly || !scope.writeUserId) {
    throw new HouseholdWriteAccessError();
  }
  return scope.writeUserId;
}

/** All is not a license to edit another member's goal. */
function assertCanMutateGoal(
  scope: HouseholdLedgerScope,
  rowUserId: string,
): void {
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
}

function potsFrom(rows: readonly AccountSettingsRow[]): AccountSettingsRow[] {
  return rows.filter((row) =>
    isSavingsGoalPot({
      accountType: row.accountType,
      name: row.name,
      savingsAccount: row.savingsAccount,
      isActive: row.isActive,
    }),
  );
}

async function loadScope(actorUserId: string): Promise<HouseholdLedgerScope> {
  return resolveHouseholdLedgerScope(actorUserId, { kind: "all" });
}

export async function getSavingsGoalsPage(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<SavingsGoalsPageData> {
  const [scope, profile, entitlements, accounts] = await Promise.all([
    loadScope(actorUserId),
    getCaptainProfile(actorUserId),
    getUserEntitlements(actorUserId),
    getAccountsSettings(actorUserId, { kind: "all" }),
  ]);
  const currency = homeCurrency(profile.baseCurrency);
  const today = isoDateInTimeZone(new Date(), profile.timezone || "UTC");
  const limit = savingsGoalLimit(entitlements);
  const pots = potsFrom(accounts);
  // An account without a balance is not worth 0: its goal reads incomplete.
  const balanceOf = (row: AccountSettingsRow): number =>
    row.balanceMissing ? Number.NaN : Number(row.totalValue);
  const balanceById = new Map(accounts.map((row) => [row.id, balanceOf(row)]));
  const potSources = new Map(
    accounts.map((row) => [
      row.id,
      {
        id: row.id,
        accountType: row.accountType,
        totalValue: balanceOf(row),
        hasEtoroConnect: row.hasEtoroConnect,
        hasWealthapiConnect: row.hasWealthapiConnect,
        hasIbkrConnect: row.hasIbkrConnect,
      },
    ]),
  );
  const stored = await withHouseholdLedgerDb(scope, async (db) => {
    const goals = await db
      .select({
        id: savingsGoals.id,
        name: savingsGoals.name,
        targetAmount: savingsGoals.targetAmount,
        currency: savingsGoals.currency,
        targetDate: savingsGoals.targetDate,
        kind: savingsGoals.kind,
        createdAt: savingsGoals.createdAt,
      })
      .from(savingsGoals)
      .where(goalWhere(scope))
      .orderBy(asc(savingsGoals.createdAt));
    if (goals.length === 0) return { goals, links: [] as LinkRow[] };
    const links = await db
      .select({
        goalId: savingsGoalAccounts.goalId,
        accountId: savingsGoalAccounts.accountId,
        ownerId: ledgerAccounts.userId,
        name: ledgerAccounts.name,
      })
      .from(savingsGoalAccounts)
      .innerJoin(
        ledgerAccounts,
        eq(savingsGoalAccounts.accountId, ledgerAccounts.id),
      )
      .where(
        inArray(
          savingsGoalAccounts.goalId,
          goals.map((goal) => goal.id),
        ),
      );
    return { goals, links };
  });
  const linksByGoal = new Map<string, LinkRow[]>();
  for (const link of stored.links) {
    const list = linksByGoal.get(link.goalId) ?? [];
    list.push(link);
    linksByGoal.set(link.goalId, list);
  }
  const drafts = stored.goals.map((goal) => {
    const links = linksByGoal.get(goal.id) ?? [];
    return {
      goal,
      links,
      accountIds: links.map((link) => link.accountId),
    };
  });
  const sharingGoals = drafts.map((draft) => ({
    id: draft.goal.id,
    name: draft.goal.name,
    accountIds: draft.accountIds,
  }));
  const requestedUserIds =
    personFilter.kind === "me"
      ? [actorUserId]
      : personFilter.kind === "person"
        ? [personFilter.userId]
        : scope.memberUserIds;
  const cards: SavingsGoalCard[] = [];
  for (const draft of drafts) {
    const owners = draft.links.map((link) => link.ownerId);
    if (
      !goalMatchesPersonFilter({
        accountOwnerIds: owners,
        filterUserIds: requestedUserIds,
        filterKind: personFilter.kind,
      })
    ) {
      continue;
    }
    const sameCurrency = draft.goal.currency.trim().toUpperCase() === currency;
    let current = 0;
    let balanceIncomplete = !sameCurrency;
    if (sameCurrency) {
      for (const id of draft.accountIds) {
        const value = balanceById.get(id);
        if (value == null || !Number.isFinite(value)) {
          balanceIncomplete = true;
          continue;
        }
        current += value;
      }
      current = Math.round(current * 100) / 100;
    }
    const target = Number(draft.goal.targetAmount);
    const progress = savingsGoalProgress({
      current,
      target,
      today,
      targetDate: draft.goal.targetDate,
    });
    const createdAt =
      draft.goal.createdAt instanceof Date
        ? draft.goal.createdAt
        : new Date(draft.goal.createdAt);
    cards.push({
      id: draft.goal.id,
      name: draft.goal.name,
      kind: savingsGoalKind(draft.goal.kind),
      target,
      currency: draft.goal.currency.trim().toUpperCase(),
      targetDate: draft.goal.targetDate,
      pacePercent: Number.isNaN(createdAt.getTime())
        ? null
        : savingsGoalPaceTick({
            today,
            startedOn: isoDateInTimeZone(createdAt, profile.timezone || "UTC"),
            targetDate: draft.goal.targetDate,
            status: progress.status,
          }),
      current,
      percent: progress.percent,
      status: progress.status,
      perMonth: progress.perMonth,
      lump: progress.lump,
      accountIds: draft.accountIds,
      accountLabels: draft.links
        .map((link) => link.name)
        .filter((name) => name.length > 0),
      pots: savingsGoalPotLines({
        links: draft.links,
        accountsById: potSources,
        includeBalance: sameCurrency,
      }),
      sharing: savingsGoalSharing(sharingGoals, {
        id: draft.goal.id,
        accountIds: draft.accountIds,
      }),
      balanceIncomplete,
    });
  }
  return {
    goals: cards,
    pots: pots.map((row) => {
      const balance = balanceOf(row);
      return {
        id: row.id,
        name: row.name,
        balance: Number.isFinite(balance) ? balance : null,
      };
    }),
    currency,
    today,
    canWrite: !scope.isReadOnly && scope.writeUserId != null,
    limit,
    count: stored.goals.length,
    limitReason: savingsGoalLimitReason(limit),
  };
}

function assertAccounts(
  accountIds: readonly string[],
  pots: readonly AccountSettingsRow[],
): AccountSettingsRow[] {
  const unique = [...new Set(accountIds)];
  const byId = new Map(pots.map((row) => [row.id, row]));
  const chosen: AccountSettingsRow[] = [];
  for (const id of unique) {
    const row = byId.get(id);
    if (!row?.userId) {
      throw new DomainError("SAVINGS_GOAL_ACCOUNTS", {
        message: "Choose a savings account.",
        httpStatus: 400,
      });
    }
    chosen.push(row);
  }
  if (chosen.length === 0) {
    throw new DomainError("SAVINGS_GOAL_ACCOUNTS", {
      message: "Choose a savings account.",
      httpStatus: 400,
    });
  }
  return chosen;
}

async function replaceLinks(
  db: CaptainDb,
  goalId: string,
  scope: HouseholdLedgerScope,
  ownerUserId: string,
  chosen: readonly AccountSettingsRow[],
): Promise<void> {
  await db
    .delete(savingsGoalAccounts)
    .where(eq(savingsGoalAccounts.goalId, goalId));
  await db.insert(savingsGoalAccounts).values(
    chosen.map((row) => ({
      goalId,
      accountId: row.id,
      userId: ownerUserId,
      householdId: scope.householdId,
    })),
  );
}

export async function createSavingsGoal(
  actorUserId: string,
  input: SavingsGoalWriteInput,
): Promise<{ id: string }> {
  const scope = await loadScope(actorUserId);
  const userId = requireWriteScope(scope);
  const [entitlements, accounts, profile] = await Promise.all([
    getUserEntitlements(actorUserId),
    getAccountsSettings(actorUserId, { kind: "all" }),
    getCaptainProfile(actorUserId),
  ]);
  const limit = savingsGoalLimit(entitlements);
  const chosen = assertAccounts(input.accountIds, potsFrom(accounts));
  const name = cleanName(input.name);
  const id = crypto.randomUUID();
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`savings-goals:${userId}`}))`,
    );
    const existing = await db
      .select({ id: savingsGoals.id })
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, userId));
    if (existing.length >= limit) {
      throw new DomainError("SAVINGS_GOAL_QUOTA", {
        message: "Savings goal limit reached.",
        httpStatus: 403,
        details: {
          limit: String(limit),
          reason: savingsGoalLimitReason(limit),
        },
      });
    }
    await db.insert(savingsGoals).values({
      id,
      userId,
      householdId: scope.householdId,
      name,
      targetAmount: input.targetAmount.toFixed(2),
      currency: homeCurrency(profile.baseCurrency),
      targetDate: input.targetDate ?? null,
      kind: input.kind ?? null,
    });
    await replaceLinks(db, id, scope, userId, chosen);
  });
  return { id };
}

export async function updateSavingsGoal(
  actorUserId: string,
  goalId: string,
  input: SavingsGoalWriteInput,
): Promise<{ id: string }> {
  const scope = await loadScope(actorUserId);
  requireWriteScope(scope);
  const accounts = await getAccountsSettings(actorUserId, { kind: "all" });
  const chosen = assertAccounts(input.accountIds, potsFrom(accounts));
  const name = cleanName(input.name);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const [row] = await db
      .select({ id: savingsGoals.id, userId: savingsGoals.userId })
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, goalId), goalWhere(scope)))
      .limit(1);
    if (!row) {
      throw new DomainError("SAVINGS_GOAL_NOT_FOUND", {
        message: "Savings goal not found.",
        httpStatus: 404,
      });
    }
    assertCanMutateGoal(scope, row.userId);
    await db
      .update(savingsGoals)
      .set({
        name,
        targetAmount: input.targetAmount.toFixed(2),
        targetDate: input.targetDate ?? null,
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(savingsGoals.id, goalId), eq(savingsGoals.userId, row.userId)),
      );
    await replaceLinks(db, goalId, scope, row.userId, chosen);
  });
  return { id: goalId };
}

export async function deleteSavingsGoal(
  actorUserId: string,
  goalId: string,
): Promise<void> {
  const scope = await loadScope(actorUserId);
  requireWriteScope(scope);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const [row] = await db
      .select({ id: savingsGoals.id, userId: savingsGoals.userId })
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, goalId), goalWhere(scope)))
      .limit(1);
    if (!row) {
      throw new DomainError("SAVINGS_GOAL_NOT_FOUND", {
        message: "Savings goal not found.",
        httpStatus: 404,
      });
    }
    assertCanMutateGoal(scope, row.userId);
    await db
      .delete(savingsGoals)
      .where(
        and(eq(savingsGoals.id, goalId), eq(savingsGoals.userId, row.userId)),
      );
  });
}

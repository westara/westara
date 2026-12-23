import "server-only";

import { asc, eq, inArray } from "drizzle-orm";

import { getAccountsSettings } from "@/lib/captain/accounts/accounts-settings-query";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  isoDateInTimeZone,
  savingsGoalLimit,
} from "@/lib/captain/budget/savings-goals-shared";
import { mcpArt9ResponseNote } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import type { McpHouseholdBookingScope } from "@/lib/captain/mcp/mcp-data-filters";
import {
  type McpSavingsGoalPotSource,
  type McpSavingsGoalPublic,
  type McpSavingsGoalSource,
  projectMcpSavingsGoals,
} from "@/lib/captain/mcp/mcp-savings-goals-shared";
import { MCP_TOOL_ROW_CAP } from "@/lib/captain/mcp/mcp-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  accounts as ledgerAccounts,
  savingsGoalAccounts,
  savingsGoals,
} from "@/lib/db/domain-schema";
import { getUserEntitlements } from "@/lib/entitlements/access";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";

export type McpSavingsGoalsPage = {
  goals: McpSavingsGoalPublic[];
  /** Home currency. A goal in another currency sets `balanceIncomplete`. */
  currency: string;
  /** YYYY-MM-DD in the captain's time zone. The pace uses this day. */
  today: string;
  note: string;
  truncated: boolean;
  total: number;
};

type McpSavingsGoalsCall = {
  userId: string;
  includeArt9: boolean;
  locale?: string | null;
};

type StoredGoal = {
  id: string;
  userId: string;
  name: string;
  targetAmount: string;
  currency: string;
  targetDate: string | null;
};

type StoredLink = {
  goalId: string;
  accountId: string;
  householdId: string | null;
};

function homeCurrency(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() || "EUR";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function art9Note(context: McpSavingsGoalsCall): string {
  return mcpArt9ResponseNote({
    unmaskOwn: context.includeArt9,
    locale: context.locale,
  });
}

function emptyPage(
  note: string,
  currency: string,
  today: string,
): McpSavingsGoalsPage {
  return {
    goals: [],
    currency,
    today,
    note,
    truncated: false,
    total: 0,
  };
}

function potBalance(row: AccountSettingsRow): number | null {
  if (row.balanceMissing) return null;
  const value = Number(row.totalValue);
  return Number.isFinite(value) ? value : null;
}

function potSource(
  row: AccountSettingsRow | undefined,
  householdId: string | null,
): McpSavingsGoalPotSource | null {
  if (!row?.userId) return null;
  return {
    id: row.id,
    userId: row.userId,
    householdId,
    attribution: row.attribution,
    balance: potBalance(row),
  };
}

/**
 * `list_savings_goals` — Sparziele the captain can see.
 *
 * Balances come from the same account list the Sparziele page sums.
 * Household scope is All. The projection then keeps a goal only when every
 * linked pot is own or joint. A private pot belonging to someone else drops
 * the goal. No pot names leave this function.
 */
export async function mcpListSavingsGoals(
  context: McpSavingsGoalsCall,
): Promise<McpSavingsGoalsPage> {
  const note = art9Note(context);
  const [scope, profile, accountRows, entitlements] = await Promise.all([
    resolveHouseholdLedgerScope(context.userId, { kind: "all" }),
    getCaptainProfile(context.userId),
    getAccountsSettings(context.userId, { kind: "all" }),
    getUserEntitlements(context.userId),
  ]);
  const currency = homeCurrency(profile.baseCurrency);
  const today = isoDateInTimeZone(new Date(), profile.timezone || "UTC");
  if (scope.filterUserIds.length === 0) return emptyPage(note, currency, today);

  const bookingScope: McpHouseholdBookingScope = {
    actorUserId: scope.actorUserId,
    householdId: scope.householdId,
    memberUserIds: scope.filterUserIds,
  };
  const accountsById = new Map(accountRows.map((row) => [row.id, row]));

  const stored = await withHouseholdLedgerDb(scope, async (db) => {
    const goals = await db
      .select({
        id: savingsGoals.id,
        userId: savingsGoals.userId,
        name: savingsGoals.name,
        targetAmount: savingsGoals.targetAmount,
        currency: savingsGoals.currency,
        targetDate: savingsGoals.targetDate,
      })
      .from(savingsGoals)
      .where(
        scope.householdId
          ? eq(savingsGoals.householdId, scope.householdId)
          : eq(savingsGoals.userId, scope.actorUserId),
      )
      .orderBy(asc(savingsGoals.createdAt));
    if (goals.length === 0) {
      return { goals: goals as StoredGoal[], links: [] as StoredLink[] };
    }
    const links = await db
      .select({
        goalId: savingsGoalAccounts.goalId,
        accountId: savingsGoalAccounts.accountId,
        householdId: ledgerAccounts.householdId,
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
    return { goals: goals as StoredGoal[], links };
  });

  const linksByGoal = new Map<string, StoredLink[]>();
  for (const link of stored.links) {
    const list = linksByGoal.get(link.goalId) ?? [];
    list.push(link);
    linksByGoal.set(link.goalId, list);
  }

  const sources: McpSavingsGoalSource[] = stored.goals.map((goal) => ({
    id: goal.id,
    userId: goal.userId,
    name: goal.name,
    targetAmount: Number(goal.targetAmount),
    currency: goal.currency,
    targetDate: goal.targetDate,
    pots: (linksByGoal.get(goal.id) ?? []).map((link) =>
      potSource(accountsById.get(link.accountId), link.householdId),
    ),
  }));

  const page = projectMcpSavingsGoals({
    scope: bookingScope,
    goals: sources,
    homeCurrency: currency,
    today,
    unmaskOwn: context.includeArt9,
    limit: Math.min(MCP_TOOL_ROW_CAP, savingsGoalLimit(entitlements)),
  });
  return { ...page, currency, today, note };
}

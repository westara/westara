import "server-only";

import { and, asc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { revealBudgetEntryNotes } from "@/lib/captain/budget/budget-entry-notes-crypto";
import { budgetActualsVisibleClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { isoDateInTimeZone } from "@/lib/captain/budget/savings-goals-shared";
import { evidenceBookingsByContractIds } from "@/lib/captain/contracts/contracts-bookings";
import { mapContractRows } from "@/lib/captain/contracts/contracts-map";
import {
  revealBudgetTransactionRows,
  revealRowsAccountBookFields,
} from "@/lib/captain/crypto/household-envelope";
import {
  mcpArt9ResponseNote,
  mcpRecordHitsArt9,
  mcpUnreadableBookField,
  projectMcpTransactions,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpBlockedSourceClause,
  mcpBookingOwnedByActor,
  mcpVisibleAccountClause,
  mcpVisibleBookingClause,
} from "@/lib/captain/mcp/mcp-data-filters";
import { projectMcpHouseholdMembers } from "@/lib/captain/mcp/mcp-household-members-shared";
import { mcpLatestBookingDate } from "@/lib/captain/mcp/mcp-money-shared";
import type { McpToolContext } from "@/lib/captain/mcp/mcp-read-tools";
import {
  MCP_CONTRACTS_OFF_NOTE,
  MCP_CONTRACTS_OFF_NOTE_DE,
  MCP_FORECAST_NOTE,
  MCP_FORECAST_NOTE_DE,
  MCP_SIMULATOR_NOTE,
  MCP_SIMULATOR_NOTE_DE,
  mcpContractDebitMonths,
  projectMcpCashflowForecast,
  projectMcpSpending,
  projectMcpUpcomingDebits,
  simulateMcpSavingsPace,
} from "@/lib/captain/mcp/mcp-roadmap-shared";
import { mcpListSavingsGoals } from "@/lib/captain/mcp/mcp-savings-goals";
import {
  MCP_TOOL_ROW_CAP,
  mcpSummaryPeriod,
} from "@/lib/captain/mcp/mcp-shared";
import type { McpSpendingParsedInput } from "@/lib/captain/mcp/mcp-spending-period-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  accounts,
  budgetEntries,
  budgetTransactions,
  householdContracts,
} from "@/lib/db/domain-schema";
import { getUserEntitlements } from "@/lib/entitlements/access";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import { listHouseholdMembers } from "@/lib/household/members";

const SPENDING_SCAN_CAP = MCP_TOOL_ROW_CAP * 25;

function de(locale: string | null | undefined): boolean {
  return locale?.toLowerCase().startsWith("de") === true;
}

function art9Note(context: McpToolContext): string {
  return mcpArt9ResponseNote({
    unmaskOwn: context.includeArt9,
    locale: context.locale,
  });
}

/** Months from today, inclusive, as `YYYY-MM`. */
export function mcpForecastMonthKeys(today: string, count: number): string[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const keys: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const date = new Date(Date.UTC(year, month - 1 + index, 1));
    keys.push(
      `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
    );
  }
  return keys;
}

/** `list_household_members`. No email. Share is always null. */
export async function mcpListHouseholdMembers(context: McpToolContext) {
  const household = await getHouseholdForDataScope(context.userId);
  if (!household) {
    const profile = await getCaptainProfile(context.userId);
    return projectMcpHouseholdMembers({
      actorUserId: context.userId,
      locale: context.locale,
      members: [
        {
          userId: context.userId,
          displayName: profile.displayName ?? "",
          email: "",
          role: "owner",
        },
      ],
    });
  }
  const members = await listHouseholdMembers(context.userId, household.id);
  return projectMcpHouseholdMembers({
    actorUserId: context.userId,
    locale: context.locale,
    members,
  });
}

/** `list_upcoming_debits`. Empty when the plan has no contracts. */
export async function mcpListUpcomingDebits(
  context: McpToolContext,
  options?: { todayIso?: string; months?: readonly string[] },
) {
  const note = art9Note(context);
  const entitlements = await getUserEntitlements(context.userId);
  if (!hasFeatureAccess(entitlements, "household_contracts")) {
    return {
      debits: [],
      note,
      preferenceNote: de(context.locale)
        ? MCP_CONTRACTS_OFF_NOTE_DE
        : MCP_CONTRACTS_OFF_NOTE,
      total: 0,
    };
  }
  const scope = await resolveHouseholdLedgerScope(
    context.userId,
    context.personFilter,
  );
  if (scope.filterUserIds.length === 0) {
    return {
      debits: [],
      note,
      preferenceNote: null,
      total: 0,
    };
  }
  const profile = options?.todayIso
    ? null
    : await getCaptainProfile(context.userId);
  const todayIso =
    options?.todayIso ??
    isoDateInTimeZone(new Date(), profile?.timezone || "UTC");
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          sql`${householdContracts.userId} IN ${scope.filterUserIds}`,
          ne(householdContracts.status, "rejected"),
        ),
      )
      .orderBy(asc(householdContracts.id))
      .limit(MCP_TOOL_ROW_CAP);
    const evidence = await evidenceBookingsByContractIds(
      db,
      rows.map((row) => row.id),
    );
    const mapped = await mapContractRows([...rows], evidence);
    const scheduled: { month: string; amount: number }[] = [];
    if (options?.months?.length) {
      for (let index = 0; index < mapped.length; index += 1) {
        const row = mapped[index];
        const raw = rows[index];
        if (!row || row.lastAmount == null) continue;
        if (
          mcpUnreadableBookField(raw?.displayName, row.displayName) ||
          mcpUnreadableBookField(raw?.notes, row.notes) ||
          mcpRecordHitsArt9([
            row.displayName,
            row.category,
            row.notes,
            row.kind,
          ])
        ) {
          continue;
        }
        for (const month of mcpContractDebitMonths({
          status: row.status,
          cadence: row.cadence,
          evidenceBookings: row.evidenceBookings,
          todayIso,
          months: options.months,
        })) {
          scheduled.push({ month, amount: row.lastAmount });
        }
      }
    }
    const debits = projectMcpUpcomingDebits(
      mapped.map((row, index) => {
        const raw = rows[index];
        return {
          id: row.id,
          displayName: row.displayName,
          category: row.category,
          notes: row.notes,
          kind: row.kind,
          forceMask:
            mcpUnreadableBookField(raw?.displayName, row.displayName) ||
            mcpUnreadableBookField(raw?.notes, row.notes),
          cadence: row.cadence,
          lastAmount: row.lastAmount,
          currency: row.currency,
          status: row.status,
          nextRenewal: null,
          noticeBy: row.noticeBy,
          evidenceBookings: row.evidenceBookings.map((booking) => ({
            date: booking.date,
            amount: booking.amount,
          })),
          todayIso,
        };
      }),
      todayIso,
    );
    return {
      debits,
      ...(options?.months ? { scheduled } : {}),
      note,
      preferenceNote: null,
      total: debits.length,
    };
  });
}

/**
 * `spending_by_category`. Masked bookings are already out of the rows.
 * Same listed Actuals as the app; own-account transfers are not spending.
 */
export async function mcpSpendingByCategory(
  context: McpToolContext,
  input: McpSpendingParsedInput,
) {
  const note = art9Note(context);
  const scope = await resolveHouseholdLedgerScope(context.userId, {
    kind: "all",
  });
  const periodBounds =
    input.mode === "range"
      ? { from: input.queryFrom, to: input.queryToExclusive }
      : mcpSummaryPeriod(input.year, input.month ?? null);
  const { from, to } = periodBounds;
  if (scope.filterUserIds.length === 0) {
    return {
      year: input.year,
      month: input.month ?? null,
      group: input.group,
      buckets: [],
      totalAmount: 0,
      truncated: false,
      total: 0,
      note,
      latestBookingDate: null as string | null,
      ...(input.mode === "range" ? { period: input.period } : {}),
    };
  }
  const bookingScope: McpHouseholdBookingScope = {
    actorUserId: scope.actorUserId,
    householdId: scope.householdId,
    memberUserIds: scope.filterUserIds,
  };
  return withHouseholdLedgerDb(scope, async (db) => {
    const accountRows = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        userId: accounts.userId,
        attribution: accounts.attribution,
      })
      .from(accounts)
      .where(mcpVisibleAccountClause(bookingScope));
    const revealedAccounts = await revealRowsAccountBookFields(accountRows);
    const rawAccountName = new Map(
      accountRows.map((row) => [row.id, row.name]),
    );
    const accountById = new Map(
      revealedAccounts.map((row) => [
        row.id,
        { name: row.name, userId: row.userId, attribution: row.attribution },
      ]),
    );
    const shown = [];
    let truncated = false;
    for (
      let offset = 0;
      offset < SPENDING_SCAN_CAP;
      offset += MCP_TOOL_ROW_CAP
    ) {
      const batch = await db
        .select({
          date: budgetTransactions.date,
          payee: budgetTransactions.payee,
          bankPayee: budgetTransactions.bankPayee,
          notes: budgetTransactions.notes,
          importNote: budgetTransactions.importNote,
          amount: budgetTransactions.amount,
          flow: budgetTransactions.flow,
          category: budgetTransactions.category,
          accountId: budgetTransactions.accountId,
          userId: budgetTransactions.userId,
        })
        .from(budgetTransactions)
        .where(
          and(
            mcpVisibleBookingClause(bookingScope),
            budgetActualsVisibleClause(),
            mcpBlockedSourceClause(),
            eq(budgetTransactions.flow, "expense"),
            gte(budgetTransactions.date, from),
            lt(budgetTransactions.date, to),
          ),
        )
        .orderBy(asc(budgetTransactions.date), asc(budgetTransactions.id))
        .limit(MCP_TOOL_ROW_CAP)
        .offset(offset);
      if (batch.length === 0) break;
      // Own-account transfers are not spending (app Istwerte rule).
      const counted = batch.filter((row) => !excludesFromBudgetTotals(row));
      const revealed = await revealBudgetTransactionRows(
        counted.map((row) => ({ ...row, date: String(row.date) })),
      );
      shown.push(
        ...projectMcpTransactions(
          revealed.map((row, index) => {
            const account = row.accountId
              ? accountById.get(row.accountId)
              : undefined;
            const raw = counted[index];
            return {
              date: String(row.date),
              payee: row.payee,
              notes: row.notes,
              bankPayee: row.bankPayee,
              amount: Number(row.amount ?? 0),
              flow: row.flow,
              category: row.category,
              accountName: account?.name ?? null,
              accountLast4: null,
              importNote: row.importNote,
              ownedByActor: mcpBookingOwnedByActor({
                actorUserId: bookingScope.actorUserId,
                bookingUserId: raw?.userId ?? row.userId,
                accountId: row.accountId,
                accountUserId: account?.userId ?? null,
                accountAttribution: account?.attribution ?? null,
              }),
              forceMask:
                mcpUnreadableBookField(raw?.payee, row.payee) ||
                mcpUnreadableBookField(raw?.notes, row.notes) ||
                mcpUnreadableBookField(raw?.bankPayee, row.bankPayee) ||
                mcpUnreadableBookField(
                  row.accountId ? rawAccountName.get(row.accountId) : null,
                  account?.name ?? null,
                ),
            };
          }),
          { unmaskOwn: context.includeArt9, locale: context.locale },
        ).rows,
      );
      if (batch.length < MCP_TOOL_ROW_CAP) break;
      if (offset + MCP_TOOL_ROW_CAP >= SPENDING_SCAN_CAP) truncated = true;
    }
    const page = projectMcpSpending({
      rows: shown,
      group: input.group,
      limit: MCP_TOOL_ROW_CAP,
    });
    return {
      year: input.year,
      month: input.month ?? null,
      group: input.group,
      ...page,
      truncated: truncated || page.truncated,
      note,
      latestBookingDate: mcpLatestBookingDate(shown.map((row) => row.date)),
      ...(input.mode === "range" ? { period: input.period } : {}),
    };
  });
}

/** `forecast_cashflow`. Plan plus typed contract debits. Not advice. */
export async function mcpForecastCashflow(
  context: McpToolContext,
  input: { months: number },
) {
  const profile = await getCaptainProfile(context.userId);
  const today = isoDateInTimeZone(new Date(), profile.timezone || "UTC");
  const months = mcpForecastMonthKeys(today, input.months);
  const scope = await resolveHouseholdLedgerScope(
    context.userId,
    context.personFilter,
  );
  const entitlements = await getUserEntitlements(context.userId);
  const contractsOn = hasFeatureAccess(entitlements, "household_contracts");
  const planned: {
    month: string;
    flow: string;
    amount: number;
    category: string;
    notes: string | null;
  }[] = [];
  const debits: { month: string; amount: number }[] = [];
  if (scope.filterUserIds.length > 0 && months.length > 0) {
    const first = months[0] ?? "1970-01";
    const last = months.at(-1) ?? first;
    const [startYear, startMonth] = first.split("-").map(Number);
    const [endYear, endMonth] = last.split("-").map(Number);
    await withHouseholdLedgerDb(scope, async (db) => {
      const rows = await db
        .select({
          userId: budgetEntries.userId,
          year: budgetEntries.year,
          month: budgetEntries.month,
          flow: budgetEntries.flow,
          planned: budgetEntries.planned,
          category: budgetEntries.category,
          notes: budgetEntries.notes,
        })
        .from(budgetEntries)
        .where(
          and(
            sql`${budgetEntries.userId} IN ${scope.filterUserIds}`,
            sql`(${budgetEntries.year} > ${startYear} OR (${budgetEntries.year} = ${startYear} AND ${budgetEntries.month} >= ${startMonth}))`,
            sql`(${budgetEntries.year} < ${endYear} OR (${budgetEntries.year} = ${endYear} AND ${budgetEntries.month} <= ${endMonth}))`,
          ),
        );
      const revealed = await revealBudgetEntryNotes(rows);
      for (const [index, row] of revealed.entries()) {
        // A sealed plan note that will not decrypt could hide an Art. 9
        // word; leave that line out, as the Art. 9 filter would.
        if (mcpUnreadableBookField(rows[index]?.notes, row.notes)) continue;
        planned.push({
          month: `${row.year}-${String(row.month).padStart(2, "0")}`,
          flow: row.flow,
          amount: Number(row.planned ?? 0),
          category: row.category,
          notes: row.notes,
        });
      }
    });
  }
  if (contractsOn) {
    const upcoming = await mcpListUpcomingDebits(context, {
      todayIso: today,
      months,
    });
    const scheduled = "scheduled" in upcoming ? (upcoming.scheduled ?? []) : [];
    debits.push(...scheduled);
  }
  return {
    currency: profile.baseCurrency?.trim().toUpperCase() || "EUR",
    months: projectMcpCashflowForecast({ months, planned, debits }),
    note: de(context.locale) ? MCP_FORECAST_NOTE_DE : MCP_FORECAST_NOTE,
    art9Note: art9Note(context),
  };
}

/** `simulate_savings_goal`. Flat pace. No interest. */
export async function mcpSimulateSavingsGoal(
  context: McpToolContext,
  input: {
    goalId?: string | null;
    targetAmount?: number | null;
    currentAmount?: number | null;
    monthlyContribution?: number | null;
  },
) {
  const profile = await getCaptainProfile(context.userId);
  const today = isoDateInTimeZone(new Date(), profile.timezone || "UTC");
  const note = de(context.locale) ? MCP_SIMULATOR_NOTE_DE : MCP_SIMULATOR_NOTE;
  let target = input.targetAmount ?? null;
  let current = input.currentAmount ?? null;
  let monthly = input.monthlyContribution ?? null;
  if (input.goalId) {
    const page = await mcpListSavingsGoals(context);
    const goal = page.goals.find((row) => row.id === input.goalId);
    if (!goal) {
      return { found: false, simulation: null, note, art9Note: page.note };
    }
    if (goal.balanceIncomplete && input.currentAmount == null) {
      return {
        found: true,
        simulation: null,
        balanceIncomplete: true,
        note,
        art9Note: page.note,
      };
    }
    target = target ?? goal.targetAmount;
    current = current ?? goal.currentAmount;
    monthly = monthly ?? goal.monthlyContribution;
  }
  if (target == null || current == null) {
    return {
      found: false,
      simulation: null,
      note,
      art9Note: art9Note(context),
    };
  }
  return {
    found: true,
    balanceIncomplete: false,
    simulation: simulateMcpSavingsPace({
      targetAmount: target,
      currentAmount: current,
      monthlyContribution: monthly,
      today,
    }),
    note,
    art9Note: art9Note(context),
  };
}

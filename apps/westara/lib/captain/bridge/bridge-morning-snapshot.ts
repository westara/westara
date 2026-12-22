import "server-only";

import { buildCfoPackFromBudgetSnapshot } from "@/lib/captain/ai/cfo-pack";
import {
  CFO_PACK_LOOKBACK_DAYS,
  type CfoPackOutput,
  cfoPackReferenceAsOf,
} from "@/lib/captain/ai/cfo-pack-shared";
import {
  type OverviewSpendBooking,
  toOverviewSpendBookings,
} from "@/lib/captain/ai/overview-insights-shared";
import { type BridgePageData, getBridgePageData } from "@/lib/captain/bridge";
import { isCalendarMonthClosed } from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import { buildBridgeHouseholdCashSnapshot } from "@/lib/captain/bridge/bridge-household-cash";
import type { BridgeHouseholdCashSnapshot } from "@/lib/captain/bridge/bridge-household-cash-shared";
import { getBridgeMonthlyRecapSnapshot } from "@/lib/captain/bridge/bridge-monthly-recap";
import type { BridgeMonthlyRecapSnapshot } from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import { previousBudgetPeriod } from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import {
  BRIDGE_RECENT_ACTIVITY_SOURCE_LIMIT,
  type BridgeRecentActivityPersonRef,
  type BridgeRecentActivitySnapshot,
  bridgeRecentActivityInitials,
  buildBridgeRecentActivitySnapshot,
} from "@/lib/captain/bridge/bridge-recent-activity-shared";
import { getCashSnapshotMove } from "@/lib/captain/bridge/cash-snapshot-move";
import type { CashSnapshotMove } from "@/lib/captain/bridge/cash-snapshot-move-shared";
import {
  bridgeNetWorthTrendFromTape,
  loadBridgeAumTape,
} from "@/lib/captain/bridge/family-wealth";
import {
  type BridgeNetWorthTrend,
  bridgeLiveAumSplitFromBook,
  bridgeNetWorthScopeForFocus,
} from "@/lib/captain/bridge/family-wealth-shared";
import { getPendingSettlementSnapshot } from "@/lib/captain/bridge/pending-settlement";
import {
  EMPTY_PENDING_SETTLEMENT_SNAPSHOT,
  type PendingSettlementSnapshot,
} from "@/lib/captain/bridge/pending-settlement-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import { buildAccountNameByIdMap } from "@/lib/captain/budget/budget-import-source-display-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { budgetLookbackRange } from "@/lib/captain/budget/budget-transactions-map-shared";
import { listSavingsAccountRefs } from "@/lib/captain/budget/savings-accounts";
import { getContractsCommittedMonthly } from "@/lib/captain/contracts/contracts";
import type { ContractsCommittedSnapshot } from "@/lib/captain/contracts/contracts-committed";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { getFamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { getFleetAccountsForLedger } from "@/lib/captain/fleet";
import { getCaptainProfile } from "@/lib/captain/profile";
import { ensureCaptainProfileForRead } from "@/lib/captain/profile/ensure-captain-profile";
import {
  calendarDayYmdInTimeZone,
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";
import {
  getLogbookAccountCounts,
  getLogbookRowsPaginated,
} from "@/lib/captain/reports/logbook";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import type { HouseholdOverview } from "@/lib/household/household-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { listHouseholdMembers } from "@/lib/household/members";
import { getHouseholdOverview } from "@/lib/household/overview";
import type { CaptainLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";

export type BridgeMorningSnapshot = {
  bridge: BridgePageData;
  onboarding: FamilyWealthOnboardingSnapshot;
  householdCash: BridgeHouseholdCashSnapshot;
  monthlyRecap: BridgeMonthlyRecapSnapshot;
  /** Haushalt only (`include.cfoPack`); null elsewhere. */
  cfoPack: CfoPackOutput | null;
  /** Chart for the saved focus. Household is cash; portfolio is invested. */
  netWorthTrend: BridgeNetWorthTrend | null;
  /** Full book, including illiquid. Snapshot export and recap stay on this. */
  bookNetWorthTrend: BridgeNetWorthTrend | null;
  /** Vermögen hero only (`include.settlement`); empty elsewhere. */
  pendingSettlement: PendingSettlementSnapshot;
  /**
   * eToro Giro snapshot move for today in Europe/Berlin. Not part of Tag.
   * Vermögen hero only (`include.settlement`); null elsewhere.
   */
  cashSnapshotMove: CashSnapshotMove | null;
  householdOverview: HouseholdOverview | null;
  captainFocus: CaptainFocus;
  entitlements: EntitlementSnapshot | null;
  locale: CaptainLocale;
  contractsCommitted: ContractsCommittedSnapshot | null;
  /** Current calendar period in the profile timezone. */
  period: { year: number; month: number; timeZone: string };
  /** Resolved display name for the Übersicht greeting. */
  displayName: string;
  /** Budget rows for the view (already loaded); Übersicht facts read these. */
  budgetRows: Awaited<ReturnType<typeof getBudgetRows>>;
  /**
   * Expense bookings for the two rolling weeks. Stripped of payee and notes.
   * Taken from the lookback already loaded for the morning — not a second query.
   */
  spendBookings: OverviewSpendBooking[];
  recentActivity: BridgeRecentActivitySnapshot;
};

/**
 * Reads only one Übersicht dashboard shows (2026-12-22). Off by default:
 * a dashboard asks for what it renders.
 */
export type BridgeMorningInclude = {
  /** Vermögen hero: trades still settling and today's broker cash move. */
  settlement?: boolean;
  /** Haushalt „Monat im Blick“: runway and savings from the CFO pack. */
  cfoPack?: boolean;
};

/**
 * One `/bridge` load: fleet/treasury once, month-or-lookback actuals once,
 * children receive snapshots. Does not dump unbounded actuals.
 */
export async function loadBridgeMorningSnapshot(
  userId: string,
  personFilter: HouseholdPersonFilter,
  copy: FamilyWealthCopy,
  include: BridgeMorningInclude = {},
): Promise<BridgeMorningSnapshot> {
  await ensureCaptainProfileForRead(userId);
  const [
    bridge,
    budgetRows,
    householdOverview,
    captainFocus,
    locale,
    entitlements,
    pendingSettlement,
    cashSnapshotMove,
    profile,
  ] = await Promise.all([
    getBridgePageData(userId, personFilter),
    getBudgetRows(userId, personFilter),
    getHouseholdOverview(userId),
    getCaptainFocus(userId),
    resolveRequestLocale(),
    getEntitlementsForUser(userId).catch(() => null),
    include.settlement
      ? getPendingSettlementSnapshot(userId, personFilter)
      : EMPTY_PENDING_SETTLEMENT_SNAPSHOT,
    include.settlement ? getCashSnapshotMove(userId, personFilter) : null,
    getCaptainProfile(userId),
  ]);

  const timeZone = profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE;
  const todayIso = calendarDayYmdInTimeZone(timeZone);
  const { year, month } = calendarPeriodInTimeZone(timeZone);
  const now = new Date();
  const cfoAsOf = cfoPackReferenceAsOf(year, month, now, timeZone);
  const lookback = budgetLookbackRange(cfoAsOf, CFO_PACK_LOOKBACK_DAYS);
  const monthClosed = isCalendarMonthClosed(year, month, now, timeZone);
  const previousPeriod = previousBudgetPeriod(year, month);

  const [
    onboarding,
    actuals,
    previousMonthTransactions,
    fleetAccounts,
    accountCounts,
    aumTape,
    contractsCommitted,
    logbookPage,
    savingsAccounts,
  ] = await Promise.all([
    getFamilyWealthOnboardingSnapshot(userId, {
      // Read once above for the page: the family and name steps reuse it.
      householdOverview,
      hasPortfolio: bridge.hasFleetData,
      cashOnHand: bridge.hasFleetData ? bridge.treasury.cashValue : 0,
      // Same rows on the whole household: no second full budget read.
      ...(personFilter.kind === "all" ? { budgetRows } : {}),
    }),
    lookback
      ? getBudgetTransactions(
          userId,
          { from: lookback.from, toExclusive: lookback.toExclusive },
          personFilter,
        )
      : getBudgetTransactions(userId, { year, month }, personFilter),
    monthClosed
      ? Promise.resolve([])
      : getBudgetTransactions(
          userId,
          { year: previousPeriod.year, month: previousPeriod.month },
          personFilter,
        ),
    getFleetAccountsForLedger(userId, personFilter),
    getLogbookAccountCounts(userId, personFilter),
    bridge.hasFleetData
      ? loadBridgeAumTape(
          userId,
          true,
          {
            // Same book as the hero: Bitcoin XBT, statement funds and
            // receivables included, so the line ends on the gold number.
            ...bridgeLiveAumSplitFromBook(bridge),
            positionCount: bridge.positionCount,
            illiquidNet: bridge.illiquidNet,
          },
          personFilter,
        )
      : Promise.resolve(null),
    getContractsCommittedMonthly(
      userId,
      personFilter,
      undefined,
      todayIso,
    ).catch(() => null),
    getLogbookRowsPaginated(
      userId,
      {
        page: 1,
        pageSize: BRIDGE_RECENT_ACTIVITY_SOURCE_LIMIT,
        enrichRealized: false,
        sortBy: "transactionDate",
        sortDir: "desc",
      },
      personFilter,
    ).catch(() => ({ rows: [] })),
    include.cfoPack ? listSavingsAccountRefs(userId, personFilter) : null,
  ]);

  const wealthScope = bridgeNetWorthScopeForFocus(captainFocus);
  const netWorthTrend = aumTape
    ? bridgeNetWorthTrendFromTape(aumTape, wealthScope, bridge.illiquidNet)
    : null;
  const bookNetWorthTrend = aumTape
    ? wealthScope === "unified"
      ? netWorthTrend
      : bridgeNetWorthTrendFromTape(aumTape, "unified", bridge.illiquidNet)
    : null;

  const householdCash = buildBridgeHouseholdCashSnapshot({
    year,
    month,
    bridge,
    budgetRows,
    hasActuals: actuals.length > 0,
    fleetAccounts,
    accountCounts,
  });
  let cfoPack: CfoPackOutput | null = null;
  if (savingsAccounts) {
    try {
      cfoPack = buildCfoPackFromBudgetSnapshot({
        period: { year, month },
        cashOnHand: bridge.hasFleetData
          ? bridge.treasury.cashValue
          : householdCash.cashOnHand,
        budgetRows,
        actuals,
        accounts: savingsAccounts,
      });
    } catch {
      cfoPack = null;
    }
  }

  const householdMembersPromise =
    householdOverview != null
      ? listHouseholdMembers(userId, householdOverview.id).catch(
          (err: unknown) => {
            logger.error("bridge.morning_snapshot.household_members_failed", {
              err,
            });
            return [];
          },
        )
      : Promise.resolve([]);
  const [monthlyRecap, householdMembers] = await Promise.all([
    getBridgeMonthlyRecapSnapshot(userId, copy, personFilter, {
      bridge,
      budgetRows,
      actuals,
      previousMonthTransactions,
      trend: bookNetWorthTrend,
    }),
    householdMembersPromise,
  ]);

  const accountNameById = buildAccountNameByIdMap(fleetAccounts);
  const personByUserId = new Map<string, BridgeRecentActivityPersonRef>();
  for (const member of householdMembers) {
    const initials = bridgeRecentActivityInitials(member.displayName);
    if (!initials) continue;
    personByUserId.set(member.userId, {
      initials,
      label: member.displayName.trim(),
    });
  }
  const recentActivity = buildBridgeRecentActivitySnapshot({
    actuals,
    logbook: logbookPage.rows,
    personFilter,
    accountNameById,
    personByUserId,
    householdMemberCount: householdMembers.length,
  });

  return {
    bridge,
    onboarding,
    householdCash,
    monthlyRecap,
    cfoPack,
    netWorthTrend,
    bookNetWorthTrend,
    pendingSettlement,
    cashSnapshotMove,
    householdOverview,
    captainFocus,
    entitlements,
    locale,
    contractsCommitted,
    recentActivity,
    period: { year, month, timeZone },
    displayName: profile.displayName,
    budgetRows,
    spendBookings: toOverviewSpendBookings(actuals, todayIso),
  };
}

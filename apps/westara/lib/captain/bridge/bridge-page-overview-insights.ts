import "server-only";

import type { OverviewFactAnchor } from "@/lib/captain/ai/overview-insights-shared";
import {
  type BridgeFxMissingAccount,
  countBridgeFxMissingItems,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import { buildBridgeCashflowOverviewPair } from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import type { BridgeMorningSnapshot } from "@/lib/captain/bridge/bridge-morning-snapshot";
import { bridgeNetWorthScopeForFocus } from "@/lib/captain/bridge/family-wealth-shared";
import { loadOverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-loader";
import {
  shouldShowBridgeHouseholdChrome,
  shouldShowBridgeInvestmentChrome,
} from "@/lib/captain/core/captain-focus-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

/**
 * Same gates as the wealth chapter. Empty means the loader returns null
 * before any extra read, so the page does not reserve a card above the hero.
 */
export function bridgePageOverviewInsightAnchors(input: {
  morning: BridgeMorningSnapshot;
  accounts: readonly BridgeFxMissingAccount[];
}): OverviewFactAnchor[] {
  const { morning } = input;
  const bridgeData = morning.bridge;
  const insightFocus = morning.captainFocus;
  const contributingHomeIds = bridgeData.illiquidFootnotes.map(
    (note) => note.accountId,
  );
  const insightFxMissing = countBridgeFxMissingItems({
    holdingFxMissingCount: bridgeData.fxMissingHoldingCount,
    fxExcludedHomeIds: bridgeData.fxExcludedHomeIds,
    contributingHomeIds,
    accounts: input.accounts,
  });
  const insightFxRateMissing = insightFxMissing > 0 || bridgeData.fxRateMissing;
  const insightInvestment = shouldShowBridgeInvestmentChrome(insightFocus);
  const insightFullWealth =
    insightInvestment &&
    (bridgeData.hasFleetData ||
      bridgeData.illiquidNet !== 0 ||
      insightFxRateMissing);
  const insightHousehold = shouldShowBridgeHouseholdChrome(insightFocus);
  const insightCashflow = buildBridgeCashflowOverviewPair({
    hasHousehold: morning.onboarding.hasHousehold,
    timeZone: morning.monthlyRecap.timeZone,
    current: {
      year: morning.monthlyRecap.year,
      month: morning.monthlyRecap.month,
      monthLabel: morning.monthlyRecap.monthLabel,
      incomeActual: morning.monthlyRecap.incomeActual,
      expenseActual: morning.monthlyRecap.expenseActual,
      netActual: morning.monthlyRecap.netActual,
      incomePlanned: morning.monthlyRecap.incomePlanned,
      expensePlanned: morning.monthlyRecap.expensePlanned,
      topExpenseCategory: morning.monthlyRecap.topExpenseCategory,
      topExpenseActual: morning.monthlyRecap.topExpenseActual,
      spendGravity: morning.monthlyRecap.spendGravity,
      priorSameDayNet: morning.monthlyRecap.priorSameDayNet,
    },
    previous: morning.monthlyRecap.previousPeriod,
  });
  const availableAnchors: OverviewFactAnchor[] = [];
  if (insightFullWealth) availableAnchors.push("allocation");
  if (insightHousehold && insightCashflow) {
    availableAnchors.push("cashflow");
    if (morning.contractsCommitted) availableAnchors.push("contracts");
  }
  return availableAnchors;
}

/**
 * Übersicht facts for the page. Same gates as the wealth chapter.
 * The page starts this as soon as morning data and account rows exist.
 */
export function loadBridgePageOverviewInsights(input: {
  userId: string;
  personFilter: HouseholdPersonFilter;
  morning: BridgeMorningSnapshot;
  accounts: readonly BridgeFxMissingAccount[];
  categoryLabel: (slug: string) => string | null;
}) {
  const { morning, userId, personFilter } = input;
  const bridgeData = morning.bridge;
  const insightScope = bridgeNetWorthScopeForFocus(morning.captainFocus);
  const availableAnchors = bridgePageOverviewInsightAnchors({
    morning,
    accounts: input.accounts,
  });
  return loadOverviewInsightsPayload({
    userId,
    personFilter,
    locale: morning.locale,
    formatLocale: formatLocaleForUiLocale(morning.locale),
    currency: bridgeData.baseCurrency,
    entitlements: morning.entitlements,
    period: morning.period,
    availableAnchors,
    budgetRows: morning.budgetRows,
    spendBookings: morning.spendBookings,
    contracts: morning.contractsCommitted?.overviewContracts ?? null,
    // Same rows as the Allokation card. The fact reads the 30-day price
    // column and the position link. Cash is on the card, never the swing.
    holdings:
      insightScope === "portfolio"
        ? bridgeData.allocationHoldingsInvested
        : bridgeData.allocationHoldings,
    activityDates: morning.recentActivity.rows.map((row) => row.date),
    categoryLabel: input.categoryLabel,
  });
}

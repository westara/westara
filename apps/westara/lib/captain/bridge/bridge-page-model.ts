import "server-only";

import { getTranslations } from "next-intl/server";
import { loadSignupTrialReminder } from "@/lib/billing/signup-trial-reminder";
import { getAccountsSettings } from "@/lib/captain/accounts/accounts-settings-query";
import { accountTypeMessageKey } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  countBridgeFxMissingItems,
  illiquidIdsForLoanAbsorption,
  projectBridgeAccountCard,
  standaloneLoanObligations,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  type ActivationFeatureAccess,
  buildActivationChecklist,
  DEFAULT_ACTIVATION_FEATURE_ACCESS,
  OPEN_BANKING_SETUP_LIVE,
  shouldHideEmptyBridgeChrome,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { withoutNonPositiveCashSlice } from "@/lib/captain/bridge/bridge-allocation-class-shared";
import { investedBridgeAllocationSlices } from "@/lib/captain/bridge/bridge-allocation-scope-shared";
import { buildBridgeCashflowOverviewPair } from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import {
  bridgeGreetingShowsHousehold,
  bridgePageGreeting,
} from "@/lib/captain/bridge/bridge-greeting-shared";
import {
  bridgeLoanPrincipalMissing,
  bridgeLoanRepaid,
} from "@/lib/captain/bridge/bridge-loan-repaid-shared";
import {
  bridgeBalancesAsOf,
  bridgeDueBalances,
  bridgeMissingBalances,
} from "@/lib/captain/bridge/bridge-missing-balance-shared";
import {
  type BridgeMorningInclude,
  loadBridgeMorningSnapshot,
} from "@/lib/captain/bridge/bridge-morning-snapshot";
import * as g from "@/lib/captain/bridge/bridge-page-guards";
import {
  bridgeAccountSummaryLabel,
  perMonthUnit,
  preciousMetalFootnoteLabel,
} from "@/lib/captain/bridge/bridge-page-labels-shared";
import {
  bridgePageOverviewInsightAnchors,
  loadBridgePageOverviewInsights,
} from "@/lib/captain/bridge/bridge-page-overview-insights";
import { resolveSnapshotPersonScopeLabel } from "@/lib/captain/bridge/bridge-snapshot-person-scope";
import {
  buildFamilyWealthHouseholdOverviewSnapshot,
  shouldShowFamilyWealthHouseholdOverview,
} from "@/lib/captain/bridge/family-wealth-household-overview-shared";
import {
  bridgeHeroDayChangePct,
  bridgeInvestedAum,
  bridgeNetWorthPlotValues,
  bridgeNetWorthScopeForFocus,
  bridgeNetWorthTodayYmd,
  bridgeScopedWealthTotal,
  offsetBridgeNetWorthTrend,
  sliceBridgeNetWorthTrend,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  bridgeMorningStoryInput,
  realNetWorthIsShown,
} from "@/lib/captain/bridge/first-net-worth-progress-shared";
import { hasHouseholdSnapshotSignal } from "@/lib/captain/bridge/household-snapshot-export";
import {
  loadBridgeIlliquidLoanTips,
  loadBridgeStandaloneLoanTip,
} from "@/lib/captain/bridge/illiquid-loan-links";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { getSavingsGoalsPage } from "@/lib/captain/budget/savings-goals";
import { rankBridgeSavingsGoals } from "@/lib/captain/budget/savings-goals-shared";
import { getHouseholdContractDisplayName } from "@/lib/captain/contracts/contracts";
import { CONTRACT_NAV_HREF } from "@/lib/captain/contracts/contracts-shared";
import {
  shouldShowBridgeHouseholdChrome,
  shouldShowBridgeInvestmentChrome,
} from "@/lib/captain/core/captain-focus-shared";
import { getFamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-server";
import { formatMoney } from "@/lib/captain/core/formatters";
import { shouldAskForName } from "@/lib/captain/profile/name-prompt";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";
import { offersCalmAssistantCard } from "@/lib/onboarding/calm-onboarding-landing";

/**
 * One load for the two Übersicht dashboards (Vermögen, Haushalt); `/bridge`
 * itself only redirects to one of them (2026-12-21). Moved as-is from the
 * old long Übersicht page (2026-12-20): same reads, same gates, same
 * derived figures.
 */
export async function loadBridgePageModel({
  userId,
  person,
  include = {},
}: {
  userId: string;
  person: string | undefined;
  /**
   * Streamed reads only the page that renders them needs: Sparziele on the
   * Haushalt dashboard, the Konten loan sheets on Vermögen. Others resolve
   * empty without touching the database. `contractNext` reveals the name of
   * the contract debited next (Haushalt Verträge tile). `settlement` and
   * `cfoPack` go to the morning read (Vermögen hero, Haushalt runway).
   */
  include?: {
    goals?: boolean;
    loanTips?: boolean;
    contractNext?: boolean;
  } & BridgeMorningInclude;
}) {
  const personFilter = parseHouseholdPersonFilter(person);
  const copyPromise = getFamilyWealthCopy();
  const morningPromise = copyPromise.then((copy) =>
    loadBridgeMorningSnapshot(userId, personFilter, copy, {
      settlement: include.settlement,
      cfoPack: include.cfoPack,
    }),
  );
  const tHouseholdPromise = getTranslations("household");
  const accountsPromise = getAccountsSettings(userId, personFilter);
  const portemonnaieOnPromise = isPortemonnaieEnabledForUser(userId);
  // Flag off: the cash copy exactly as on main (messages.cashLegacy).
  const tCashPromise = portemonnaieOnPromise.then((on) =>
    getTranslations(on ? "cash" : "cashLegacy"),
  );
  const savingsGoalsPromise = morningPromise.then(async (morning) => {
    if (!include.goals) return [];
    if (!shouldShowBridgeHouseholdChrome(morning.captainFocus)) return [];
    // Streamed below the paint: a failed read leaves the goals out instead
    // of replacing the whole Haushalt dashboard with the error page.
    const goals = await getSavingsGoalsPage(userId, personFilter).catch(
      (error: unknown) => {
        logger.warn("bridge.savings_goals_failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        return null;
      },
    );
    return goals ? rankBridgeSavingsGoals(goals.goals) : [];
  });
  const loanDetailPromise = Promise.all([morningPromise, accountsPromise]).then(
    async ([morning, rows]) => {
      if (!include.loanTips) {
        return { loanTips: {}, financingTip: null };
      }
      const scope = bridgeNetWorthScopeForFocus(morning.captainFocus);
      const contributingIlliquidIds = illiquidIdsForLoanAbsorption(
        morning.bridge.illiquidFootnotes.map((note) => note.accountId),
        morning.bridge.fxExcludedHomeIds,
        morning.bridge.hiddenIlliquidIds,
      );
      const [loanTips, financingTip] = await Promise.all([
        loadBridgeIlliquidLoanTips({
          actorUserId: userId,
          personFilter,
          scope,
          baseCurrency: morning.bridge.baseCurrency,
          footnotes: morning.bridge.illiquidFootnotes,
          accounts: rows,
        }),
        loadBridgeStandaloneLoanTip({
          actorUserId: userId,
          personFilter,
          scope,
          baseCurrency: morning.bridge.baseCurrency,
          accounts: rows,
          contributingIlliquidIds,
        }),
      ]);
      return { loanTips, financingTip };
    },
  );
  const personScopeLabelPromise = Promise.all([
    morningPromise,
    tHouseholdPromise,
  ]).then(([morning, tHousehold]) =>
    resolveSnapshotPersonScopeLabel(
      personFilter,
      tHousehold("filter.me"),
      userId,
      morning.householdOverview?.id ?? null,
    ),
  );
  const tBudgetPromise = getTranslations("budget");
  // Starts with morning + accounts. The hero does not await it.
  const overviewInsightsPromise = Promise.all([
    morningPromise,
    accountsPromise,
    tBudgetPromise,
  ]).then(([morning, rows, tBudgetForInsights]) =>
    loadBridgePageOverviewInsights({
      userId,
      personFilter,
      morning,
      accounts: rows,
      categoryLabel: (slug) => {
        const key = `categories.${slug}`;
        return typeof tBudgetForInsights.has === "function" &&
          tBudgetForInsights.has(key)
          ? tBudgetForInsights(key)
          : null;
      },
    }),
  );
  /**
   * Name of the contract debited next. Only the Haushalt dashboard asks, and
   * streams it (2026-12-22): the read runs the contracts gate, the household
   * scope and the row one after another, so the Verträge tile paints with
   * the amount and date first and is not held for the name.
   */
  const contractNextNamePromise: Promise<string | null> = include.contractNext
    ? morningPromise
        .then((morning) => {
          const next = morning.contractsCommitted?.nextDue;
          return next
            ? getHouseholdContractDisplayName(
                userId,
                personFilter,
                next.contractId,
              )
            : null;
        })
        .catch(() => null)
    : Promise.resolve(null);
  g.observe(savingsGoalsPromise)(loanDetailPromise)(overviewInsightsPromise);
  const [
    copy,
    morning,
    tAccounts,
    tBudget,
    tContracts,
    personScopeLabel,
    accountRows,
    tBankAis,
    tBridge,
    tNav,
    tCash,
    portemonnaieOn,
  ] = await Promise.all([
    copyPromise,
    morningPromise,
    getTranslations("accounts"),
    tBudgetPromise,
    getTranslations("pages.budgetContracts"),
    personScopeLabelPromise,
    accountsPromise,
    getTranslations("bankAis"),
    getTranslations("bridge"),
    getTranslations("nav"),
    tCashPromise,
    portemonnaieOnPromise,
  ]).catch(g.redirectOnMissingProfile);
  const {
    bridge: data,
    onboarding: onboardingSnapshot,
    householdCash,
    monthlyRecap: monthlyRecapSnapshot,
    cfoPack,
    netWorthTrend,
    bookNetWorthTrend,
    pendingSettlement,
    cashSnapshotMove,
    householdOverview,
    captainFocus,
    entitlements,
    locale,
    contractsCommitted: contractsCommittedSnap,
    recentActivity,
    displayName,
    period,
  } = morning;
  const greeting = bridgePageGreeting({
    timeZone: period.timeZone,
    displayName,
    householdName: householdOverview?.name ?? "",
    showHousehold: bridgeGreetingShowsHousehold({
      memberCount: householdOverview?.memberCount ?? 1,
      pendingInviteCount: householdOverview?.pendingInviteCount ?? 0,
    }),
    copy,
  });
  const trialReminder = await loadSignupTrialReminder(
    userId,
    entitlements,
  ).catch(() => null);
  // One quiet line at a time: the end of the trial comes first.
  const asksForName =
    !trialReminder &&
    !givenDisplayName(displayName) &&
    (await shouldAskForName(
      userId,
      Boolean(
        onboardingSnapshot.hasAnyAccount || onboardingSnapshot.hasRealBooking,
      ),
    ).catch((error: unknown) => {
      logger.warn("bridge.name_prompt_failed", {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }));
  const offersAssistant = await offersCalmAssistantCard();
  // Fail-closed commercial gates when entitlements cannot be resolved.
  const activationFeatures: ActivationFeatureAccess = entitlements
    ? {
        household_invites: hasFeatureAccess(entitlements, "household_invites"),
        bank_open_banking: hasFeatureAccess(entitlements, "bank_open_banking"),
        openBankingLive: OPEN_BANKING_SETUP_LIVE,
        planId: entitlements.planId,
      }
    : DEFAULT_ACTIVATION_FEATURE_ACCESS;

  const wealthScope = bridgeNetWorthScopeForFocus(captainFocus);
  const investedAum = bridgeInvestedAum(data.treasury);
  const contributingHomeIds = data.illiquidFootnotes.map(
    (note) => note.accountId,
  );
  const loanObligation = standaloneLoanObligations(
    accountRows,
    illiquidIdsForLoanAbsorption(
      contributingHomeIds,
      data.fxExcludedHomeIds,
      data.hiddenIlliquidIds,
    ),
  );
  const fxMissingCount = countBridgeFxMissingItems({
    holdingFxMissingCount: data.fxMissingHoldingCount,
    fxExcludedHomeIds: data.fxExcludedHomeIds,
    contributingHomeIds,
    hiddenIlliquidIds: data.hiddenIlliquidIds,
    accounts: accountRows,
  });
  const fxRateMissing = fxMissingCount > 0 || data.fxRateMissing;
  const accountMarks = { ...data.accountLiveMarks };
  for (const [accountId, mark] of Object.entries(loanObligation.marks)) {
    if (accountMarks[accountId]) continue;
    accountMarks[accountId] = mark;
  }
  const scopedWealthTotal = bridgeScopedWealthTotal({
    scope: wealthScope,
    totalWealth: data.totalWealth,
    cashAum: data.treasury.cashValue,
    investedAum,
    loanObligation: loanObligation.total,
  });
  const fullBookWealth = data.totalWealth + loanObligation.total;
  const bookDayPct = bridgeHeroDayChangePct(data, fullBookWealth);
  const wealthBook =
    data.hasFleetData ||
    data.illiquidNet !== 0 ||
    data.receivableNet !== 0 ||
    loanObligation.total !== 0 ||
    fxRateMissing ||
    Object.keys(accountMarks).length > 0;
  const accountCard = projectBridgeAccountCard(
    accountRows,
    (row) =>
      bridgeAccountSummaryLabel(
        row.id,
        row.count,
        tBankAis,
        tAccounts,
        tBridge,
        tCash,
      ),
    wealthScope,
    accountMarks,
    wealthBook
      ? {
          total: scopedWealthTotal,
          illiquidNet: data.illiquidNet,
          illiquidCount: data.illiquidFootnotes.length,
          illiquidLines: data.illiquidFootnotes.map((note) => ({
            accountType: note.accountType,
            value: note.net,
            itemKind: note.itemKind,
          })),
          receivableNet: wealthScope === "unified" ? data.receivableNet : 0,
          receivableCount: data.receivableCount ?? 0,
          statementSleeveNet: data.statementSleeveNet ?? 0,
          statementSleeveAccountIds: data.statementSleeveAccountIds,
        }
      : undefined,
  );
  const displayedTrend = netWorthTrend
    ? offsetBridgeNetWorthTrend(
        netWorthTrend,
        wealthScope === "portfolio" ? 0 : loanObligation.total,
      )
    : null;
  const unifiedTrend = bookNetWorthTrend ?? netWorthTrend;
  const snapshotBookTrend = unifiedTrend
    ? offsetBridgeNetWorthTrend(unifiedTrend, loanObligation.total)
    : null;
  const snapshotNetWorthTrend = snapshotBookTrend
    ? sliceBridgeNetWorthTrend(
        snapshotBookTrend,
        "30d",
        bridgeNetWorthTodayYmd(),
      )
    : null;
  const showInvestmentChrome = shouldShowBridgeInvestmentChrome(captainFocus);
  const showFullWealth =
    showInvestmentChrome &&
    (data.hasFleetData || data.illiquidNet !== 0 || fxRateMissing);
  const heroTotal =
    wealthScope === "household" && displayedTrend == null && accountCard
      ? accountCard.net
      : scopedWealthTotal;
  const heroDayPct = bridgeHeroDayChangePct(data, heroTotal); // Heute % vs gold
  const wealthEyebrow =
    wealthScope === "household"
      ? tNav("groups.household")
      : wealthScope === "portfolio"
        ? tNav("groups.portfolio")
        : undefined;
  const showBookDay = wealthScope === "unified";
  const showHouseholdWealth =
    wealthScope === "household" &&
    (displayedTrend != null || accountCard != null);
  // Bookings but no balance, and nothing else to value: the total is unknown,
  // so no chapter may draw it as 0.
  const missingBalances = bridgeMissingBalances(accountRows, userId);
  const wealthUnknown =
    missingBalances.length > 0 &&
    !realNetWorthIsShown({
      showWealthChapter: true,
      hasFleetData: data.hasFleetData,
      illiquidNet: data.illiquidNet,
      receivableNet: data.receivableNet,
      loanTotal: loanObligation.total,
      cashValue: data.treasury.cashValue,
    });
  const showWealthChapter =
    !wealthUnknown && (showFullWealth || showHouseholdWealth);
  const morningStoryInput = bridgeMorningStoryInput(
    onboardingSnapshot,
    activationFeatures,
    accountRows,
    data,
    showWealthChapter,
    loanObligation.total,
    heroTotal,
  );
  const { firstNetWorthFacts } = morningStoryInput;
  const showHouseholdChrome = shouldShowBridgeHouseholdChrome(captainFocus);
  const showHouseholdOverview =
    showHouseholdChrome &&
    shouldShowFamilyWealthHouseholdOverview({
      hasHousehold: onboardingSnapshot.hasHousehold,
      hasPortfolio: onboardingSnapshot.hasPortfolio,
    });
  /**
   * Hide investment empty theater while setup still has open product steps.
   * Uses server snapshot + focus (not client dismiss) so first-run never lands
   * on “Add your family's investments” instead of Einrichten.
   */
  const activationOpen = !buildActivationChecklist({
    snapshot: onboardingSnapshot,
    focus: captainFocus,
    features: activationFeatures,
  }).allResolved;
  const hideEmptyChromeCandidate = shouldHideEmptyBridgeChrome({
    activationVisible: activationOpen,
    hasFleetData: data.hasFleetData,
    hasHouseholdOverview: showHouseholdOverview,
  });
  // Leather card only when Konten is absent. With Konten, the Portemonnaie
  // row links to Bargeld and carries Ausgabe.
  const cashInWealthChapter =
    !hideEmptyChromeCandidate && showWealthChapter && accountCard != null;
  // An empty 0 wallet under Set up is a second story. Show it once a booking
  // or a non-zero Portemonnaie stand exists.
  const showCashSection =
    onboardingSnapshot.hasRealBooking ||
    onboardingSnapshot.hasCashLinked ||
    onboardingSnapshot.hasOpenBankingSynced;
  const householdOverviewSnapshot = showHouseholdOverview
    ? buildFamilyWealthHouseholdOverviewSnapshot({
        recap: monthlyRecapSnapshot,
        cashOnHand: householdCash.hasHousehold
          ? householdCash.cashOnHand
          : null,
        envelopeAvailable: householdCash.hasHousehold
          ? householdCash.availableCash
          : null,
        hasCashLinked:
          householdCash.hasHousehold && householdCash.cashOnHand > 0,
        copy,
        focus: captainFocus,
      })
    : null;
  const liveMomentSnapshot = {
    hasPortfolio: onboardingSnapshot.hasPortfolio,
    hasHousehold: onboardingSnapshot.hasHousehold,
    hasCashLinked: onboardingSnapshot.hasCashLinked,
    availableCash: householdCash.hasHousehold
      ? householdCash.availableCash
      : null,
    totalAum:
      fullBookWealth !== 0 || data.hasFleetData || data.illiquidNet !== 0
        ? fullBookWealth
        : null,
  };
  /** Standing household instrument — full-width data-core when household is active. */
  const cashflowOverview = buildBridgeCashflowOverviewPair({
    hasHousehold: onboardingSnapshot.hasHousehold,
    timeZone: monthlyRecapSnapshot.timeZone,
    current: {
      year: monthlyRecapSnapshot.year,
      month: monthlyRecapSnapshot.month,
      monthLabel: monthlyRecapSnapshot.monthLabel,
      incomeActual: monthlyRecapSnapshot.incomeActual,
      expenseActual: monthlyRecapSnapshot.expenseActual,
      netActual: monthlyRecapSnapshot.netActual,
      incomePlanned: monthlyRecapSnapshot.incomePlanned,
      expensePlanned: monthlyRecapSnapshot.expensePlanned,
      topExpenseCategory: monthlyRecapSnapshot.topExpenseCategory,
      topExpenseActual: monthlyRecapSnapshot.topExpenseActual,
      spendGravity: monthlyRecapSnapshot.spendGravity,
      categoryPlan: monthlyRecapSnapshot.categoryPlan,
      priorSameDayNet: monthlyRecapSnapshot.priorSameDayNet,
    },
    previous: monthlyRecapSnapshot.previousPeriod,
  });
  /** Finanzierung card: only loans with a typed Darlehensbetrag count. */
  const loanRepaid = bridgeLoanRepaid(accountRows);
  /** Loans still without a Darlehensbetrag: the card asks for it. */
  const loanPrincipalMissing = bridgeLoanPrincipalMissing(accountRows);
  const cashflowTrend =
    monthlyRecapSnapshot.cashflowTrend.length >= 2
      ? monthlyRecapSnapshot.cashflowTrend
      : null;
  const cashflowYtd = monthlyRecapSnapshot.cashflowYtd;
  const contractNextDue = include.contractNext
    ? (contractsCommittedSnap?.nextDue ?? null)
    : null;
  const contractsCommitted = contractsCommittedSnap?.show
    ? {
        label: tContracts("committed"),
        unit: perMonthUnit(tContracts("committedHint")),
        monthly: contractsCommittedSnap.monthly,
        value: formatMoney(
          contractsCommittedSnap.monthly,
          data.baseCurrency,
          false,
          formatLocaleForUiLocale(locale),
        ),
        href: CONTRACT_NAV_HREF,
        next: contractNextDue
          ? { amount: contractNextDue.amount, dueIso: contractNextDue.dueIso }
          : null,
      }
    : null;

  const localizeBudgetCategory = (category: string): string => {
    const slug = budgetCategoryMessageKey(category);
    if (!slug) return category;
    const key = `categories.${slug}`;
    return typeof tBudget.has === "function" && tBudget.has(key)
      ? tBudget(key)
      : category;
  };
  const householdSnapshotExport = {
    householdName: householdOverview?.name?.trim() || "",
    locale,
    baseCurrency: data.baseCurrency,
    focus: captainFocus,
    hasPortfolio: onboardingSnapshot.hasPortfolio || data.hasFleetData,
    hasHousehold: onboardingSnapshot.hasHousehold,
    year: monthlyRecapSnapshot.year,
    month: monthlyRecapSnapshot.month,
    monthLabel: monthlyRecapSnapshot.monthLabel,
    totalAum:
      fullBookWealth !== 0 || data.hasFleetData || data.illiquidNet !== 0
        ? fullBookWealth
        : null,
    dayChange: data.hasFleetData ? data.dayChange : null,
    dayChangePct: data.hasFleetData ? bookDayPct : null,
    cashOnHand: householdCash.hasHousehold ? householdCash.cashOnHand : null,
    cashCurrencies: data.hasFleetData ? data.treasury.cashCurrencies : [],
    cashAsOfDate: data.hasFleetData ? data.treasury.cashAsOfDate : null,
    envelopeAvailable: householdCash.hasHousehold
      ? householdCash.availableCash
      : null,
    incomeActual: monthlyRecapSnapshot.incomeActual,
    incomePlanned: monthlyRecapSnapshot.incomePlanned,
    expenseActual: monthlyRecapSnapshot.expenseActual,
    expensePlanned: monthlyRecapSnapshot.expensePlanned,
    netActual: monthlyRecapSnapshot.netActual,
    topExpenseCategory: monthlyRecapSnapshot.topExpenseCategory
      ? localizeBudgetCategory(monthlyRecapSnapshot.topExpenseCategory)
      : null,
    topExpenseActual: monthlyRecapSnapshot.topExpenseActual,
    monthOverMonthChip: monthlyRecapSnapshot.monthOverMonthChip,
    monthOverMonthAmount: monthlyRecapSnapshot.monthOverMonthAmount,
    highlights: monthlyRecapSnapshot.highlights.map((h) => ({
      id: h.id,
      label: h.label,
      value: h.value,
    })),
    encouragementLine: monthlyRecapSnapshot.encouragementLine,
    treasury: data.hasFleetData
      ? {
          cashValue: data.treasury.cashValue,
          btcValue: data.treasury.btcValue,
          equitiesValue: data.treasury.equitiesValue,
          cashPct: data.treasury.cashPct,
          btcPct: data.treasury.btcPct,
          equitiesPct: data.treasury.equitiesPct,
          xbtValue: data.treasury.xbtValue,
          xbtPct: data.treasury.xbtPct,
        }
      : null,
    trend: snapshotNetWorthTrend
      ? {
          values: bridgeNetWorthPlotValues(snapshotNetWorthTrend),
          trendPct: snapshotNetWorthTrend.trendPct,
          trendDirection: snapshotNetWorthTrend.trendDirection,
        }
      : null,
    illiquidFootnotes: data.illiquidFootnotes.map((note) => {
      const typeKey = accountTypeMessageKey(note.accountType);
      const typeLabel = typeKey ? tAccounts(typeKey) : note.accountType;
      const metalLabel = preciousMetalFootnoteLabel(tAccounts, note.metal);
      const metalPart = metalLabel ? ` · ${metalLabel}` : "";
      const asOf = note.valueAsOf ? ` · ${note.valueAsOf}` : "";
      const netPart = note.linkedLoan
        ? ` · ${formatMoney(note.net, data.baseCurrency, true, formatLocaleForUiLocale(locale))}`
        : "";
      return `${typeLabel} · ${note.name}${metalPart}${asOf}${netPart}`;
    }),
    personScopeLabel,
    positionCount: data.hasFleetData ? data.positionCount : null,
    openPnl: data.hasFleetData ? data.openPnl : null,
    openPnlPct: data.hasFleetData ? data.openPnlPct : null,
    realizedYtdPnl: data.hasFleetData ? data.realizedYtdPnl : null,
    realizedYtdPct: data.hasFleetData ? data.realizedYtdPct : null,
    allocationHoldings: data.hasFleetData
      ? data.allocationHoldings.map((row) => ({
          symbol: row.symbol,
          name: row.name,
          value: row.value,
          pct: row.pct,
          kind: row.kind,
        }))
      : [],
    topSpendCategories: monthlyRecapSnapshot.topSpendCategories.map((row) => ({
      category: localizeBudgetCategory(row.category),
      actual: row.actual,
    })),
    cashflowYtd: monthlyRecapSnapshot.cashflowYtd
      ? {
          incomeActual: monthlyRecapSnapshot.cashflowYtd.incomeActual,
          expenseActual: monthlyRecapSnapshot.cashflowYtd.expenseActual,
          netActual: monthlyRecapSnapshot.cashflowYtd.netActual,
          expensePlanned: monthlyRecapSnapshot.cashflowYtd.expensePlanned,
          expenseSpentPct: monthlyRecapSnapshot.cashflowYtd.expenseSpentPct,
        }
      : null,
    contractsCommittedMonthly: contractsCommittedSnap?.show
      ? contractsCommittedSnap.monthly
      : null,
    recentActivity: recentActivity.rows.map((row) => ({
      title: row.title,
      date: row.date,
      amount: row.amount,
      kind: row.kind,
    })),
    dayDriverSymbols: data.hasFleetData
      ? (data.dayDrivers?.symbols ?? monthlyRecapSnapshot.dayDriverSymbols)
      : null,
    marketAsOf: data.hasFleetData
      ? (data.fxAsOf ?? data.treasury.cashAsOfDate)
      : null,
    cashflowTrend: monthlyRecapSnapshot.cashflowTrend.map((point) => ({
      label: point.label,
      netActual: point.netActual,
    })),
  };

  const snapshotAction = hasHouseholdSnapshotSignal(householdSnapshotExport)
    ? householdSnapshotExport
    : null;

  // S4 done-when 8 (flag on): a negative wallet never draws a negative slice,
  // and Allokation names it in one hint line.
  const cashComingOn = portemonnaieOn;
  const allocationBookRaw =
    wealthScope === "portfolio"
      ? {
          allocation: investedBridgeAllocationSlices(
            data.allocation,
            investedAum,
          ),
          holdings: data.allocationHoldingsInvested,
        }
      : {
          allocation: data.allocation,
          holdings: data.allocationHoldings,
        };
  const allocationBook = cashComingOn
    ? {
        ...allocationBookRaw,
        allocation: withoutNonPositiveCashSlice(allocationBookRaw.allocation),
      }
    : allocationBookRaw;
  const insightAnchors = bridgePageOverviewInsightAnchors({
    morning,
    accounts: accountRows,
  });
  const insightLineAnchors = insightAnchors.filter(
    (anchor) => anchor === "cashflow" || anchor === "contracts",
  );

  return {
    userId,
    person,
    personFilter,
    copy,
    tNav,
    cashNegativeHintLabel: tCash("allocation.negativeHint"),
    portemonnaieOn,
    accountRows,
    data,
    onboardingSnapshot,
    monthlyRecapSnapshot,
    cfoPack,
    recentActivity,
    pendingSettlement,
    cashSnapshotMove,
    householdOverview,
    captainFocus,
    greeting,
    activationFeatures,
    trialReminder,
    asksForName,
    offersAssistant,
    wealthScope,
    investedAum,
    fxRateMissing,
    fxMissingCount,
    accountCard,
    displayedTrend,
    showInvestmentChrome,
    showFullWealth,
    heroTotal,
    heroDayPct,
    wealthEyebrow,
    showBookDay,
    showWealthChapter,
    morningStoryInput,
    firstNetWorthFacts,
    missingBalances,
    wealthUnknown,
    balancesAsOf: bridgeBalancesAsOf(accountRows),
    // One question at a time: a balance that is missing comes first.
    dueBalances:
      wealthScope === "portfolio" || missingBalances.length > 0
        ? []
        : bridgeDueBalances(accountRows, userId, bridgeNetWorthTodayYmd()),
    showHouseholdChrome,
    showHouseholdOverview,
    hideEmptyChromeCandidate,
    cashInWealthChapter,
    showCashSection,
    householdOverviewSnapshot,
    liveMomentSnapshot,
    cashflowOverview,
    loanRepaid,
    loanPrincipalMissing,
    cashflowTrend,
    cashflowYtd,
    contractsCommitted,
    snapshotAction,
    cashComingOn,
    allocationBook,
    insightAnchors,
    insightLineAnchors,
    overviewInsightsPromise,
    loanDetailPromise,
    savingsGoalsPromise,
    contractNextNamePromise,
  };
}

export type BridgePageModel = Awaited<ReturnType<typeof loadBridgePageModel>>;

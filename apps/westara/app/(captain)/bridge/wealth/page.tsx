/**
 * Vermögen dashboard (2026-12-20). Everything the Übersicht wealth
 * chapter carried, moved as-is: the hero with its range chart, Konten,
 * Allokation and the latest trades, plus Finanzierung (repaid share).
 * Same model and gates as the Haushalt dashboard.
 *
 * Since 2026-12-21 one of the two Übersicht views: `/bridge` may open it,
 * so it carries the setup, notices and first steps too (see
 * bridge-home-sections), the greeting above the title and, on the phone,
 * the Vermögen | Haushalt switch.
 */

import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BridgeBalanceCheck } from "@/components/captain/bridge/bridge-balance-check";
import { BridgeCashCard } from "@/components/captain/bridge/bridge-cash-card";
import { BridgeCharts } from "@/components/captain/bridge/bridge-charts";
import { BridgeDashboardSwitch } from "@/components/captain/bridge/bridge-dashboard-switch";
import { BridgeDisplayedWealthProvider } from "@/components/captain/bridge/bridge-displayed-wealth";
import { BridgeHeroLiveGold } from "@/components/captain/bridge/bridge-hero-live-gold";
import { BridgeHomeMemory } from "@/components/captain/bridge/bridge-home-memory";
import {
  BridgeHomeFirstSteps,
  BridgeHomeOnboarding,
} from "@/components/captain/bridge/bridge-home-sections";
import {
  BridgeLoanPrincipalPrompt,
  BridgeLoanRepaidCard,
} from "@/components/captain/bridge/bridge-loan-repaid-card";
import { BridgeBalanceNote } from "@/components/captain/bridge/bridge-missing-balance";
import { BridgeMonthWealthCard } from "@/components/captain/bridge/bridge-month-wealth-card";
import { BridgeNamePrompt } from "@/components/captain/bridge/bridge-name-prompt";
import { BridgeNetWorthRangeDelta } from "@/components/captain/bridge/bridge-net-worth-range-delta";
import { BridgeNetWorthTrendStrip } from "@/components/captain/bridge/bridge-net-worth-trend";
import { BridgeOverviewPulse } from "@/components/captain/bridge/bridge-overview-pulse";
import {
  BridgeAccountCardSlot,
  BridgeStreamAccountCard,
  BridgeStreamCashNegativeHint,
  BridgeStreamInsightLines,
  BridgeStreamInsightsFooter,
  BridgeStreamInsightsSeed,
  bridgeAccountCardSlotRows,
  OverviewInsightLinesSlot,
} from "@/components/captain/bridge/bridge-page-stream";
import { BridgeRecentActivity } from "@/components/captain/bridge/bridge-recent-activity";
import { BridgeNotesSlot } from "@/components/captain/bridge/bridge-signals-panel";
import { BridgeTrialReminder } from "@/components/captain/bridge/bridge-trial-reminder";
import { FirstNetWorthMoment } from "@/components/captain/bridge/first-net-worth-moment";
import { BridgePageActions } from "@/components/captain/bridge-page-actions";
import { CalmAssistantCard } from "@/components/captain/calm/calm-assistant-card";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { RegisterPhoneOverflowBookActions } from "@/components/captain/captain-phone-overflow-book";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { MarketFreshnessMeta } from "@/components/captain/market-freshness-meta";
import { SplashDataMilestone } from "@/components/captain/splash-b";
import { getSession } from "@/lib/auth/session";
import {
  bridgeDashboardsForFocus,
  bridgeHomeHref,
  hasBothBridgeDashboards,
} from "@/lib/captain/bridge/bridge-home-shared";
import { bridgeLoanPrincipalHref } from "@/lib/captain/bridge/bridge-loan-repaid-shared";
import {
  BRIDGE_MONTH_WEALTH_CARD_ON_OVERVIEW,
  shouldShowMonthWealthCard,
} from "@/lib/captain/bridge/bridge-month-wealth-shared";
import { loadBridgePageModel } from "@/lib/captain/bridge/bridge-page-model";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";
import {
  firstPersonSearchParam,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";
import { BridgeMorningStoryProvider } from "@/providers/bridge-morning-story-provider";

export { generateMetadata } from "./metadata";

export default async function BridgeWealthPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string | string[] }>;
}) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const person = firstPersonSearchParam((await searchParams).person);
  // Household focus has no Vermögen dashboard: leave before loading the page.
  const focus = await getCaptainFocus(userId);
  if (!bridgeDashboardsForFocus(focus).includes("wealth")) {
    redirect(bridgeHomeHref("household", person ? { person } : {}));
  }
  const showSwitch = hasBothBridgeDashboards(focus);
  const m = await loadBridgePageModel({
    userId,
    person,
    include: { loanTips: true, settlement: true },
  });
  // Anlagen focus leaves Finanzierung out, so it does not ask for a loan.
  const loanPrincipalHref =
    m.loanPrincipalMissing && m.captainFocus !== "portfolio"
      ? withHouseholdPersonQuery(
          bridgeLoanPrincipalHref(m.loanPrincipalMissing.accountId),
          person ?? null,
        )
      : null;
  const {
    data,
    personFilter,
    heroTotal,
    heroDayPct,
    fxRateMissing,
    fxMissingCount,
    showBookDay,
    pendingSettlement,
    cashSnapshotMove,
    displayedTrend,
    wealthEyebrow,
    wealthScope,
    accountCard,
    loanDetailPromise,
    showHouseholdChrome,
    portemonnaieOn,
    showFullWealth,
    showWealthChapter,
    showInvestmentChrome,
    recentActivity,
    allocationBook,
    cashComingOn,
    cashNegativeHintLabel,
    insightAnchors,
    overviewInsightsPromise,
  } = m;
  const freshness =
    showInvestmentChrome &&
    data.hasFleetData &&
    (data.marketFreshness.needsFeedCount > 0 ||
      data.marketFreshness.fxStale) ? (
      <MarketFreshnessMeta summary={data.marketFreshness} density="chrome" />
    ) : null;
  const allocationInstruments = (
    <div className="bridge-wealth-instruments">
      {BRIDGE_MONTH_WEALTH_CARD_ON_OVERVIEW &&
      data.hasFleetData &&
      (shouldShowMonthWealthCard(data.monthChange) ||
        shouldShowMonthWealthCard(data.previousMonthChange)) ? (
        <BridgeMonthWealthCard
          change={data.monthChange}
          previous={data.previousMonthChange}
        />
      ) : null}
      <div className="bridge-allocation-block">
        <BridgeCharts
          allocation={allocationBook.allocation}
          allocationHoldings={allocationBook.holdings}
          allocationFact={data.hasFleetData ? data.allocationFact : null}
          allocationGlance={
            data.hasFleetData
              ? wealthScope === "portfolio"
                ? data.allocationGlanceInvested
                : data.allocationGlance
              : null
          }
          heatmap={data.heatmap}
          totalAum={heroTotal}
          cashCurrencies={data.treasury.cashCurrencies}
          besideTrades
        />
        {cashComingOn ? (
          <Suspense fallback={null}>
            <BridgeStreamCashNegativeHint
              userId={userId}
              personFilter={personFilter}
              label={cashNegativeHintLabel}
            />
          </Suspense>
        ) : null}
        {insightAnchors.includes("allocation") ? (
          <Suspense fallback={<OverviewInsightLinesSlot lines={1} />}>
            <BridgeStreamInsightLines
              promise={overviewInsightsPromise}
              anchors={["allocation"]}
            />
          </Suspense>
        ) : null}
      </div>
    </div>
  );

  return (
    <CaptainPageShell
      rhythm="bridge"
      className="bridge-page-shell--wealth bridge-dashboard-shell"
      /**
       * The greeting is the big line (2026-12-21: the personal touch);
       * the dashboard's name is the small label above it. On the phone the
       * Vermögen | Haushalt switch names the view, so the label steps back.
       */
      eyebrow={m.tNav("items.wealthDashboard")}
      title={m.greeting.title}
      titleClassName={cn(
        "bridge-dashboard-greeting",
        showSwitch && "bridge-dashboard-title--switch",
      )}
      titleBadge={
        <Suspense fallback={null}>
          <HouseholdPersonFilterChip />
        </Suspense>
      }
      wide
      /** Dashboards: the tight header, title on the same line on both. */
      compact
      actions={
        showWealthChapter ? (
          <div className="max-md:hidden md:contents">
            <BridgePageActions
              snapshot={m.snapshotAction}
              showTransactionsImport={showInvestmentChrome}
            />
          </div>
        ) : (
          <BridgePageActions
            snapshot={m.snapshotAction}
            showTransactionsImport={showInvestmentChrome}
          />
        )
      }
      meta={freshness}
    >
      <BridgeHomeMemory dashboard="wealth" />
      {showWealthChapter ? (
        <RegisterPhoneOverflowBookActions
          snapshot={m.snapshotAction}
          showTransactionsImport={showInvestmentChrome}
          showBookingsImport={false}
        />
      ) : null}
      <SplashDataMilestone />
      <BridgeMorningStoryProvider input={m.morningStoryInput}>
        <CaptainMotionStagger className="bridge-page-calm" staggerKpis>
          {showSwitch ? (
            <BridgeDashboardSwitch
              current="wealth"
              labels={{
                wealth: m.tNav("items.wealthDashboard"),
                household: m.tNav("items.householdDashboard"),
              }}
              ariaLabel={m.tNav("items.bridge")}
              person={person ?? null}
            />
          ) : null}
          {m.trialReminder ? (
            <BridgeTrialReminder endsOn={m.trialReminder.endsOn} />
          ) : null}
          {m.asksForName ? <BridgeNamePrompt /> : null}
          {m.offersAssistant ? <CalmAssistantCard userId={m.userId} /> : null}
          <BridgeHomeOnboarding m={m} />
          {insightAnchors.length > 0 ? (
            <Suspense fallback={null}>
              <BridgeStreamInsightsSeed promise={overviewInsightsPromise} />
            </Suspense>
          ) : null}

          {/* Nothing to value yet: the first steps Übersicht showed. */}
          <BridgeHomeFirstSteps m={m} investmentSteps />

          {showWealthChapter ? (
            <div className="bridge-chapter bridge-chapter--wealth">
              <BridgeDisplayedWealthProvider total={heroTotal}>
                <BridgeOverviewPulse>
                  <BridgeHeroLiveGold
                    data={{
                      baseCurrency: data.baseCurrency,
                      totalAum: heroTotal,
                      fxRateMissing,
                      fxMissingCount,
                      marketAum: data.marketAum,
                      dayChange: showBookDay ? data.dayChange : null,
                      dayChangePct: showBookDay ? heroDayPct : null,
                      btcWeightPct: data.btcWeightPct,
                      positionCount: data.positionCount,
                      illiquidNet: showBookDay ? data.illiquidNet : 0,
                      treasury: data.treasury,
                      dayDrivers: showBookDay ? data.dayDrivers : null,
                      openPnl: data.openPnl,
                      openPnlPct: data.openPnlPct,
                      realizedYtdPnl: data.realizedYtdPnl,
                      realizedYtdPct: data.realizedYtdPct,
                      realizedYtdYear: data.realizedYtdYear,
                      realizedAllTimePnl: data.realizedAllTimePnl,
                      realizedAllTimePct: data.realizedAllTimePct,
                      realizedSellCount: data.realizedSellCount,
                    }}
                    enabled={personFilter.kind === "all" && showBookDay}
                    pendingSettlement={showBookDay ? pendingSettlement : null}
                    cashSnapshotMove={showBookDay ? cashSnapshotMove : null}
                    showTreasury={false}
                    valueAside={
                      data.hasFleetData ? (
                        <BridgeNetWorthRangeDelta trend={displayedTrend} />
                      ) : null
                    }
                    underTotal={
                      <>
                        <BridgeBalanceNote
                          missing={m.missingBalances}
                          asOf={m.balancesAsOf}
                        />
                        <FirstNetWorthMoment facts={m.firstNetWorthFacts} />
                      </>
                    }
                    footer={
                      <BridgeBalanceCheck
                        due={m.dueBalances}
                        facts={m.firstNetWorthFacts}
                      />
                    }
                    showAmountToggle
                    eyebrow={wealthEyebrow}
                    showPnl={wealthScope !== "household"}
                    afterHero={
                      data.hasFleetData ? (
                        <BridgeNetWorthTrendStrip
                          trend={displayedTrend}
                          hideTitle
                          showEmptyBaseline
                        />
                      ) : null
                    }
                  />
                </BridgeOverviewPulse>

                {accountCard ? (
                  <Suspense
                    fallback={
                      <BridgeAccountCardSlot
                        rows={bridgeAccountCardSlotRows(accountCard)}
                      />
                    }
                  >
                    <BridgeStreamAccountCard
                      promise={loanDetailPromise}
                      model={accountCard}
                      person={person ?? null}
                      cashRow={{
                        actorUserId: userId,
                        walletsOnly: !showHouseholdChrome,
                        comingEnabled: portemonnaieOn,
                      }}
                      bitcoinWatchOnly={m.accountRows.some(
                        (row) => row.hasWatchOnly,
                      )}
                    />
                  </Suspense>
                ) : null}

                {showFullWealth ? (
                  <div className="bridge-overview-lower">
                    {allocationInstruments}
                    <BridgeRecentActivity
                      snapshot={recentActivity}
                      variant="trades"
                      leanTrades
                    />
                  </div>
                ) : null}
              </BridgeDisplayedWealthProvider>
            </div>
          ) : null}

          {/* Trades without the full wealth chapter (household focus). */}
          {!showFullWealth && recentActivity.trades.length > 0 ? (
            <div className="bridge-dashboard-card">
              <BridgeRecentActivity
                snapshot={recentActivity}
                variant="trades"
                leanTrades
              />
            </div>
          ) : null}

          {/* Finanzierung: the card, or a prompt for the Darlehensbetrag. */}
          {m.loanRepaid ? (
            <BridgeLoanRepaidCard
              loan={m.loanRepaid}
              moreHref={loanPrincipalHref}
            />
          ) : loanPrincipalHref ? (
            <BridgeLoanPrincipalPrompt href={loanPrincipalHref} />
          ) : null}

          {/* Portfolio focus has no Haushalt dashboard: wallets stay here. */}
          {!showHouseholdChrome &&
          !m.cashInWealthChapter &&
          m.showCashSection ? (
            <div className="bridge-dashboard-card">
              <BridgeCashCard
                person={person ?? null}
                actorUserId={userId}
                walletsOnly={!showHouseholdChrome}
                comingEnabled={portemonnaieOn}
              />
            </div>
          ) : null}

          <BridgeNotesSlot />
        </CaptainMotionStagger>
        {insightAnchors.length > 0 ? (
          <Suspense fallback={null}>
            <BridgeStreamInsightsFooter promise={overviewInsightsPromise} />
          </Suspense>
        ) : null}
      </BridgeMorningStoryProvider>
    </CaptainPageShell>
  );
}

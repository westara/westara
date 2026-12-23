/**
 * Haushalt dashboard (2026-12-20). Everything the Übersicht
 * household chapter carried, moved as-is: the month's cashflow (Einnahmen,
 * Ausgaben, Saldo, Vom Plan ring, Sparquote, Verträge, the saldo chart, top
 * spending, recent bookings and their fact lines), then Sparziele and the
 * Portemonnaie. Hidden in portfolio focus, as the chapter was.
 *
 * Since 2026-12-21 one of the two Übersicht views: `/bridge` may open it,
 * so it carries the setup, notices and first steps too (see
 * bridge-home-sections), the greeting above the title and, on the phone,
 * the Vermögen | Haushalt switch.
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BridgeActivationChromeGate } from "@/components/captain/bridge/bridge-activation-chrome-gate";
import { BridgeCashCard } from "@/components/captain/bridge/bridge-cash-card";
import { BridgeCashflowOverview } from "@/components/captain/bridge/bridge-cashflow-overview";
import { BridgeContractsFoundCard } from "@/components/captain/bridge/bridge-contracts-found-card";
import { BridgeDashboardSwitch } from "@/components/captain/bridge/bridge-dashboard-switch";
import { BridgeHomeMemory } from "@/components/captain/bridge/bridge-home-memory";
import {
  BridgeHomeFirstSteps,
  BridgeHomeNotices,
  BridgeHomeOnboarding,
  BridgeHomeSetup,
} from "@/components/captain/bridge/bridge-home-sections";
import { BridgeHouseholdDashboardEmpty } from "@/components/captain/bridge/bridge-household-dashboard-empty";
import {
  BridgeGoalMonitorSlot,
  BridgeStreamGoals,
  BridgeStreamInsightLines,
  BridgeStreamInsightsFooter,
  BridgeStreamInsightsSeed,
  OverviewInsightLinesSlot,
} from "@/components/captain/bridge/bridge-page-stream";
import { BridgeRecentActivity } from "@/components/captain/bridge/bridge-recent-activity";
import { BridgePageActions } from "@/components/captain/bridge-page-actions";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { getSession } from "@/lib/auth/session";
import {
  finishBridgeContractsFound,
  startBridgeContractsFound,
} from "@/lib/captain/bridge/bridge-contracts-found";
import {
  CONTRACTS_LATER_COOKIE,
  contractsPutOff,
} from "@/lib/captain/bridge/bridge-contracts-found-shared";
import { bridgeHomeHref } from "@/lib/captain/bridge/bridge-home-shared";
import { loadBridgePageModel } from "@/lib/captain/bridge/bridge-page-model";
import { shouldShowBridgeHouseholdChrome } from "@/lib/captain/core/captain-focus-shared";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";
import {
  firstPersonSearchParam,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { BridgeMorningStoryProvider } from "@/providers/bridge-morning-story-provider";

export { generateMetadata } from "./metadata";

export default async function BridgeHouseholdPage({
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
  // Portfolio focus has no Haushalt: leave before loading the whole page
  // (2026-12-22). The focus read is cached for the model below.
  if (!shouldShowBridgeHouseholdChrome(await getCaptainFocus(userId))) {
    redirect(bridgeHomeHref("wealth", person ? { person } : {}));
  }
  const suggestions = startBridgeContractsFound(
    userId,
    parseHouseholdPersonFilter(person),
  );
  const m = await loadBridgePageModel({
    userId,
    person,
    include: { goals: true, contractNext: true, cfoPack: true },
  });
  /**
   * Not streamed: beside the month on a desktop it decides the layout, and
   * its read is long done when the month's figures are.
   */
  const contractsFound = await finishBridgeContractsFound(
    await suggestions,
    m.data.baseCurrency,
  );
  const contractsLater =
    (await cookies()).get(CONTRACTS_LATER_COOKIE)?.value ?? null;
  const {
    showHouseholdChrome,
    cashflowOverview,
    cashflowTrend,
    monthlyRecapSnapshot,
    cfoPack,
    contractsCommitted,
    insightLineAnchors,
    overviewInsightsPromise,
    recentActivity,
    savingsGoalsPromise,
    insightAnchors,
  } = m;
  // Portfolio focus hides the household chapter; its dashboard goes too.
  const personQuery = person ? { person } : {};
  if (!showHouseholdChrome) {
    redirect(bridgeHomeHref("wealth", personQuery));
  }
  const nothingYet =
    !cashflowOverview &&
    recentActivity.bookings.length === 0 &&
    !m.showCashSection;
  const overviewShown = showHouseholdChrome && cashflowOverview != null;
  const showBookings =
    showHouseholdChrome && recentActivity.bookings.length > 0;
  /**
   * Mockup E (2026-12-21): Sparziele as ring rows beside the Saldo chart;
   * the Portemonnaie beside Letzte Buchungen, so both rows end level.
   */
  const goals = showHouseholdChrome ? (
    <Suspense fallback={<BridgeGoalMonitorSlot />}>
      <BridgeStreamGoals
        promise={savingsGoalsPromise}
        person={person ?? null}
        variant="card"
        emptyCard={!nothingYet}
      />
    </Suspense>
  ) : null;
  const cash = m.showCashSection ? (
    <div className="bridge-dashboard-card bridge-hh-cash">
      <BridgeCashCard
        person={person ?? null}
        actorUserId={userId}
        walletsOnly={!showHouseholdChrome}
        comingEnabled={m.portemonnaieOn}
      />
    </div>
  ) : null;

  return (
    <CaptainPageShell
      rhythm="bridge"
      /** Same tight dashboard rhythm as Vermögen. */
      className="bridge-page-shell--wealth bridge-dashboard-shell"
      /**
       * The greeting is the big line (2026-12-21: the personal touch);
       * the dashboard's name is the small label above it. On the phone the
       * Vermögen | Haushalt switch names the view, so the label steps back.
       */
      eyebrow={m.tNav("items.householdDashboard")}
      title={m.greeting.title}
      titleClassName="bridge-dashboard-greeting bridge-dashboard-title--switch"
      titleBadge={
        <Suspense fallback={null}>
          <HouseholdPersonFilterChip />
        </Suspense>
      }
      wide
      /** Dashboards: the tight header, title on the same line on both. */
      compact
      actions={
        <BridgePageActions snapshot={m.snapshotAction} showBookingsImport />
      }
    >
      <BridgeHomeMemory dashboard="household" />
      <BridgeHomeNotices m={m} />
      <BridgeMorningStoryProvider input={m.morningStoryInput}>
        <CaptainMotionStagger className="bridge-page-calm" staggerKpis>
          <BridgeDashboardSwitch
            current="household"
            labels={{
              wealth: m.tNav("items.wealthDashboard"),
              household: m.tNav("items.householdDashboard"),
            }}
            ariaLabel={m.tNav("items.bridge")}
            person={person ?? null}
          />
          <BridgeHomeOnboarding
            m={m}
            wealthHref={bridgeHomeHref("wealth", personQuery)}
          />
          {insightAnchors.length > 0 ? (
            <Suspense fallback={null}>
              <BridgeStreamInsightsSeed promise={overviewInsightsPromise} />
            </Suspense>
          ) : null}

          <BridgeHomeFirstSteps m={m} investmentSteps={false} />

          {/* Hidden while setup owns the page, as Übersicht's empty chrome. */}
          {nothingYet ? (
            <BridgeActivationChromeGate
              hideEmptyChrome={m.hideEmptyChromeCandidate}
            >
              <BridgeHouseholdDashboardEmpty person={person ?? null} />
            </BridgeActivationChromeGate>
          ) : null}

          {/*
            What Westara found first, then the month; side by side on a wide
            screen. The card is empty most days and stays mounted for the
            answer after „Verträge bestätigen“. Einrichten comes below it
            (2026-12-22): above, it filled the first phone screen, and on a
            wide one the space under the card stood empty.
          */}
          <div className="bridge-hh-first">
            <div className="bridge-hh-first__side">
              {contractsFound ? (
                <BridgeContractsFoundCard
                  key={`${contractsFound.ownerId}:${person ?? ""}`}
                  found={contractsFound}
                  later={contractsLater}
                  person={person ?? null}
                  quietCta={m.wealthUnknown}
                  fixedMonthly={contractsCommitted?.monthly ?? null}
                  next={contractsCommitted?.next ?? null}
                  nextName={m.contractNextNamePromise}
                />
              ) : null}
              <BridgeHomeSetup
                m={m}
                contractsAsk={
                  contractsFound != null &&
                  contractsFound.rows.length > 0 &&
                  !contractsPutOff(contractsFound, contractsLater)
                }
              />
            </div>
            {overviewShown ? (
              <div className="bridge-chapter bridge-chapter--household bridge-chapter--split">
                <BridgeCashflowOverview
                  pair={cashflowOverview}
                  trend={cashflowTrend}
                  daily={monthlyRecapSnapshot.cashflowDaily}
                  cfoPack={cfoPack}
                  contractsCommitted={contractsCommitted}
                  contractNextName={m.contractNextNamePromise}
                  person={person ?? null}
                  hasBudgetPlan={m.onboardingSnapshot.hasBudgetPlan === true}
                  sideSlot={goals}
                  insightSlot={
                    insightLineAnchors.length > 0 ? (
                      <Suspense
                        fallback={
                          <OverviewInsightLinesSlot
                            lines={insightLineAnchors.length}
                          />
                        }
                      >
                        <BridgeStreamInsightLines
                          promise={overviewInsightsPromise}
                          anchors={insightLineAnchors}
                        />
                      </Suspense>
                    ) : null
                  }
                />
              </div>
            ) : null}
          </div>

          {/*
            Last row (mockup E, 2026-12-21): Letzte Buchungen beside the
            Portemonnaie; alone, the bookings run across in two columns.
            Without the month card the goals come down here too.
          */}
          {showBookings || cash || (!overviewShown && goals) ? (
            <div className="bridge-household-bottom">
              {showBookings ? (
                <div className="bridge-household-bottom__bookings bridge-dashboard-card">
                  <BridgeRecentActivity
                    snapshot={recentActivity}
                    variant="bookings"
                  />
                </div>
              ) : null}
              {cash || (!overviewShown && goals) ? (
                <div className="bridge-household-bottom__side">
                  {overviewShown ? null : goals}
                  {cash}
                </div>
              ) : null}
            </div>
          ) : null}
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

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
import { BridgeCashCard } from "@/components/captain/bridge/bridge-cash-card";
import { BridgeCashflowOverview } from "@/components/captain/bridge/bridge-cashflow-overview";
import { BridgeContractsFoundNotice } from "@/components/captain/bridge/bridge-contracts-found-notice";
import { BridgeDashboardSwitch } from "@/components/captain/bridge/bridge-dashboard-switch";
import { BridgeHomeMemory } from "@/components/captain/bridge/bridge-home-memory";
import {
  BridgeHomeFirstSteps,
  BridgeHomeOnboarding,
  BridgeHomeSetup,
} from "@/components/captain/bridge/bridge-home-sections";
import { BridgeNamePrompt } from "@/components/captain/bridge/bridge-name-prompt";
import {
  BridgeGoalMonitorSlot,
  BridgeStreamGoals,
  BridgeStreamInsightLines,
  BridgeStreamInsightsFooter,
  BridgeStreamInsightsSeed,
  OverviewInsightLinesSlot,
} from "@/components/captain/bridge/bridge-page-stream";
import { BridgeRecentActivity } from "@/components/captain/bridge/bridge-recent-activity";
import { BridgeNotesSlot } from "@/components/captain/bridge/bridge-signals-panel";
import { BridgeTrialReminder } from "@/components/captain/bridge/bridge-trial-reminder";
import { BridgePageActions } from "@/components/captain/bridge-page-actions";
import { CalmAssistantCard } from "@/components/captain/calm/calm-assistant-card";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { SplashDataMilestone } from "@/components/captain/splash-b";
import { getSession } from "@/lib/auth/session";
import {
  finishBridgeContractsFound,
  startBridgeContractsFound,
} from "@/lib/captain/bridge/bridge-contracts-found";
import { CONTRACTS_LATER_COOKIE } from "@/lib/captain/bridge/bridge-contracts-found-shared";
import {
  bridgeHomeHref,
  hasBothBridgeDashboards,
} from "@/lib/captain/bridge/bridge-home-shared";
import { loadBridgePageModel } from "@/lib/captain/bridge/bridge-page-model";
import { householdPreviewRows } from "@/lib/captain/bridge/bridge-preview-cards-shared";
import { shouldShowBridgeHouseholdChrome } from "@/lib/captain/core/captain-focus-shared";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";
import {
  firstPersonSearchParam,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";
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
  const focus = await getCaptainFocus(userId);
  if (!shouldShowBridgeHouseholdChrome(focus)) {
    redirect(bridgeHomeHref("wealth", person ? { person } : {}));
  }
  // Household focus has no Vermögen to switch to or point at.
  const showSwitch = hasBothBridgeDashboards(focus);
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
   * Not streamed: it would push the month down when it arrives, and its
   * read is long done when the month's figures are.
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
   * Letzte Buchungen stand beside the Saldo chart: in the narrow column name
   * and amount stay together. The goal rings share the row below.
   */
  const bookings = showBookings ? (
    <div className="bridge-household-bottom__bookings bridge-dashboard-card">
      <BridgeRecentActivity snapshot={recentActivity} variant="bookings" />
    </div>
  ) : null;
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
  // Without a month they stand among the previews, in the place they keep.
  const goalsAmongPreviews = !overviewShown && !nothingYet;
  const cashAmongPreviews = !overviewShown && !showBookings;
  const bottomCash = cashAmongPreviews ? null : cash;
  // Without a booking the goals take the place beside the chart.
  const besideChart = bookings ?? goals;
  const bottomGoals =
    goalsAmongPreviews || (overviewShown && !bookings) ? null : goals;
  const bottomBookings = overviewShown ? null : bookings;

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
        <BridgePageActions snapshot={m.snapshotAction} showBookingsImport />
      }
    >
      <BridgeHomeMemory dashboard="household" />
      <SplashDataMilestone />
      <BridgeMorningStoryProvider input={m.morningStoryInput}>
        <CaptainMotionStagger className="bridge-page-calm" staggerKpis>
          {showSwitch ? (
            <BridgeDashboardSwitch
              current="household"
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
          <BridgeHomeOnboarding
            m={m}
            dashboard="household"
            wealthHref={
              showSwitch ? bridgeHomeHref("wealth", personQuery) : null
            }
          />
          {insightAnchors.length > 0 ? (
            <Suspense fallback={null}>
              <BridgeStreamInsightsSeed promise={overviewInsightsPromise} />
            </Suspense>
          ) : null}

          <BridgeHomeFirstSteps m={m} investmentSteps={false} />

          {/*
            What Westara found first, as one line, then the month. The line
            is empty most days and stays mounted for the answer after
            „Verträge bestätigen“. Einrichten comes below it (2026-12-22):
            above, it filled the first phone screen.
          */}
          <div className="bridge-hh-first">
            <div className="bridge-hh-first__side">
              {contractsFound ? (
                <BridgeContractsFoundNotice
                  key={`${contractsFound.ownerId}:${person ?? ""}`}
                  found={contractsFound}
                  later={contractsLater}
                  person={person ?? null}
                  fixedMonthly={contractsCommitted?.monthly ?? null}
                />
              ) : null}
              <BridgeHomeSetup
                m={m}
                leadStep="fetch-activity"
                previewRows={householdPreviewRows({
                  hasMonth: overviewShown,
                  hasBookings: showBookings,
                  showsCash: m.showCashSection === true,
                  portemonnaieOn: m.portemonnaieOn,
                })}
                previewReal={{
                  goals: goalsAmongPreviews ? goals : null,
                  cash: cashAmongPreviews ? cash : null,
                }}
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
                  sideSlot={besideChart}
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
            Last row: the goals, and the Portemonnaie beside them or as one
            slim line under them. Before the first month it is Letzte
            Buchungen; the rest stands among the previews above.
          */}
          {bottomBookings || bottomCash || bottomGoals ? (
            <div className="bridge-household-bottom">
              {bottomBookings}
              {bottomGoals ? (
                <div className="bridge-household-bottom__goals">
                  {bottomGoals}
                </div>
              ) : null}
              {bottomCash ? (
                <div className="bridge-household-bottom__side">
                  {bottomCash}
                </div>
              ) : null}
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

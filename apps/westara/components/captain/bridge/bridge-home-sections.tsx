/**
 * What the Übersicht page carried above its cards, now at the top of both
 * dashboards (2026-12-21): whichever one `/bridge` opens shows the
 * notices, the first net-worth progress, the setup checklist, the signals
 * and the first-household moment, then the household overview or the first
 * investment steps. Same components, same gates, same order as on Übersicht.
 */

import { Suspense } from "react";

import { BridgeActivationChecklistGate } from "@/components/captain/bridge/bridge-activation-checklist-gate";
import { BridgeActivationChromeGate } from "@/components/captain/bridge/bridge-activation-chrome-gate";
import {
  BridgeBalanceNote,
  BridgeBalanceUnknown,
} from "@/components/captain/bridge/bridge-missing-balance";
import { BridgeSignalsPanel } from "@/components/captain/bridge/bridge-signals-panel";
import { FamilyWealthHouseholdOverview } from "@/components/captain/bridge/family-wealth-household-overview";
import { FamilyWealthLiveMoment } from "@/components/captain/bridge/family-wealth-live-moment";
import { FirstNetWorthProgressCard } from "@/components/captain/bridge/first-net-worth-progress-card";
import { FleetEmptyState } from "@/components/captain/fleet-empty-state";
import { BridgeNoticeSlot } from "@/components/captain/notices/notice-surfaces";
import { SplashDataMilestone } from "@/components/captain/splash-b";
import type { BridgePageModel } from "@/lib/captain/bridge/bridge-page-model";

/** Above the page body: notices (null when empty) and the data milestone. */
export function BridgeHomeNotices({ m }: { m: BridgePageModel }) {
  return (
    <>
      <BridgeNoticeSlot
        hasWatchOnly={m.accountRows.some((row) => row.hasWatchOnly)}
        householdId={m.householdOverview?.id ?? null}
      />
      <SplashDataMilestone />
    </>
  );
}

/**
 * Einrichten and the asks beside it (the notes by e-mail among them). Each
 * hides itself once it is answered.
 */
export function BridgeHomeSetup({
  m,
  contractsAsk = false,
}: {
  m: BridgePageModel;
  /** Contracts wait to be confirmed above: theirs is the gold button. */
  contractsAsk?: boolean;
}) {
  /*
    Server boundary for useSearchParams (?setup=1). A client Suspense
    in the signals panel left a hidden duplicate of this section.
  */
  return (
    <>
      <Suspense fallback={null}>
        <BridgeActivationChecklistGate
          snapshot={m.onboardingSnapshot}
          features={m.activationFeatures}
          quietCta={m.wealthUnknown || contractsAsk}
        />
      </Suspense>
      <BridgeSignalsPanel
        onboardingSnapshot={m.onboardingSnapshot}
        activationFeatures={m.activationFeatures}
        hasFleetData={m.data.hasFleetData}
        hasHouseholdOverview={m.showHouseholdOverview}
      />
    </>
  );
}

/**
 * Day-0 setup, first in the dashboard body. Each part hides itself once
 * done, so a set-up book goes straight to its figures.
 */
export function BridgeHomeOnboarding({
  m,
  wealthHref = null,
}: {
  m: BridgePageModel;
  /**
   * On Haushalt the first net worth is one line that opens Vermögen, and
   * the page itself puts Einrichten below the contracts it found.
   */
  wealthHref?: string | null;
}) {
  return (
    <>
      {m.wealthUnknown ? (
        <BridgeBalanceUnknown missing={m.missingBalances} />
      ) : null}
      <FirstNetWorthProgressCard
        facts={m.firstNetWorthFacts}
        href={wealthHref}
        note={
          <BridgeBalanceNote
            missing={m.missingBalances}
            asOf={m.balancesAsOf}
          />
        }
      />
      {wealthHref ? null : <BridgeHomeSetup m={m} />}
      <FamilyWealthLiveMoment snapshot={m.liveMomentSnapshot} />
    </>
  );
}

/**
 * First steps once setup no longer owns the page: on Haushalt the household
 * overview for a book with a household and no investments; on Vermögen its
 * own first steps. Hidden while the setup checklist is still open.
 */
export function BridgeHomeFirstSteps({
  m,
  investmentSteps,
}: {
  m: BridgePageModel;
  /** Vermögen shows the first investment steps; Haushalt has its own. */
  investmentSteps: boolean;
}) {
  // Haushalt's overview stays on Haushalt (2026-12-22): on Vermögen it
  // repeated the other dashboard; Vermögen shows its own first step.
  const showOverview =
    !investmentSteps &&
    m.showHouseholdOverview &&
    // With the month card below, the overview only restated it.
    m.cashflowOverview == null &&
    m.householdOverviewSnapshot;
  const showSteps =
    investmentSteps &&
    ((m.showInvestmentChrome && !m.data.hasFleetData) || !m.showWealthChapter);
  // The missing balance is the one next step, not the first investment.
  if (m.wealthUnknown || (!showOverview && !showSteps)) return null;
  return (
    <BridgeActivationChromeGate hideEmptyChrome={m.hideEmptyChromeCandidate}>
      {showOverview && m.householdOverviewSnapshot ? (
        <FamilyWealthHouseholdOverview
          snapshot={m.householdOverviewSnapshot}
          hasPortfolioAccount={m.onboardingSnapshot.hasPortfolioAccount}
          cashflow={m.cashflowOverview}
        />
      ) : null}
      {showSteps ? (
        <FleetEmptyState
          variant="bridge"
          hasPortfolioAccount={m.onboardingSnapshot.hasPortfolioAccount}
          person={m.person ?? null}
        />
      ) : null}
    </BridgeActivationChromeGate>
  );
}

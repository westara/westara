/**
 * What the Übersicht page carried above its cards, now at the top of both
 * dashboards (2026-12-21): whichever one `/bridge` opens shows the
 * first net-worth progress, the setup checklist, the signals
 * and the first-household moment, then the household overview or the first
 * investment steps. Same components, same gates, same order as on Übersicht.
 */

import { type ComponentProps, Suspense } from "react";

import { BridgeActivationChecklistGate } from "@/components/captain/bridge/bridge-activation-checklist-gate";
import { BridgeActivationChromeGate } from "@/components/captain/bridge/bridge-activation-chrome-gate";
import { BridgeAddAccountProvider } from "@/components/captain/bridge/bridge-add-account";
import {
  BridgeBalanceNote,
  BridgeBalanceUnknown,
} from "@/components/captain/bridge/bridge-missing-balance";
import { BridgePreviewCards } from "@/components/captain/bridge/bridge-preview-cards";
import { BridgeSignalsPanel } from "@/components/captain/bridge/bridge-signals-panel";
import { FamilyWealthHouseholdOverview } from "@/components/captain/bridge/family-wealth-household-overview";
import { FamilyWealthLiveMoment } from "@/components/captain/bridge/family-wealth-live-moment";
import { FirstNetWorthProgressCard } from "@/components/captain/bridge/first-net-worth-progress-card";
import { FleetEmptyState } from "@/components/captain/fleet-empty-state";
import { eurPortemonnaieSlotTaken } from "@/lib/captain/accounts/account-form-type-picker-shared";
import type { ActivationStepId } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import type { BridgeDashboard } from "@/lib/captain/bridge/bridge-home-shared";
import type { BridgePageModel } from "@/lib/captain/bridge/bridge-page-model";
import {
  type BridgePreviewRow,
  wealthPreviewRows,
} from "@/lib/captain/bridge/bridge-preview-cards-shared";
import { getOnboardingStatus } from "@/lib/onboarding/onboarding-service";

/**
 * Einrichten and the signals beside it. On an empty dashboard it stands in
 * the first slot of the cards to come. Each hides itself once it is answered.
 */
export async function BridgeHomeSetup({
  m,
  previewRows,
  previewReal,
  leadStep,
}: {
  m: BridgePageModel;
  /** Cards this dashboard cannot fill yet; none on a filled one. */
  previewRows: readonly BridgePreviewRow[];
  /** Real cards that stand among the previews. */
  previewReal?: ComponentProps<typeof BridgePreviewCards>["real"];
  /** The setup step that fills this dashboard; it opens first. */
  leadStep: ActivationStepId;
}) {
  const quietCta = m.wealthUnknown;
  const onboardingStatus = await getOnboardingStatus(m.userId).catch(
    () => null,
  );
  const baseCurrencySettled = onboardingStatus?.completed !== false;
  /*
    Server boundary for useSearchParams (?setup=1). A client Suspense
    in the signals panel left a hidden duplicate of this section.
  */
  const writeUserId =
    m.personFilter.kind === "person" ? m.personFilter.userId : m.userId;
  return (
    <BridgeAddAccountProvider
      baseCurrency={m.data.baseCurrency}
      baseCurrencySettled={baseCurrencySettled}
      showPortemonnaie={m.portemonnaieOn}
      portemonnaieTaken={eurPortemonnaieSlotTaken(m.accountRows, writeUserId)}
      portemonnaieSubjectIsViewer={writeUserId === m.userId}
    >
      <Suspense fallback={null}>
        {previewRows.length > 0 ? (
          <BridgePreviewCards
            rows={previewRows}
            real={previewReal}
            snapshot={m.onboardingSnapshot}
            features={m.activationFeatures}
            leadStep={leadStep}
            quietCta={quietCta}
            person={m.person ?? null}
          />
        ) : (
          <BridgeActivationChecklistGate
            snapshot={m.onboardingSnapshot}
            features={m.activationFeatures}
            leadStep={leadStep}
            quietCta={quietCta}
          />
        )}
      </Suspense>
      <BridgeSignalsPanel
        emptyDashboard={previewRows.length > 0}
        onboardingSnapshot={m.onboardingSnapshot}
        activationFeatures={m.activationFeatures}
        hasFleetData={m.data.hasFleetData}
        hasHouseholdOverview={m.showHouseholdOverview}
      />
    </BridgeAddAccountProvider>
  );
}

/**
 * Day-0 setup, first in the dashboard body. Each part hides itself once
 * done, so a set-up book goes straight to its figures.
 */
export function BridgeHomeOnboarding({
  m,
  dashboard = "wealth",
  wealthHref = null,
}: {
  m: BridgePageModel;
  /** Haushalt itself puts Einrichten below the contracts it found. */
  dashboard?: BridgeDashboard;
  /**
   * On Haushalt the first net worth is one line that opens Vermögen; null
   * in household focus, which has no Vermögen to open.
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
      {dashboard === "household" ? null : (
        <BridgeHomeSetup
          m={m}
          leadStep="setup-accounts"
          previewRows={wealthPreviewRows({
            showWealthChapter: m.showWealthChapter,
            wealthUnknown: m.wealthUnknown,
            showInvestmentChrome: m.showInvestmentChrome,
            hasTrades: m.recentActivity.trades.length > 0,
          })}
        />
      )}
      <FamilyWealthLiveMoment snapshot={m.liveMomentSnapshot} />
    </>
  );
}

/**
 * First steps once setup no longer owns the page: on Haushalt the household
 * overview for a book with a household and no investments; on Vermögen the
 * first investment beside a home or loan it already values. A dashboard with
 * nothing at all shows its preview cards instead (BridgeHomeSetup). Hidden
 * while the setup checklist is still open.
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
    m.showWealthChapter &&
    m.showInvestmentChrome &&
    !m.data.hasFleetData;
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
        />
      ) : null}
    </BridgeActivationChromeGate>
  );
}

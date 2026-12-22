"use client";

import { Home, LineChart } from "lucide-react";
import Link from "next/link";

import { BridgeOverviewPulse } from "@/components/captain/bridge/bridge-overview-pulse";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { KpiCard } from "@/components/captain/kpi-card";
import { Button } from "@/components/ui/button";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import type { BridgeCashflowOverviewPair } from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import type { FamilyWealthHouseholdOverviewSnapshot } from "@/lib/captain/bridge/family-wealth-household-overview-shared";
import { BUDGET_KPI_CARD_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import { resolveInvestCaptureHref } from "@/lib/captain/core/family-wealth-onboarding-shared";

import { useCaptainFocus } from "@/providers/captain-focus-provider";

type FamilyWealthHouseholdOverviewProps = {
  snapshot: FamilyWealthHouseholdOverviewSnapshot;
  /** When false, invest teaser routes to Accounts first. */
  hasPortfolioAccount?: boolean;
  /**
   * When the cashflow instrument is on the page, hide duplicate income/spend/net
   * tiles here. The instrument itself is a sibling — not nested in this card.
   */
  cashflow?: BridgeCashflowOverviewPair | null;
};

/** Household-only Bridge — full overview without fleet dead zone. */
export function FamilyWealthHouseholdOverview({
  snapshot,
  hasPortfolioAccount = false,
  cashflow = null,
}: FamilyWealthHouseholdOverviewProps) {
  const copy = useFamilyWealthCopy();
  const bridgeCopy = useBridgeCopy();
  const { money } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const amountHiddenLabel = useAmountHiddenLabel();
  const { focus } = useCaptainFocus();
  const actualsHref = `/budget/spend?year=${snapshot.year}&month=${snapshot.month}`;
  const planHref = `/budget?year=${snapshot.year}`;
  /** Household focus stays budget-only — no equity / trade teaser. */
  const showInvestTeaser = focus !== "household";
  const investHref = resolveInvestCaptureHref({ hasPortfolioAccount });
  const investLinkLabel = hasPortfolioAccount
    ? copy.householdOverviewInvestLink
    : copy.householdOverviewSetupAccountLink;
  /** Income · spend · net live on the cashflow card — do not restack them. */
  const leftoverHighlights = cashflow != null ? [] : snapshot.highlights;
  const envelopeAvailable = snapshot.envelopeAvailable;
  const showEnvelope = envelopeAvailable != null && snapshot.hasCashLinked;
  const showOverviewKpis = showEnvelope || leftoverHighlights.length > 0;

  return (
    <section
      className={
        cashflow
          ? "family-wealth-household-overview family-wealth-household-overview--whisper"
          : "family-wealth-household-overview"
      }
      aria-labelledby="family-wealth-household-overview-heading"
      data-family-wealth-overview
    >
      <div className="family-wealth-household-overview__header">
        <span className="family-wealth-household-overview__icon" aria-hidden>
          <Home className="size-5" />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="family-wealth-household-overview__eyebrow captain-type-label text-muted-foreground">
            {copy.householdOverviewLabel}
          </p>
          <h2
            id="family-wealth-household-overview-heading"
            className="font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground sm:text-lg"
          >
            {copy.householdOverviewTitle}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {snapshot.encouragementLine}
          </p>
          {snapshot.monthOverMonthChip ? (
            <p className="bridge-monthly-recap__mom-chip">
              {amountsHidden && /\d/.test(snapshot.monthOverMonthChip) ? (
                <BridgePrivacyDots text={snapshot.monthOverMonthChip} />
              ) : (
                snapshot.monthOverMonthChip
              )}
            </p>
          ) : null}
        </div>
      </div>

      {showOverviewKpis ? (
        <BridgeOverviewPulse>
          <div className="captain-kpi-scroll captain-kpi-cols-2">
            {showEnvelope && envelopeAvailable != null ? (
              <KpiCard
                label={bridgeCopy.householdOverview.readyToAssign}
                value={
                  amountsHidden ? (
                    <BridgePrivacyDots text={money(envelopeAvailable)} />
                  ) : (
                    money(envelopeAvailable)
                  )
                }
                hint={
                  snapshot.cashOnHand != null ? (
                    amountsHidden ? (
                      <>
                        <span aria-hidden>
                          {bridgeCopy.householdOverview.cashLinked("••••")}
                        </span>
                        <span className="sr-only">
                          {bridgeCopy.householdOverview.cashLinked(
                            amountHiddenLabel,
                          )}
                        </span>
                      </>
                    ) : (
                      bridgeCopy.householdOverview.cashLinked(
                        money(snapshot.cashOnHand),
                      )
                    )
                  ) : (
                    bridgeCopy.householdOverview.fromFleetCash
                  )
                }
                accent
                density="bridge"
                className={BUDGET_KPI_CARD_CLASS}
              />
            ) : null}
            {leftoverHighlights.map((row) => (
              <KpiCard
                key={row.id}
                label={row.label}
                value={
                  amountsHidden && /\d/.test(row.value) ? (
                    <BridgePrivacyDots text={row.value} />
                  ) : (
                    row.value
                  )
                }
                density="bridge"
                className={BUDGET_KPI_CARD_CLASS}
              />
            ))}
          </div>
        </BridgeOverviewPulse>
      ) : null}

      {!cashflow ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="gold"
            type="button"
            size="sm"
            className="captain-cta-primary-mobile captain-touch h-11 min-h-11 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
            render={<Link href={actualsHref} />}
          >
            <LineChart className="size-4" aria-hidden />
            {copy.householdOverviewActualsCta}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="captain-touch h-11 min-h-11"
            render={<Link href={planHref} />}
          >
            {copy.householdOverviewPlanCta}
          </Button>
        </div>
      ) : null}

      {showInvestTeaser ? (
        <p className="family-wealth-household-overview__invest-hint text-sm text-muted-foreground">
          {copy.householdOverviewInvestHint}{" "}
          <Link
            href={investHref}
            className="font-medium text-[var(--captain-gold)] underline-offset-2 hover:underline"
          >
            {investLinkLabel}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

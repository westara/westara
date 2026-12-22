"use client";

import { FileSpreadsheet, Landmark, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { IntroScene } from "@/components/captain/intro-scene/intro-scene";
import { Button } from "@/components/ui/button";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { bridgeHomeHref } from "@/lib/captain/bridge/bridge-home-shared";
import {
  FAMILY_WEALTH_ACCOUNTS_HREF,
  resolveInvestCaptureHref,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_EMPTY_LINK_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type FleetEmptyStateProps = {
  variant?: "fleet" | "bridge" | "radar";
  className?: string;
  onAddPosition?: () => void;
  onOpenStatement?: () => void;
  /** When false, primary log CTA routes to Accounts instead of logbook. */
  hasPortfolioAccount?: boolean;
  /** The viewed `?person=`; the Vermögen first-step links keep it. */
  person?: string | null;
};

export function FleetEmptyState({
  variant = "fleet",
  className,
  onAddPosition,
  onOpenStatement,
  hasPortfolioAccount = true,
  person = null,
}: FleetEmptyStateProps) {
  const familyCopy = useFamilyWealthCopy();
  const fleetCopy = useFleetCopy();
  const tFleet = useTranslations("fleet");
  const { focus } = useCaptainFocus();
  const isBridge = variant === "bridge";
  /**
   * Vermögen in household focus (2026-12-22): its own first step, the
   * accounts it adds up. It used to show Haushalt's empty state here.
   */
  const householdBridge = isBridge && focus === "household";
  const canLogTrade = hasPortfolioAccount;
  const logHref = resolveInvestCaptureHref({ hasPortfolioAccount });
  const primaryLogLabel = canLogTrade
    ? fleetCopy.emptyCtaLogbook
    : familyCopy.onboardingSetupPortfolioCta;

  let actions: ReactNode;
  if (householdBridge) {
    actions = (
      <>
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={
            <Link
              href={withHouseholdPersonQuery(
                FAMILY_WEALTH_ACCOUNTS_HREF,
                person,
              )}
            />
          }
        >
          <Plus className="size-3.5" aria-hidden />
          {familyCopy.bridgeEmptyWealthAccountsCta}
        </Button>
        <Link
          href={bridgeHomeHref("household", person ? { person } : {})}
          className={CAPTAIN_EMPTY_LINK_CLASS}
        >
          {familyCopy.bridgeEmptyWealthHouseholdLink}
        </Link>
      </>
    );
  } else if (onAddPosition && canLogTrade) {
    actions = (
      <>
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href="/import" />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {fleetCopy.emptyCtaImport}
        </Button>
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          onClick={onAddPosition}
        >
          <Plus className="size-3.5" aria-hidden />
          {fleetCopy.emptyCtaLogbook}
        </Button>
        <Link
          href={FAMILY_WEALTH_ACCOUNTS_HREF}
          className={CAPTAIN_EMPTY_LINK_CLASS}
        >
          {fleetCopy.emptyCtaAccounts}
        </Link>
        {onOpenStatement ? (
          <button
            type="button"
            className={CAPTAIN_EMPTY_LINK_CLASS}
            onClick={onOpenStatement}
          >
            {tFleet("statement.menu")}
          </button>
        ) : null}
      </>
    );
  } else if (canLogTrade) {
    actions = (
      <>
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href="/import" />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {fleetCopy.emptyCtaImport}
        </Button>
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          render={<Link href={logHref} />}
        >
          <Plus className="size-3.5" aria-hidden />
          {primaryLogLabel}
        </Button>
        {isBridge ? (
          <Link href="/fleet" className={CAPTAIN_EMPTY_LINK_CLASS}>
            {fleetCopy.emptyCtaFleetTable}
          </Link>
        ) : (
          <Link
            href={FAMILY_WEALTH_ACCOUNTS_HREF}
            className={CAPTAIN_EMPTY_LINK_CLASS}
          >
            {fleetCopy.emptyCtaAccounts}
          </Link>
        )}
      </>
    );
  } else {
    actions = (
      <>
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href={logHref} />}
        >
          <Plus className="size-3.5" aria-hidden />
          {primaryLogLabel}
        </Button>
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          render={<Link href="/import" />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {fleetCopy.emptyCtaImport}
        </Button>
        {/* No Depot yet: the main button already opens Konten (2026-12-21). */}
        {onOpenStatement ? (
          <button
            type="button"
            className={CAPTAIN_EMPTY_LINK_CLASS}
            onClick={onOpenStatement}
          >
            {tFleet("statement.menu")}
          </button>
        ) : null}
      </>
    );
  }

  return (
    <CaptainEmptyState
      className={className}
      icon={householdBridge ? Landmark : undefined}
      picture={householdBridge ? undefined : <IntroScene id="s4" />}
      title={
        householdBridge ? familyCopy.bridgeEmptyTitleWealthHousehold : undefined
      }
      description={
        householdBridge
          ? familyCopy.bridgeEmptyDescriptionWealthHousehold
          : undefined
      }
    >
      {actions}
    </CaptainEmptyState>
  );
}

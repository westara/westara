"use client";

import { FileSpreadsheet, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { IntroScene } from "@/components/captain/intro-scene/intro-scene";
import { Button } from "@/components/ui/button";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import {
  FAMILY_WEALTH_ACCOUNTS_HREF,
  resolveInvestCaptureHref,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_EMPTY_LINK_CLASS,
} from "@/lib/captain/core/ui-classes-shared";

type FleetEmptyStateProps = {
  variant?: "fleet" | "bridge" | "radar";
  className?: string;
  onAddPosition?: () => void;
  onOpenStatement?: () => void;
  /** When false, primary log CTA routes to Accounts instead of logbook. */
  hasPortfolioAccount?: boolean;
};

export function FleetEmptyState({
  variant = "fleet",
  className,
  onAddPosition,
  onOpenStatement,
  hasPortfolioAccount = true,
}: FleetEmptyStateProps) {
  const familyCopy = useFamilyWealthCopy();
  const fleetCopy = useFleetCopy();
  const tFleet = useTranslations("fleet");
  const isBridge = variant === "bridge";
  const canLogTrade = hasPortfolioAccount;
  const logHref = resolveInvestCaptureHref({ hasPortfolioAccount });
  const primaryLogLabel = canLogTrade
    ? fleetCopy.emptyCtaLogbook
    : familyCopy.onboardingSetupPortfolioCta;

  let actions: ReactNode;
  if (onAddPosition && canLogTrade) {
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
    <CaptainEmptyState className={className} picture={<IntroScene id="s4" />}>
      {actions}
    </CaptainEmptyState>
  );
}

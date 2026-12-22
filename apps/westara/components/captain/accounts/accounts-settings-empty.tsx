"use client";

import { FileSpreadsheet, Home, Landmark, Plus } from "lucide-react";
import Link from "next/link";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { useIntroSceneCopy } from "@/components/captain/intro-scene/intro-scene";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import { Button } from "@/components/ui/button";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { buildPlanUpgradeRescuePanel } from "@/lib/billing/plan-upgrade-rescue-shared";
import { accountsEmptyCtaLayout } from "@/lib/captain/accounts/accounts-empty-copy-shared";
import {
  bankAisConnectRescueSource,
  dispatchBankAisConnect,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { ACTIVATION_FETCH_IMPORT_HREF } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
} from "@/lib/captain/core/ui-classes-shared";

export function IlliquidEmptyState({
  onAddAsset,
  moduleEnabled,
}: {
  onAddAsset: () => void;
  moduleEnabled: boolean;
}) {
  const copy = useAccountsCopy();
  if (!moduleEnabled) {
    return (
      <CaptainEmptyState
        className="accounts-empty-state"
        icon={Home}
        title={copy.illiquid.emptyTitle}
        description={copy.illiquid.moduleOffBanner}
      >
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href="/settings/household#household-illiquid" />}
        >
          {copy.illiquid.moduleOffAction}
        </Button>
      </CaptainEmptyState>
    );
  }
  return (
    <CaptainEmptyState
      className="accounts-empty-state"
      icon={Home}
      title={copy.illiquid.emptyTitle}
      description={copy.illiquid.emptyDescription}
    >
      <Button
        variant="gold"
        className={CAPTAIN_EMPTY_BTN_GOLD}
        onClick={onAddAsset}
      >
        <Plus className="size-3.5" aria-hidden />
        {copy.illiquid.addCta}
      </Button>
    </CaptainEmptyState>
  );
}

export function AccountsEmptyState({
  onAddAccount,
  openBankingConfigured,
  openBankingEntitled,
}: {
  onAddAccount: () => void;
  openBankingConfigured: boolean;
  openBankingEntitled: boolean;
}) {
  const copy = useAccountsCopy();
  const bankCopy = useBankAisCopy();
  const familyCopy = useFamilyWealthCopy();
  const scene = useIntroSceneCopy();
  const { bankOffer, showBankConnect, showStatementImport } =
    accountsEmptyCtaLayout(openBankingConfigured, openBankingEntitled);

  return (
    <CaptainEmptyState
      className="accounts-empty-state"
      picture={<Illustration name="no-bank" />}
      title={scene.titles.s3}
      description={scene.bodies.s3}
    >
      {bankOffer === "upgrade" ? (
        <PlanUpgradeRescueCard
          panel={buildPlanUpgradeRescuePanel({
            kind: "bank_open_banking",
            highlightPlan: "saas_pro",
            source: bankAisConnectRescueSource("accounts"),
          })}
          persistent
          variant="compact"
        />
      ) : null}
      {bankOffer === "unavailable" ? (
        <p className="captain-type-meta max-w-md text-pretty leading-relaxed text-muted-foreground">
          {bankCopy.notConfigured}
        </p>
      ) : null}
      <Button
        variant="gold"
        className={CAPTAIN_EMPTY_BTN_GOLD}
        onClick={onAddAccount}
      >
        <Plus className="size-3.5" aria-hidden />
        {copy.empty.addAccount}
      </Button>
      {showBankConnect ? (
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          onClick={() => dispatchBankAisConnect({ returnTo: "accounts" })}
        >
          <Landmark className="size-3.5" aria-hidden />
          {bankCopy.connectCta}
        </Button>
      ) : null}
      {showStatementImport ? (
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          render={<Link href={ACTIVATION_FETCH_IMPORT_HREF} />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {familyCopy.activationEmptyTileBankTitle}
        </Button>
      ) : null}
    </CaptainEmptyState>
  );
}

export function AccountsIntegrationsFooter() {
  const copy = useAccountsCopy();

  return (
    <nav
      aria-label={copy.integrations.title}
      className="mt-8 border-t border-border/50 pt-4 captain-type-meta text-muted-foreground"
    >
      <Link
        href="/settings/integrations"
        className="captain-touch inline-flex min-h-11 items-center font-medium underline-offset-2 transition-colors hover:text-foreground hover:underline"
      >
        {copy.integrations.openIntegrations}
      </Link>
    </nav>
  );
}

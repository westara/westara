"use client";

import { Home } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { ProfileSettingsRow } from "@/components/captain/profile-section-card";
import { ProfileToggleSwitch } from "@/components/captain/profile-toggle-switch";
import { Button } from "@/components/ui/button";
import { useDeployment } from "@/hooks/use-deployment";
import { buildHouseholdUsageUpgradeHref } from "@/lib/billing/plan-upgrade-rescue-shared";
import { CAPTAIN_EMPTY_BTN_GOLD } from "@/lib/captain/core/ui-classes-shared";

/**
 * Paid-only gate notice for Sachwerte (Solo, Family, trial).
 * Reuses reports.planGate.cta on SaaS; omits the SaaS upgrade button on self-host.
 */
export function illiquidPlanGateBodyKey(
  selfHosted: boolean,
): "selfHostBody" | "body" {
  return selfHosted ? "selfHostBody" : "body";
}

export function IlliquidPlanGate({
  variant = "empty",
}: {
  variant?: "empty" | "inline";
}) {
  const t = useTranslations("accounts.illiquid.planGate");
  const tReports = useTranslations("reports.planGate");
  const billing = useTranslations("household.billing");
  const selfHosted = useDeployment().mode === "sovereign";

  const planParams = {
    solo: billing("plans.solo"),
    family: billing("plans.family"),
  };
  const title = t("title", planParams);
  const bodyKey = illiquidPlanGateBodyKey(selfHosted);
  const body =
    bodyKey === "selfHostBody" ? t("selfHostBody") : t("body", planParams);
  const upgradeHref = buildHouseholdUsageUpgradeHref("saas_pro", "plans_page");

  if (variant === "inline") {
    return (
      <div
        className="flex flex-col gap-3 py-2 sm:flex-row sm:items-center sm:justify-between"
        data-testid="household-illiquid-plan-gate"
      >
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-foreground">{title}</p>
          <p className="captain-type-meta max-w-prose text-pretty text-muted-foreground">
            {body}
          </p>
        </div>
        {selfHosted ? null : (
          <Button
            variant="outline"
            size="sm"
            className="captain-quiet-outline captain-touch h-11 min-h-11 shrink-0 px-4 sm:h-10 sm:min-h-10"
            render={<Link href={upgradeHref} />}
            data-testid="household-illiquid-plan-gate-cta"
          >
            {tReports("cta")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div data-testid="illiquid-plan-gate">
      <CaptainEmptyState
        className="accounts-empty-state"
        icon={Home}
        title={title}
        description={body}
      >
        {selfHosted ? null : (
          <Button
            variant="gold"
            className={CAPTAIN_EMPTY_BTN_GOLD}
            render={<Link href={upgradeHref} />}
            data-testid="illiquid-plan-gate-cta"
          >
            {tReports("cta")}
          </Button>
        )}
      </CaptainEmptyState>
    </div>
  );
}

export function HouseholdIlliquidSettingsBody({
  entitled,
  enabled,
  saving,
  readOnly,
  copy,
  onToggle,
}: {
  entitled: boolean;
  enabled: boolean;
  saving: boolean;
  readOnly: boolean;
  copy: {
    label: string;
    description: string;
    toggleAria: string;
    listLabel: string;
    open: string;
  };
  onToggle: (next: boolean) => void;
}) {
  if (!entitled) {
    return <IlliquidPlanGate variant="inline" />;
  }
  return (
    <>
      <ProfileSettingsRow
        label={copy.label}
        htmlFor="household-illiquid-enabled"
        description={copy.description}
      >
        <ProfileToggleSwitch
          id="household-illiquid-enabled"
          checked={enabled}
          disabled={saving || readOnly}
          ariaLabel={copy.toggleAria}
          onCheckedChange={onToggle}
        />
      </ProfileSettingsRow>
      {enabled ? (
        <ProfileSettingsRow label={copy.listLabel}>
          <Link
            href="/accounts?view=illiquid"
            data-testid="household-illiquid-open"
            className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
          >
            {copy.open}
          </Link>
        </ProfileSettingsRow>
      ) : null}
    </>
  );
}

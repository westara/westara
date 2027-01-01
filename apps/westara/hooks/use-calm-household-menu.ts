"use client";

import { useTranslations } from "next-intl";

import { useDeployment } from "@/hooks/use-deployment";
import { useEntitlements } from "@/hooks/use-entitlements";
import {
  offersCalmInvite,
  offersCalmUpgrade,
  resolveCalmPlanLabel,
} from "@/lib/captain/profile/calm-menu-shared";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";

export type CalmHouseholdMenu = {
  householdName: string;
  /** True when more than one member belongs to the household. */
  isSharedHousehold: boolean;
  /** Plan and member count on one line. */
  summary: string;
  showUpgrade: boolean;
  showInvite: boolean;
};

/** Null while the Ops switch is off or the household is unknown. */
export function useCalmHouseholdMenu(
  household: HouseholdChromeSnapshot | null,
): CalmHouseholdMenu | null {
  const runtime = useDeployment();
  const { entitlements } = useEntitlements();
  const t = useTranslations("calmOnboarding.menu");
  const tBilling = useTranslations("household.billing");
  const householdName = household?.householdName.trim();
  if (!runtime.calmOnboardingEnabled || !household || !householdName) {
    return null;
  }

  const plan = resolveCalmPlanLabel({
    isSaas: runtime.mode === "saas",
    entitlements,
  });
  const planName =
    plan === "soloTrial"
      ? tBilling("trialEyebrow", { plan: tBilling("plans.solo") })
      : plan
        ? tBilling(`plans.${plan}`)
        : null;
  return {
    householdName,
    isSharedHousehold: household.memberCount > 1,
    summary: [planName, t("members", { count: household.memberCount })]
      .filter(Boolean)
      .join(" · "),
    showUpgrade: offersCalmUpgrade({ plan, household }),
    showInvite: offersCalmInvite(household),
  };
}

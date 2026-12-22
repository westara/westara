import { getTranslations } from "next-intl/server";

import { ReportsPlanUpsell } from "@/components/captain/reports/reports-plan-upsell";
import type { BillingCheckoutSource } from "@/lib/billing/billing-checkout-source-shared";
import { buildHouseholdUsageUpgradeHref } from "@/lib/billing/plan-upgrade-rescue-shared";
import { getCaptainPlanEyebrowLabel } from "@/lib/captain/core/page-plan-eyebrow";

/**
 * Server-rendered upsell for a report route when the tarif has no reports.
 * Rendered instead of the report, so no report data is loaded or sent.
 */
export async function ReportsPlanGate({
  userId,
  pageTitle,
  eyebrow,
  source = "reports_gate",
}: {
  userId: string;
  pageTitle: string;
  /** Defaults to the Berichte group label. */
  eyebrow?: string;
  source?: BillingCheckoutSource;
}) {
  const [t, billing, nav, planLabel] = await Promise.all([
    getTranslations("reports.planGate"),
    getTranslations("household.billing"),
    getTranslations("nav"),
    getCaptainPlanEyebrowLabel(userId),
  ]);
  const plans = {
    solo: billing("plans.solo"),
    family: billing("plans.family"),
  };
  return (
    <ReportsPlanUpsell
      copy={{
        eyebrow: eyebrow ?? nav("groups.reports"),
        pageTitle,
        title: t("title", plans),
        body: t("body", plans),
        planLine: t("planLine", { plan: planLabel }),
        cta: t("cta"),
      }}
      upgradeHref={buildHouseholdUsageUpgradeHref("saas_pro", source)}
    />
  );
}

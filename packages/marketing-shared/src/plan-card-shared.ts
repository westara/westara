/**
 * Shared SaaS plan-card presentation — same content for marketing /plans
 * and product /settings/billing.
 */

import type { PlanId } from "@captain/entitlements-shared/catalog-shared";
import type { MarketingLocale } from "./locale-shared";
import { getMarketingPlansPage } from "./marketing-copy";

export type SharedPlanCardContent = {
  planId: "saas_free" | "saas_pro" | "saas_family";
  slug: "free" | "pro" | "family";
  label: string;
  jobTitle: string;
  /** Full price line (e.g. €12.99/mo · €99/yr). */
  priceFallback: string;
  yearlySavingsLabel: string | null;
  description: string;
  badge: string | null;
  includes: string[];
  notIncluded?: string;
  /** Feature not live yet — render muted with `comingLabel` (e.g. live bank sync). */
  comingSoon?: string;
  /** Chip label for `comingSoon` (locale "Coming"). */
  comingLabel: string;
  /** Acquisition default — Solo is recommended. */
  recommended: boolean;
  /** eToro + broker CSV on every SKU (not Open Banking). */
  brokerLine: string;
};

function mapUiLocaleToMarketing(locale: string): MarketingLocale {
  const base = locale.trim().toLowerCase().split("-")[0] ?? "en";
  if (base === "de") return "de";
  return "en";
}

/**
 * Plan card copy for a locale (EN/DE product UI; full marketing catalog for www).
 */
export function getSharedPlanCardContent(
  locale: string,
  planId: PlanId,
): SharedPlanCardContent | null {
  if (
    planId !== "saas_free" &&
    planId !== "saas_pro" &&
    planId !== "saas_family"
  ) {
    return null;
  }
  const page = getMarketingPlansPage(mapUiLocaleToMarketing(locale));
  const plan = page.plans.find((p) => p.planId === planId);
  if (!plan) return null;
  return {
    planId: plan.planId,
    slug: plan.slug,
    label: plan.label,
    jobTitle: plan.jobTitle,
    priceFallback: plan.priceFallback,
    yearlySavingsLabel: plan.yearlySavingsLabel ?? null,
    description: plan.description,
    badge: plan.badge,
    includes: [...plan.includes],
    notIncluded: plan.notIncluded,
    comingSoon: plan.comingSoon,
    comingLabel: page.comparisonComing,
    recommended: plan.recommended,
    brokerLine: page.brokerLine,
  };
}

/** All three SaaS cards for a locale — stable Free → Solo → Family order. */
export function listSharedPlanCards(locale: string): SharedPlanCardContent[] {
  const page = getMarketingPlansPage(mapUiLocaleToMarketing(locale));
  return page.plans.map((plan) => ({
    planId: plan.planId,
    slug: plan.slug,
    label: plan.label,
    jobTitle: plan.jobTitle,
    priceFallback: plan.priceFallback,
    yearlySavingsLabel: plan.yearlySavingsLabel ?? null,
    description: plan.description,
    badge: plan.badge,
    includes: [...plan.includes],
    notIncluded: plan.notIncluded,
    comingSoon: plan.comingSoon,
    comingLabel: page.comparisonComing,
    recommended: plan.recommended,
    brokerLine: page.brokerLine,
  }));
}

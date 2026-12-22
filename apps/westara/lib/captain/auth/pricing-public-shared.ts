/** Public pricing copy — help & static surfaces; aligned with PLAN_CATALOG limits. */

import { planMarketingHighlights } from "@/lib/billing/subscriptions-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";

/** Customer-facing plan bullets for help and marketing. */
export function publicPlanHighlights(planId: PlanId): string[] {
  return planMarketingHighlights(planId);
}

export const PUBLIC_PRICING_TITLE = "Plans that fit how you work";

export const PUBLIC_PRICING_SUBTITLE =
  "Start free. Upgrade when you need bank import with AI, chat help, or shared access with others.";

export type PublicPricingPlan = {
  id: string;
  label: string;
  priceLine: string;
  description: string;
  highlights: string[];
  notIncluded?: string;
};

export const PUBLIC_PRICING_PLANS: PublicPricingPlan[] = [
  {
    id: "saas_free",
    label: "Free",
    priceLine: "€0",
    description: "For you alone — explore portfolio and household budget.",
    highlights: publicPlanHighlights("saas_free"),
    notIncluded:
      "No invites, bank import with AI, or chat help — up to 25 investments.",
  },
  {
    id: "saas_pro",
    label: "Solo",
    priceLine: "€12.99/mo · €99/yr",
    description:
      "More investments, bank import with AI, and chat help — one person only — no invites.",
    highlights: publicPlanHighlights("saas_pro"),
  },
  {
    id: "saas_family",
    label: "Family",
    priceLine: "€17.99/mo · €139/yr",
    description:
      "Shared Home, budget, and actuals — invite others to share access, up to six people, unlimited investments.",
    highlights: publicPlanHighlights("saas_family"),
  },
];

export const PUBLIC_PRICING_FOOTNOTE =
  "Sovereign (private server) instances include full features — optional supporter donations only. Online upgrades are managed in your account.";

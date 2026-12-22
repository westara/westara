/** Client-safe household billing copy helpers — locale-neutral keys + plan highlights. */

import {
  isUnlimitedQuota,
  type PlanId,
  type QuotaKey,
} from "@captain/entitlements-shared/catalog-shared";
import { getPlanDefinition } from "@captain/entitlements-shared/plans-shared";

/**
 * Marketing-quality plan bullets — benefit-first, plain language.
 * Avoid internal jargon (symbols, mining feeds) and niche integrations.
 */
export type PlanHighlightKey =
  | "starterOverview"
  | "unlimitedSymbols"
  | "symbols"
  | "soloHousehold"
  | "members"
  | "aiInsights"
  | "familyInvites"
  | "budgetIntelligence"
  | "advancedReports"
  | "dataExport";

export type PlanHighlightParams = {
  count?: number;
};

export type PlanHighlightLine = {
  key: PlanHighlightKey;
  params?: PlanHighlightParams;
};

/** English defaults for ops, help, and public pricing (not i18n). */
const PLAN_HIGHLIGHT_EN: Record<
  PlanHighlightKey,
  string | ((params: PlanHighlightParams) => string)
> = {
  starterOverview: "Morning summary, portfolio & household budget",
  unlimitedSymbols: "Unlimited investments tracked",
  symbols: ({ count }) => `Up to ${count ?? 0} investments tracked`,
  soloHousehold: "One person — no invites",
  members: ({ count }) =>
    `Share Overview, budget, and actuals with up to ${count ?? 0} people`,
  aiInsights: "AI chat help on budget, Overview, and investments",
  familyInvites: ({ count }) =>
    count != null && count > 1
      ? `Shared access — invite people to Overview, budget, and actuals (up to ${count})`
      : "Shared access — invite people to Overview, budget, and actuals",
  budgetIntelligence: "Bank import & AI autopilot — less typing each month",
  advancedReports: "Year-end & performance reports",
  dataExport: "Export your data",
};

export function formatPlanHighlightEn(
  key: PlanHighlightKey,
  params?: PlanHighlightParams,
): string {
  const template = PLAN_HIGHLIGHT_EN[key];
  if (typeof template === "function") {
    return template(params ?? {});
  }
  return template;
}

/**
 * Benefit order is plan-aware for conversion:
 * Free — honest starter value · Solo — depth (bank + AI) · Family — sharing first.
 */
export function planHighlightKeys(planId: PlanId): PlanHighlightLine[] {
  const plan = getPlanDefinition(planId);
  const symbols = plan.quotas.max_symbols;
  const members = plan.quotas.max_household_members;

  if (planId === "saas_free") {
    return [
      { key: "starterOverview" },
      { key: "symbols", params: { count: symbols } },
      { key: "dataExport" },
    ];
  }

  if (planId === "saas_pro") {
    // Four strong bullets only — no weak "just you" padding.
    const lines: PlanHighlightLine[] = [
      isUnlimitedQuota(symbols)
        ? { key: "unlimitedSymbols" }
        : { key: "symbols", params: { count: symbols } },
    ];
    if (plan.features.budget_intelligence) {
      lines.push({ key: "budgetIntelligence" });
    }
    if (plan.features.ai_insights) {
      lines.push({ key: "aiInsights" });
    }
    if (plan.features.advanced_reports) {
      lines.push({ key: "advancedReports" });
    }
    return lines.slice(0, 4);
  }

  if (planId === "saas_family") {
    // Sharing first after capacity — Family's conversion story.
    const lines: PlanHighlightLine[] = [
      isUnlimitedQuota(symbols)
        ? { key: "unlimitedSymbols" }
        : { key: "symbols", params: { count: symbols } },
    ];
    if (plan.features.household_invites) {
      lines.push({
        key: "familyInvites",
        params: isUnlimitedQuota(members) ? undefined : { count: members },
      });
    }
    if (plan.features.budget_intelligence) {
      lines.push({ key: "budgetIntelligence" });
    }
    if (plan.features.ai_insights) {
      lines.push({ key: "aiInsights" });
    }
    if (plan.features.advanced_reports) {
      lines.push({ key: "advancedReports" });
    }
    return lines.slice(0, 5);
  }

  // Sovereign / other — full ladder, no niche integrations.
  const lines: PlanHighlightLine[] = [
    isUnlimitedQuota(symbols)
      ? { key: "unlimitedSymbols" }
      : { key: "symbols", params: { count: symbols } },
  ];
  if (plan.features.household_invites) {
    lines.push({
      key: "familyInvites",
      params:
        !isUnlimitedQuota(members) && members > 1
          ? { count: members }
          : undefined,
    });
  } else if (members === 1) {
    lines.push({ key: "soloHousehold" });
  } else if (!isUnlimitedQuota(members) && members > 1) {
    lines.push({ key: "members", params: { count: members } });
  }
  if (plan.features.budget_intelligence) {
    lines.push({ key: "budgetIntelligence" });
  }
  if (plan.features.ai_insights) {
    lines.push({ key: "aiInsights" });
  }
  if (plan.features.advanced_reports) {
    lines.push({ key: "advancedReports" });
  }
  if (plan.features.data_export) {
    lines.push({ key: "dataExport" });
  }
  return lines.slice(0, 5);
}

export function planMarketingHighlightLines(planId: PlanId): string[] {
  return planHighlightKeys(planId).map((item) =>
    formatPlanHighlightEn(item.key, item.params),
  );
}

export function householdQuotaMetricKey(key: string): QuotaKey | null {
  if (
    key === "max_household_members" ||
    key === "max_symbols" ||
    key === "max_watchlist_items" ||
    key === "max_ai_messages_month"
  ) {
    return key;
  }
  return null;
}

export function householdPlanLabelKey(
  planId: PlanId,
): "free" | "solo" | "family" | null {
  if (planId === "saas_free") return "free";
  if (planId === "saas_pro") return "solo";
  if (planId === "saas_family") return "family";
  return null;
}

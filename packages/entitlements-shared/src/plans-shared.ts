import type {
  BillingMode,
  FeatureFlags,
  PlanId,
  QuotaLimits,
} from "./catalog-shared";
import { familyAiMonthlyCatalogQuota, unlimitedQuota } from "./catalog-shared";

export type PlanDefinition = {
  id: PlanId;
  label: string;
  billingMode: BillingMode;
  features: FeatureFlags;
  quotas: QuotaLimits;
};

const ALL_FEATURES_TRUE: FeatureFlags = {
  ai_insights: true,
  ai_chat: true,
  advanced_reports: true,
  momentum_radar: true,
  priority_price_refresh: true,
  household_invites: true,
  budget_intelligence: true,
  bank_open_banking: true,
  data_export: true,
  household_contracts: true,
  two_factor: true,
  receivables: true,
  illiquid_assets: true,
};

const SOVEREIGN_FEATURES: FeatureFlags = {
  ...ALL_FEATURES_TRUE,
  illiquid_assets: false,
};

const UNLIMITED_QUOTAS: QuotaLimits = {
  max_symbols: unlimitedQuota(),
  max_household_members: unlimitedQuota(),
  max_watchlist_items: unlimitedQuota(),
  max_ai_messages_month: unlimitedQuota(),
};

export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  sovereign_full: {
    id: "sovereign_full",
    label: "Sovereign — Full",
    billingMode: "none",
    features: SOVEREIGN_FEATURES,
    quotas: UNLIMITED_QUOTAS,
  },
  sovereign_supporter: {
    id: "sovereign_supporter",
    label: "Sovereign — Supporter",
    billingMode: "donation",
    features: SOVEREIGN_FEATURES,
    quotas: UNLIMITED_QUOTAS,
  },
  saas_free: {
    id: "saas_free",
    label: "Free",
    billingMode: "subscription",
    features: {
      ai_insights: false,
      ai_chat: false,
      advanced_reports: false,
      momentum_radar: true,
      priority_price_refresh: false,
      household_invites: false,
      budget_intelligence: false,
      bank_open_banking: false,
      data_export: true,
      household_contracts: false,
      two_factor: true,
      receivables: true,
      illiquid_assets: false,
    },
    quotas: {
      max_symbols: 25,
      max_household_members: 1,
      max_watchlist_items: 10,
      max_ai_messages_month: 0,
    },
  },
  saas_pro: {
    id: "saas_pro",
    label: "Solo",
    billingMode: "subscription",
    features: {
      ai_insights: true,
      ai_chat: true,
      advanced_reports: true,
      momentum_radar: true,
      priority_price_refresh: true,
      household_invites: false,
      budget_intelligence: true,
      bank_open_banking: true,
      data_export: true,
      household_contracts: true,
      two_factor: true,
      receivables: true,
      illiquid_assets: true,
    },
    quotas: {
      max_symbols: 150,
      max_household_members: 1,
      max_watchlist_items: 50,
      max_ai_messages_month: 200,
    },
  },
  saas_family: {
    id: "saas_family",
    label: "Family",
    billingMode: "subscription",
    features: ALL_FEATURES_TRUE,
    quotas: {
      max_symbols: unlimitedQuota(),
      max_household_members: 6,
      max_watchlist_items: unlimitedQuota(),
      // Shared household pool — see FAMILY_AI_MONTHLY_POLICY.
      max_ai_messages_month: familyAiMonthlyCatalogQuota(),
    },
  },
};

export function getPlanDefinition(planId: PlanId): PlanDefinition {
  return PLAN_CATALOG[planId];
}

export function defaultPlanForDeploymentMode(
  mode: "sovereign" | "saas",
): PlanId {
  return mode === "sovereign" ? "sovereign_full" : "saas_free";
}

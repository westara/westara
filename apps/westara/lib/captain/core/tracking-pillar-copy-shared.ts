/** Maps tracking pillar ids → familyWealth copy keys for next-step hints. */

import type { FamilyWealthCopyKey } from "@/lib/captain/core/family-wealth-copy-keys";
import type {
  TrackingAccountsReason,
  TrackingPillarId,
} from "@/lib/captain/core/progress-shared";

export const TRACKING_PILLAR_HINT_KEYS: Record<
  TrackingPillarId,
  FamilyWealthCopyKey
> = {
  spending: "trackingPillarHintSpending",
  cash: "trackingPillarHintCash",
  actuals: "trackingPillarHintActuals",
  portfolio: "trackingPillarHintPortfolio",
  fleet: "trackingPillarHintFleet",
  "recent-activity": "trackingPillarHintRecentActivity",
};

export const TRACKING_PILLAR_CTA_KEYS: Record<
  TrackingPillarId,
  FamilyWealthCopyKey
> = {
  spending: "onboardingLogCta",
  cash: "onboardingCashCta",
  actuals: "trackingPillarCtaActuals",
  portfolio: "onboardingInvestCta",
  fleet: "trackingPillarCtaFleet",
  "recent-activity": "trackingPillarCtaRecentActivity",
};

export const TRACKING_ACCOUNTS_HINT_KEY =
  "trackingPillarHintAccounts" satisfies FamilyWealthCopyKey;

export const TRACKING_ACCOUNTS_CTA_KEY =
  "trackingPillarCtaAccounts" satisfies FamilyWealthCopyKey;

export const TRACKING_PORTFOLIO_ACCOUNT_HINT_KEY =
  "trackingPillarHintPortfolioAccount" satisfies FamilyWealthCopyKey;

export const TRACKING_PORTFOLIO_ACCOUNT_CTA_KEY =
  "trackingPillarCtaPortfolioAccount" satisfies FamilyWealthCopyKey;

export function trackingAccountsHintKey(
  reason: TrackingAccountsReason,
): FamilyWealthCopyKey {
  return reason === "portfolio"
    ? TRACKING_PORTFOLIO_ACCOUNT_HINT_KEY
    : TRACKING_ACCOUNTS_HINT_KEY;
}

export function trackingAccountsCtaKey(
  reason: TrackingAccountsReason,
): FamilyWealthCopyKey {
  return reason === "portfolio"
    ? TRACKING_PORTFOLIO_ACCOUNT_CTA_KEY
    : TRACKING_ACCOUNTS_CTA_KEY;
}

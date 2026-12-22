import { describe, expect, it } from "vitest";

import {
  buildHouseholdUsageUpgradeHref,
  buildPlanUpgradeRescuePanel,
  parseQuotaUsageFromMessage,
  planUpgradeClickShouldNavigate,
  planUpgradeRescueFromApiError,
  resolvePlanUpgradeFrictionKind,
} from "@/lib/billing/plan-upgrade-rescue-shared";

describe("planUpgradeClickShouldNavigate", () => {
  it("takes a plain left click", () => {
    expect(planUpgradeClickShouldNavigate({})).toBe(true);
    expect(planUpgradeClickShouldNavigate({ button: 0 })).toBe(true);
  });

  it("leaves modified or non-primary clicks to the browser", () => {
    expect(planUpgradeClickShouldNavigate({ metaKey: true })).toBe(false);
    expect(planUpgradeClickShouldNavigate({ ctrlKey: true })).toBe(false);
    expect(planUpgradeClickShouldNavigate({ button: 1 })).toBe(false);
  });
});

describe("buildHouseholdUsageUpgradeHref", () => {
  it("deep-links Solo with grok_hub attribution", () => {
    expect(buildHouseholdUsageUpgradeHref("saas_pro", "grok_hub")).toBe(
      "/settings/billing?plan=solo&source=grok_hub",
    );
  });

  it("deep-links Family with partner_nudge attribution", () => {
    expect(
      buildHouseholdUsageUpgradeHref("saas_family", "partner_nudge"),
    ).toContain("plan=family");
    expect(
      buildHouseholdUsageUpgradeHref("saas_family", "partner_nudge"),
    ).toContain("source=partner_nudge");
  });

  it("attaches GTM offer + utm when provided", () => {
    const href = buildHouseholdUsageUpgradeHref("saas_pro", "quota_symbols", {
      offerSlug: "solo_default",
      utmCampaign: "rescue_q3",
    });
    expect(href).toContain("offer=solo_default");
    expect(href).toContain("utm_campaign=rescue_q3");
  });
});

describe("planUpgradeRescueFromApiError", () => {
  it("maps watchlist quota errors", () => {
    const panel = planUpgradeRescueFromApiError({
      error: "Plan limit reached for max_watchlist_items (10/10)",
      code: "QUOTA_EXCEEDED",
      quota: "max_watchlist_items",
    });
    expect(panel?.kind).toBe("quota_watchlist");
    expect(panel?.upgradeHref).toContain("source=quota_watchlist");
  });

  it("maps budget intelligence feature lock", () => {
    const panel = planUpgradeRescueFromApiError({
      error: "Feature not available on your plan: budget_intelligence",
      code: "FEATURE_LOCKED",
      feature: "budget_intelligence",
    });
    expect(panel?.kind).toBe("budget_intelligence");
    expect(panel?.upgradeHref).toContain("plan=solo");
  });

  it("maps Open Banking feature lock separately from budget AI", () => {
    const panel = planUpgradeRescueFromApiError({
      error: "Feature not available on your plan: bank_open_banking",
      code: "FEATURE_LOCKED",
      feature: "bank_open_banking",
    });
    expect(panel?.kind).toBe("bank_open_banking");
    expect(panel?.source).toBe("setup_open_banking");
  });
});

describe("resolvePlanUpgradeFrictionKind", () => {
  it("parses symbol quota from message fallback", () => {
    expect(
      resolvePlanUpgradeFrictionKind({
        error: "Plan limit reached for max_symbols (25/25)",
        code: "QUOTA_EXCEEDED",
      }),
    ).toBe("quota_symbols");
  });
});

describe("parseQuotaUsageFromMessage", () => {
  it("extracts used and limit from entitlement message", () => {
    expect(
      parseQuotaUsageFromMessage("Plan limit reached for max_symbols (25/25)"),
    ).toEqual({ used: 25, limit: 25 });
  });
});

describe("buildPlanUpgradeRescuePanel", () => {
  it("includes usage in panel", () => {
    const panel = buildPlanUpgradeRescuePanel({
      kind: "quota_symbols",
      used: 25,
      limit: 25,
    });
    expect(panel.used).toBe(25);
    expect(panel.limit).toBe(25);
    expect(panel.source).toBe("quota_symbols");
  });

  it("keeps an explicit checkout source", () => {
    const panel = buildPlanUpgradeRescuePanel({
      kind: "budget_intelligence",
      highlightPlan: "saas_pro",
      source: "setup_open_banking",
    });
    expect(panel.source).toBe("setup_open_banking");
    expect(panel.upgradeHref).toBe(
      "/settings/billing?plan=solo&source=setup_open_banking",
    );
  });
});

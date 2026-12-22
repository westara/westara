import { describe, expect, it } from "vitest";

import {
  formatPlanHighlightEn,
  householdPlanLabelKey,
  householdQuotaMetricKey,
  planHighlightKeys,
  planMarketingHighlightLines,
} from "@/lib/household/household-billing-copy-shared";

describe("planHighlightKeys", () => {
  it("sells Free as a calm starter, not jargon quotas", () => {
    const keys = planHighlightKeys("saas_free").map((item) => item.key);
    expect(keys).toEqual(["starterOverview", "symbols", "dataExport"]);
    expect(keys).not.toContain("braiinsIntegration");
    expect(planMarketingHighlightLines("saas_free")).toEqual([
      "Morning summary, portfolio & household budget",
      "Up to 25 investments tracked",
      "Export your data",
    ]);
  });

  it("promotes Solo depth: investments, bank AI, chat, reports", () => {
    const keys = planHighlightKeys("saas_pro").map((item) => item.key);
    expect(keys).toEqual([
      "symbols",
      "budgetIntelligence",
      "aiInsights",
      "advancedReports",
    ]);
    expect(keys).not.toContain("braiinsIntegration");
    expect(keys).not.toContain("soloHousehold");
    expect(planMarketingHighlightLines("saas_pro")).toEqual([
      "Up to 150 investments tracked",
      "Bank import & AI autopilot — less typing each month",
      "AI chat help on budget, Overview, and investments",
      "Year-end & performance reports",
    ]);
  });

  it("leads Family with unlimited investments and invite-to-share", () => {
    const keys = planHighlightKeys("saas_family").map((item) => item.key);
    expect(keys).toEqual([
      "unlimitedSymbols",
      "familyInvites",
      "budgetIntelligence",
      "aiInsights",
      "advancedReports",
    ]);
    expect(keys).not.toContain("braiinsIntegration");
    expect(planMarketingHighlightLines("saas_family")[1]).toBe(
      "Shared access — invite people to Overview, budget, and actuals (up to 6)",
    );
  });
});

describe("formatPlanHighlightEn", () => {
  it("formats count-based lines for customers", () => {
    expect(formatPlanHighlightEn("symbols", { count: 150 })).toBe(
      "Up to 150 investments tracked",
    );
    expect(formatPlanHighlightEn("familyInvites", { count: 6 })).toBe(
      "Shared access — invite people to Overview, budget, and actuals (up to 6)",
    );
  });
});

describe("householdPlanLabelKey", () => {
  it("maps SaaS plan ids to label keys", () => {
    expect(householdPlanLabelKey("saas_free")).toBe("free");
    expect(householdPlanLabelKey("saas_pro")).toBe("solo");
    expect(householdPlanLabelKey("saas_family")).toBe("family");
    expect(householdPlanLabelKey("sovereign_full")).toBeNull();
  });
});

describe("householdQuotaMetricKey", () => {
  it("accepts known quota metric keys only", () => {
    expect(householdQuotaMetricKey("max_symbols")).toBe("max_symbols");
    expect(householdQuotaMetricKey("unknown")).toBeNull();
  });
});

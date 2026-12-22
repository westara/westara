import { describe, expect, it } from "vitest";

import {
  formatPricingComparisonCell,
  getPricingComparisonCell,
  MARKETING_SAAS_PLAN_IDS,
  PRICING_COMPARISON_ROW_IDS,
  pricingComparisonCellVisual,
  sortPricingComparisonRowIds,
} from "@/lib/captain/auth/pricing-marketing-shared";

const labels = {
  unlimited: "Unlimited",
  solo: "Solo",
  members: (count: number) => `Up to ${count}`,
  aiMessages: (count: number) => `${count} / month`,
  included: "Yes",
  notIncluded: "No",
};

describe("getPricingComparisonCell", () => {
  it("covers every marketing plan and comparison row", () => {
    for (const planId of MARKETING_SAAS_PLAN_IDS) {
      for (const rowId of PRICING_COMPARISON_ROW_IDS) {
        expect(getPricingComparisonCell(planId, rowId)).toBeDefined();
      }
    }
  });

  it("free tier blocks partner invites and budget intelligence", () => {
    expect(getPricingComparisonCell("saas_free", "household_invites")).toEqual({
      kind: "feature",
      enabled: false,
    });
    expect(
      getPricingComparisonCell("saas_free", "budget_intelligence"),
    ).toEqual({
      kind: "feature",
      enabled: false,
    });
  });

  it("pro enables AI and budget intelligence but not partner invites", () => {
    expect(
      getPricingComparisonCell("saas_pro", "max_ai_messages_month"),
    ).toEqual({
      kind: "quota",
      value: 200,
    });
    expect(getPricingComparisonCell("saas_pro", "household_invites")).toEqual({
      kind: "feature",
      enabled: false,
    });
  });

  it("shows the investment caps row from plan data (canon v1.4.1: 25 / 150 / unlimited)", () => {
    expect(PRICING_COMPARISON_ROW_IDS).toContain("max_symbols");
    expect(getPricingComparisonCell("saas_free", "max_symbols")).toEqual({
      kind: "quota",
      value: 25,
    });
    expect(getPricingComparisonCell("saas_pro", "max_symbols")).toEqual({
      kind: "quota",
      value: 150,
    });
  });

  it("orders comparison rows paid wedge first, then scale", () => {
    const sorted = sortPricingComparisonRowIds();
    expect(sorted).toEqual([
      "bank_open_banking",
      "budget_intelligence",
      "max_ai_messages_month",
      "max_symbols",
      "max_household_members",
      "household_invites",
      "two_factor",
    ]);
  });

  it("shows 2FA (authenticator app) as included on every SaaS plan", () => {
    for (const planId of ["saas_free", "saas_pro", "saas_family"] as const) {
      expect(getPricingComparisonCell(planId, "two_factor"), planId).toEqual({
        kind: "feature",
        enabled: true,
      });
    }
  });

  it("marks feature cells as included, excluded, coming, or limited", () => {
    expect(
      pricingComparisonCellVisual(
        "bank_open_banking",
        getPricingComparisonCell("saas_pro", "bank_open_banking"),
      ),
    ).toBe("limited");
    expect(
      pricingComparisonCellVisual(
        "bank_open_banking",
        getPricingComparisonCell("saas_free", "bank_open_banking"),
      ),
    ).toBe("excluded");
    expect(
      pricingComparisonCellVisual(
        "budget_intelligence",
        getPricingComparisonCell("saas_pro", "budget_intelligence"),
      ),
    ).toBe("included");
    expect(
      pricingComparisonCellVisual(
        "household_invites",
        getPricingComparisonCell("saas_pro", "household_invites"),
      ),
    ).toBe("excluded");
    expect(
      pricingComparisonCellVisual(
        "max_household_members",
        getPricingComparisonCell("saas_pro", "max_household_members"),
      ),
    ).toBe("quota");
    expect(
      pricingComparisonCellVisual(
        "max_ai_messages_month",
        getPricingComparisonCell("saas_free", "max_ai_messages_month"),
      ),
    ).toBe("excluded");
  });

  it("formats AI message quotas and live bank as the paid wedge", () => {
    expect(
      formatPricingComparisonCell(
        "max_ai_messages_month",
        getPricingComparisonCell("saas_free", "max_ai_messages_month"),
        labels,
      ),
    ).toBe("No");
    expect(
      formatPricingComparisonCell(
        "max_ai_messages_month",
        getPricingComparisonCell("saas_pro", "max_ai_messages_month"),
        labels,
      ),
    ).toBe("200 / month");
    expect(getPricingComparisonCell("saas_free", "bank_open_banking")).toEqual({
      kind: "feature",
      enabled: false,
    });
    expect(getPricingComparisonCell("saas_pro", "bank_open_banking")).toEqual({
      kind: "feature",
      enabled: true,
    });
  });

  it("family enables partner invites for up to six people", () => {
    expect(
      getPricingComparisonCell("saas_family", "household_invites"),
    ).toEqual({
      kind: "feature",
      enabled: true,
    });
    expect(
      formatPricingComparisonCell(
        "max_household_members",
        getPricingComparisonCell("saas_family", "max_household_members"),
        labels,
      ),
    ).toBe("Up to 6");
  });
});

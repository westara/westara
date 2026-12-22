import { describe, expect, it } from "vitest";

import { classifyStockIntelligenceApiError } from "@/lib/captain/ai/stock-intelligence-client-shared";

describe("classifyStockIntelligenceApiError", () => {
  it("prefers structured errorKind", () => {
    expect(
      classifyStockIntelligenceApiError({
        error: "whatever",
        errorKind: "no_credits",
      }),
    ).toBe("no_credits");
  });

  it("maps entitlement FEATURE_LOCKED to plan_locked", () => {
    expect(
      classifyStockIntelligenceApiError({
        error: "Feature not available on your plan: budget_intelligence",
        code: "FEATURE_LOCKED",
        feature: "budget_intelligence",
      }),
    ).toBe("plan_locked");
  });

  it("maps no-key message heuristics", () => {
    expect(
      classifyStockIntelligenceApiError({
        error: "No xAI API key configured. Add one under Integrations.",
      }),
    ).toBe("no_key");
  });
});

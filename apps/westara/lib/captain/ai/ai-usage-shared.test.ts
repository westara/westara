import { describe, expect, it } from "vitest";

import { estimateAiUsageCredits } from "@/lib/captain/ai/ai-usage-shared";

describe("estimateAiUsageCredits", () => {
  it("weights heavy stock intelligence highest", () => {
    expect(estimateAiUsageCredits("stock_intelligence", "grok-4-heavy")).toBe(
      5,
    );
  });

  it("weights budget intelligence above chat", () => {
    expect(estimateAiUsageCredits("budget_intelligence", "grok-4.3")).toBe(2);
    expect(estimateAiUsageCredits("chat", "grok-4.20-non-reasoning")).toBe(1);
  });

  it("weights bank csv between chat and budget", () => {
    expect(estimateAiUsageCredits("bank_csv", "grok-4.20-reasoning")).toBe(3);
  });

  it("weights cluster rule suggestions as light budget tasks", () => {
    expect(
      estimateAiUsageCredits("budget_rules_suggest", "grok-4.20-reasoning"),
    ).toBe(1);
  });
});

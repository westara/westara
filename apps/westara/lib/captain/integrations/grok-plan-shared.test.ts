import { describe, expect, it } from "vitest";

import {
  isGrokIncludedPlan,
  isSaasGrokIncludedPlan,
  labelForGrokPlanInclusion,
} from "@/lib/captain/integrations/grok-plan-shared";

describe("grok plan helpers", () => {
  it("marks SaaS paid plans as included", () => {
    expect(isSaasGrokIncludedPlan("saas_pro")).toBe(true);
    expect(isSaasGrokIncludedPlan("saas_family")).toBe(true);
    expect(isSaasGrokIncludedPlan("saas_free")).toBe(false);
    expect(isSaasGrokIncludedPlan("saas_free", "trial")).toBe(true);
  });

  it("includes sovereign plans in broader helper", () => {
    expect(isGrokIncludedPlan("sovereign_full")).toBe(true);
    expect(isGrokIncludedPlan("saas_free")).toBe(false);
  });

  it("labels plan inclusion for UI badges", () => {
    expect(labelForGrokPlanInclusion("saas_pro", false)).toContain("Included");
    expect(labelForGrokPlanInclusion("saas_pro", true)).toBe("Your API key");
    expect(labelForGrokPlanInclusion("saas_free", false)).toContain("Free");
    expect(labelForGrokPlanInclusion("saas_free", false, "trial")).toContain(
      "Included",
    );
  });
});

import { describe, expect, it } from "vitest";

import { resolveOnboardingPlanBadge } from "@/lib/onboarding/onboarding-plan-shared";

describe("resolveOnboardingPlanBadge", () => {
  it("maps SaaS and sovereign plan ids", () => {
    expect(resolveOnboardingPlanBadge("saas_free")).toBe("free");
    expect(resolveOnboardingPlanBadge("saas_pro")).toBe("solo");
    expect(resolveOnboardingPlanBadge("saas_family")).toBe("family");
    expect(resolveOnboardingPlanBadge("sovereign_full")).toBe("sovereign");
    expect(resolveOnboardingPlanBadge(null)).toBe("free");
  });
});

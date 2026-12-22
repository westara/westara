import { describe, expect, it } from "vitest";

import {
  applyPlanLabelToFamilyEyebrow,
  applyTrialToPlanEyebrow,
} from "@/lib/captain/core/page-plan-eyebrow-shared";

describe("applyPlanLabelToFamilyEyebrow", () => {
  it("replaces a Family-only kicker with the live plan", () => {
    expect(applyPlanLabelToFamilyEyebrow("Family", "Solo")).toBe("Solo");
    expect(applyPlanLabelToFamilyEyebrow("Familie", "Solo")).toBe("Solo");
    expect(applyPlanLabelToFamilyEyebrow("Familie", "Familie")).toBe("Familie");
  });

  it("keeps the domain suffix after the mid-dot", () => {
    expect(applyPlanLabelToFamilyEyebrow("Family · Portfolio", "Solo")).toBe(
      "Solo · Portfolio",
    );
    expect(applyPlanLabelToFamilyEyebrow("Familie · Plan", "Solo")).toBe(
      "Solo · Plan",
    );
    expect(applyPlanLabelToFamilyEyebrow("Familie · Berichte", "Familie")).toBe(
      "Familie · Berichte",
    );
  });

  it("leaves non-family eyebrows unchanged", () => {
    expect(applyPlanLabelToFamilyEyebrow("Portfolio", "Solo")).toBe(
      "Portfolio",
    );
    expect(applyPlanLabelToFamilyEyebrow("Daten", "Solo")).toBe("Daten");
    expect(applyPlanLabelToFamilyEyebrow("Account", "Familie")).toBe("Account");
  });

  it("covers other locale family leads", () => {
    expect(applyPlanLabelToFamilyEyebrow("Gezin", "Solo")).toBe("Solo");
    expect(applyPlanLabelToFamilyEyebrow("Famille · Portfolio", "Solo")).toBe(
      "Solo · Portfolio",
    );
  });

  it("keeps a trial plan label as the family lead", () => {
    expect(applyPlanLabelToFamilyEyebrow("Family", "Solo Trial")).toBe(
      "Solo Trial",
    );
    expect(
      applyPlanLabelToFamilyEyebrow("Family · Portfolio", "Solo Trial"),
    ).toBe("Solo Trial · Portfolio");
    expect(applyPlanLabelToFamilyEyebrow("Familie · Plan", "Solo-Test")).toBe(
      "Solo-Test · Plan",
    );
  });
});

describe("applyTrialToPlanEyebrow", () => {
  it("appends trial wording while signup trial is live", () => {
    expect(applyTrialToPlanEyebrow("Solo", "{plan} Trial", true)).toBe(
      "Solo Trial",
    );
    expect(applyTrialToPlanEyebrow("Solo", "{plan}-Test", true)).toBe(
      "Solo-Test",
    );
    expect(applyTrialToPlanEyebrow("Solo", "Prueba {plan}", true)).toBe(
      "Prueba Solo",
    );
  });

  it("leaves paid and free plan labels unchanged", () => {
    expect(applyTrialToPlanEyebrow("Solo", "{plan} Trial", false)).toBe("Solo");
    expect(applyTrialToPlanEyebrow("Familie", "{plan}-Test", false)).toBe(
      "Familie",
    );
    expect(applyTrialToPlanEyebrow("Free", "{plan} Trial", false)).toBe("Free");
  });
});

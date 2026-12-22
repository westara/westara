import { describe, expect, it } from "vitest";

import { buildOnboardingSeedPlan } from "@/lib/onboarding/onboarding-seed-plan-shared";
import { STARTER_ACCOUNT_SHELLS } from "@/lib/onboarding/starter-accounts-shared";

describe("buildOnboardingSeedPlan", () => {
  it("defaults to no starter shells", () => {
    const plan = buildOnboardingSeedPlan({
      captainFocus: "unified",
      portfolioChoice: "fresh",
    });
    expect(plan.starterShells).toBe("off");
    expect(plan.matchFocus).toBe(true);
    expect(plan.starterSeedIds).toEqual([]);
    expect(plan.portfolioChoice).toBe("fresh");
    expect(plan.intent).toBe("empty_start");
  });

  it("coerces legacy demo portfolio choice to fresh", () => {
    const plan = buildOnboardingSeedPlan({
      captainFocus: "unified",
      portfolioChoice: "demo",
    });
    expect(plan.portfolioChoice).toBe("fresh");
    expect(plan.intent).toBe("empty_start");
  });

  it("maps import choice to import_first intent", () => {
    const plan = buildOnboardingSeedPlan({
      captainFocus: "portfolio",
      portfolioChoice: "import",
      baseCurrency: "EUR",
      locale: "de",
    });
    expect(plan.intent).toBe("import_first");
    expect(plan.portfolioChoice).toBe("import");
    expect(plan.nativeCurrency).toBe("EUR");
    expect(plan.locale).toBe("de");
  });

  it("applies the role pack for unified focus", () => {
    const plan = buildOnboardingSeedPlan({
      captainFocus: "unified",
      portfolioChoice: "fresh",
      starterShells: "role_pack",
      matchFocus: true,
    });
    expect(plan.starterSeedIds).toEqual(
      STARTER_ACCOUNT_SHELLS.map((row) => row.seedId),
    );
  });

  it("keeps only cash shells for household + match-focus", () => {
    const plan = buildOnboardingSeedPlan({
      captainFocus: "household",
      portfolioChoice: "fresh",
      starterShells: "minimal",
      matchFocus: true,
    });
    expect(plan.starterSeedIds).toEqual(["giro"]);
  });
});

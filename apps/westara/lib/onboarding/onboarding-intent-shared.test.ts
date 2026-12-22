import { describe, expect, it } from "vitest";

import {
  coercePortfolioChoice,
  portfolioOptionMeta,
  resolveDefaultPortfolioChoice,
  resolveOnboardingIntent,
  resolvePortfolioOptionOrder,
} from "@/lib/onboarding/onboarding-intent-shared";

describe("onboarding-intent-shared", () => {
  it("orders import then fresh (no demo)", () => {
    expect(resolvePortfolioOptionOrder("portfolio")).toEqual([
      "import",
      "fresh",
    ]);
    expect(resolveDefaultPortfolioChoice("portfolio")).toBe("fresh");
    expect(portfolioOptionMeta("portfolio", "import").recommended).toBe(true);
    expect(portfolioOptionMeta("portfolio", "fresh")).toEqual({
      recommended: false,
      caution: true,
    });

    expect(resolvePortfolioOptionOrder("unified")).toEqual(["import", "fresh"]);
    expect(resolveDefaultPortfolioChoice("unified")).toBe("fresh");
  });

  it("resolves intent without sample activation", () => {
    expect(resolveOnboardingIntent("household", "fresh")).toBe("empty_start");
    expect(resolveOnboardingIntent("portfolio", "import")).toBe("import_first");
  });

  it("coerces legacy demo choice to fresh", () => {
    expect(coercePortfolioChoice("demo")).toBe("fresh");
    expect(coercePortfolioChoice("import")).toBe("import");
    expect(coercePortfolioChoice("fresh")).toBe("fresh");
  });
});

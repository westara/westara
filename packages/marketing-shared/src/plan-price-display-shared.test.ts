import { describe, expect, it } from "vitest";

import { splitPlanPriceLine } from "./plan-price-display-shared";

describe("splitPlanPriceLine", () => {
  it("splits EN monthly + yearly VAT line", () => {
    expect(splitPlanPriceLine("€12.99/mo · €99/yr")).toEqual({
      hero: "€12.99",
      caption: "/mo · €99/yr",
    });
  });

  it("splits DE monthly + yearly MwSt line", () => {
    expect(splitPlanPriceLine("12,99 €/Mon. · 99 €/Jahr")).toEqual({
      hero: "12,99 €",
      caption: "/Mon. · 99 €/Jahr",
    });
  });

  it("keeps Free as a single hero", () => {
    expect(splitPlanPriceLine("0 €")).toEqual({ hero: "0 €", caption: null });
    expect(splitPlanPriceLine("€0")).toEqual({ hero: "€0", caption: null });
  });

  it("splits a monthly-only GTM seed", () => {
    expect(splitPlanPriceLine("€17.99/mo")).toEqual({
      hero: "€17.99",
      caption: "/mo",
    });
  });

  it("returns empty hero for blank input", () => {
    expect(splitPlanPriceLine("")).toEqual({ hero: "", caption: null });
    expect(splitPlanPriceLine(null)).toEqual({ hero: "", caption: null });
  });
});

import { describe, expect, it } from "vitest";

import { resolveSaasPlanCardPriceLabel } from "./plan-card-price-shared";

describe("resolveSaasPlanCardPriceLabel", () => {
  it("prefers locale marketing copy over English snapshot seed", () => {
    expect(
      resolveSaasPlanCardPriceLabel(
        "12,99 €/Mon. · 99 €/Jahr",
        "€12.99/mo · €99/yr",
      ),
    ).toBe("12,99 €/Mon. · 99 €/Jahr");
  });

  it("falls back to snapshot when marketing is empty", () => {
    expect(resolveSaasPlanCardPriceLabel("", "€12.99/mo · €99/yr")).toBe(
      "€12.99/mo · €99/yr",
    );
  });

  it("ignores generic snapshot labels", () => {
    expect(resolveSaasPlanCardPriceLabel("", "Solo")).toBe("");
    expect(resolveSaasPlanCardPriceLabel("€0", "Free forever")).toBe("€0");
  });
});

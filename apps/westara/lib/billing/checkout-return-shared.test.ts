import { describe, expect, it } from "vitest";

import { stripCheckoutResultQuery } from "@/lib/billing/checkout-return-shared";

describe("stripCheckoutResultQuery", () => {
  it("removes subscription flag and keeps tab", () => {
    expect(
      stripCheckoutResultQuery(
        "https://app.example/settings/billing?subscription=success",
        "subscription",
      ),
    ).toBe("/settings/billing");
  });

  it("returns null when flag is absent", () => {
    expect(
      stripCheckoutResultQuery(
        "https://app.example/settings/billing",
        "subscription",
      ),
    ).toBeNull();
  });

  it("strips donation success flag", () => {
    expect(
      stripCheckoutResultQuery(
        "https://app.example/settings/support?donation=canceled",
        "donation",
      ),
    ).toBe("/settings/support");
  });
});

import { describe, expect, it } from "vitest";

import { stripCheckoutResultQuery } from "./checkout-return-shared";

describe("stripCheckoutResultQuery", () => {
  it("removes one-shot result flags and keeps other params", () => {
    expect(
      stripCheckoutResultQuery(
        "/settings/billing?subscription=success",
        "subscription",
      ),
    ).toBe("/settings/billing");
  });

  it("returns null when the flag is absent", () => {
    expect(
      stripCheckoutResultQuery("/settings/billing", "subscription"),
    ).toBeNull();
  });

  it("supports donation and btcpay flags", () => {
    expect(
      stripCheckoutResultQuery("/settings/household?donation=1", "donation"),
    ).toBe("/settings/household");
    expect(
      stripCheckoutResultQuery("/settings/household?btcpay=ok&x=1", "btcpay"),
    ).toBe("/settings/household?x=1");
  });
});

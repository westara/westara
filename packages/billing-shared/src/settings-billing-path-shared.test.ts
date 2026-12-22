import { describe, expect, it } from "vitest";

import {
  buildSettingsBillingBitcoinHref,
  buildSettingsBillingBitcoinLoginHref,
  buildSettingsBillingHref,
  parseSettingsBillingBitcoinInvoice,
  SETTINGS_BILLING_BITCOIN_PATH,
  SETTINGS_BILLING_PATH,
} from "./settings-billing-path-shared";

describe("buildSettingsBillingHref", () => {
  it("returns bare path without query", () => {
    expect(buildSettingsBillingHref()).toBe(SETTINGS_BILLING_PATH);
    expect(buildSettingsBillingHref({})).toBe(SETTINGS_BILLING_PATH);
  });

  it("omits empty values and never sets tab=usage", () => {
    expect(
      buildSettingsBillingHref({
        plan: "solo",
        source: "profile",
        offer: "  ",
        tab: null,
      }),
    ).toBe("/settings/billing?plan=solo&source=profile");
  });
});

describe("Bitcoin pay path", () => {
  it("builds an invoice query and parses it back", () => {
    expect(buildSettingsBillingBitcoinHref("")).toBe(
      SETTINGS_BILLING_BITCOIN_PATH,
    );
    expect(buildSettingsBillingBitcoinHref(" inv_1 ")).toBe(
      "/settings/billing/bitcoin?invoice=inv_1",
    );
    expect(parseSettingsBillingBitcoinInvoice("?invoice=inv_1")).toBe("inv_1");
    expect(parseSettingsBillingBitcoinInvoice("invoice=inv_1")).toBe("inv_1");
    expect(
      parseSettingsBillingBitcoinInvoice(new URLSearchParams("invoice=inv_1")),
    ).toBe("inv_1");
    expect(parseSettingsBillingBitcoinInvoice("")).toBe(null);
    expect(parseSettingsBillingBitcoinInvoice(null)).toBe(null);
  });

  it("preserves the invoice on the login return URL", () => {
    expect(buildSettingsBillingBitcoinLoginHref("inv_1")).toBe(
      "/login?callbackUrl=%2Fsettings%2Fbilling%2Fbitcoin%3Finvoice%3Dinv_1",
    );
  });
});

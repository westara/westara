import { describe, expect, it } from "vitest";

import {
  SAAS_PRICE_TAX_BEHAVIOR,
  saasCheckoutTaxParams,
} from "@/lib/billing/checkout-tax-shared";

describe("saasCheckoutTaxParams", () => {
  it("keeps the billing address and leaves Stripe Tax off under §19 UStG", () => {
    expect(SAAS_PRICE_TAX_BEHAVIOR).toBe("unspecified");
    expect(saasCheckoutTaxParams()).toEqual({
      automatic_tax: { enabled: false },
      billing_address_collection: "required",
      tax_id_collection: { enabled: false },
      customer_update: { address: "auto", name: "auto" },
    });
  });
});

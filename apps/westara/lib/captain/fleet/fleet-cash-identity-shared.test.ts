import { describe, expect, it } from "vitest";

import {
  cashAccountLabel,
  cashAccountLine,
  cashCurrencyCode,
} from "@/lib/captain/fleet/fleet-cash-identity-shared";

describe("cashCurrencyCode", () => {
  it("prefers the holding currency", () => {
    expect(cashCurrencyCode({ currency: "eur", symbol: "CASH" })).toBe("EUR");
  });

  it("falls back to a 3-letter symbol", () => {
    expect(cashCurrencyCode({ currency: null, symbol: "usd" })).toBe("USD");
  });
});

describe("cashAccountLine", () => {
  it("uses the account name when the instrument is just the currency", () => {
    expect(
      cashAccountLine({
        accountName: "VR Bank Cash",
        name: "EUR",
        currency: "EUR",
      }),
    ).toBe("VR Bank Cash");
  });

  it("keeps a distinct instrument label", () => {
    expect(
      cashAccountLine({
        accountName: "USD",
        name: "test",
        currency: "USD",
      }),
    ).toBe("USD · test");
  });
});

describe("cashAccountLabel", () => {
  it("falls back to the currency code", () => {
    expect(cashAccountLabel({ currency: "EUR" })).toBe("EUR");
  });
});

import { describe, expect, it } from "vitest";

import {
  type HoldingCurrencyEvent,
  listingCurrencyHint,
  openLotTradeCurrency,
  resolveHoldingCurrency,
  shouldCheckHoldingCurrencyHeal,
} from "@/lib/captain/fleet/holdings-currency-shared";

function ev(
  partial: Partial<HoldingCurrencyEvent> &
    Pick<HoldingCurrencyEvent, "transactionType" | "quantity">,
): HoldingCurrencyEvent {
  return {
    currency: "EUR",
    transactionDate: "2024-01-01",
    ...partial,
  };
}

describe("listingCurrencyHint", () => {
  it("returns EUR for Xetra / Yahoo EU suffixes", () => {
    expect(listingCurrencyHint("MSF.DE", "us_equity")).toBe("EUR");
    expect(listingCurrencyHint("XETR:MSF", "us_equity")).toBe("EUR");
    expect(listingCurrencyHint("QCI.F", "us_equity")).toBe("EUR");
  });

  it("returns USD for bare US listings", () => {
    expect(listingCurrencyHint("MSFT", "us_equity")).toBe("USD");
    expect(listingCurrencyHint("QCOM", "us_equity")).toBe("USD");
  });

  it("never invents USD for cash or bitcoin", () => {
    expect(listingCurrencyHint(null, "cash")).toBeNull();
    expect(listingCurrencyHint("", "cash")).toBeNull();
    expect(listingCurrencyHint("EUR", "cash")).toBeNull();
    expect(listingCurrencyHint("BTC", "bitcoin")).toBeNull();
  });

  it("does not invent USD for bare empty equity ticker", () => {
    expect(listingCurrencyHint(null, "us_equity")).toBeNull();
    expect(listingCurrencyHint("", "us_equity")).toBeNull();
  });

  it("defaults EU class without ticker to EUR", () => {
    expect(listingCurrencyHint(null, "eu_equity")).toBe("EUR");
  });
});

describe("openLotTradeCurrency", () => {
  it("returns EUR for open EUR buys", () => {
    expect(
      openLotTradeCurrency([
        ev({
          transactionType: "buy",
          quantity: 10,
          currency: "EUR",
          transactionDate: "2024-06-01",
        }),
      ]),
    ).toBe("EUR");
  });

  it("returns USD when remaining open lot is USD after partial sell", () => {
    expect(
      openLotTradeCurrency([
        ev({
          transactionType: "buy",
          quantity: 10,
          currency: "USD",
          transactionDate: "2024-01-01",
        }),
        ev({
          transactionType: "buy",
          quantity: 5,
          currency: "EUR",
          transactionDate: "2024-02-01",
        }),
        ev({
          transactionType: "sell",
          quantity: 5,
          currency: "EUR",
          transactionDate: "2024-03-01",
        }),
      ]),
    ).toBe("USD");
  });

  it("prefers majority remaining currency by quantity", () => {
    expect(
      openLotTradeCurrency([
        ev({
          transactionType: "buy",
          quantity: 2,
          currency: "USD",
          transactionDate: "2024-01-01",
        }),
        ev({
          transactionType: "buy",
          quantity: 8,
          currency: "EUR",
          transactionDate: "2024-02-01",
        }),
      ]),
    ).toBe("EUR");
  });

  it("opening_balance replaces prior lots", () => {
    expect(
      openLotTradeCurrency([
        ev({
          transactionType: "buy",
          quantity: 10,
          currency: "USD",
          transactionDate: "2024-01-01",
        }),
        ev({
          transactionType: "opening_balance",
          quantity: 3,
          currency: "EUR",
          transactionDate: "2024-06-01",
        }),
      ]),
    ).toBe("EUR");
  });

  it("returns null when open lots have no currency", () => {
    expect(
      openLotTradeCurrency([
        ev({
          transactionType: "buy",
          quantity: 10,
          currency: null,
          transactionDate: "2024-01-01",
        }),
      ]),
    ).toBeNull();
  });
});

describe("resolveHoldingCurrency", () => {
  it("prefers metadata over lots and listing", () => {
    expect(
      resolveHoldingCurrency({
        metadataCurrency: "CAD",
        events: [
          ev({
            transactionType: "buy",
            quantity: 5,
            currency: "EUR",
          }),
        ],
        pricingTicker: "MSF.DE",
        assetClass: "us_equity",
        existingCurrency: "USD",
      }),
    ).toBe("CAD");
  });

  it("uses open-lot EUR even when existing is sticky USD (MSFT Xetra case)", () => {
    expect(
      resolveHoldingCurrency({
        events: [
          ev({
            transactionType: "buy",
            quantity: 20,
            currency: "EUR",
            transactionDate: "2025-01-15",
          }),
        ],
        pricingTicker: "MSF.DE",
        assetClass: "us_equity",
        existingCurrency: "USD",
      }),
    ).toBe("EUR");
  });

  it("uses EU listing when lots silent and existing sticky USD", () => {
    expect(
      resolveHoldingCurrency({
        events: [],
        pricingTicker: "XETR:MSF",
        assetClass: "us_equity",
        existingCurrency: "USD",
      }),
    ).toBe("EUR");
  });

  it("keeps true USD books with US listing", () => {
    expect(
      resolveHoldingCurrency({
        events: [
          ev({
            transactionType: "buy",
            quantity: 10,
            currency: "USD",
          }),
        ],
        pricingTicker: "MSFT",
        assetClass: "us_equity",
        existingCurrency: "USD",
      }),
    ).toBe("USD");
  });

  it("defaults us_equity to USD when no lots and bare US listing", () => {
    expect(
      resolveHoldingCurrency({
        events: [],
        pricingTicker: "QCOM",
        assetClass: "us_equity",
        existingCurrency: null,
      }),
    ).toBe("USD");
  });

  it("keeps CAD existing when listing is silent and lots silent", () => {
    expect(
      resolveHoldingCurrency({
        events: [],
        pricingTicker: null,
        assetClass: "us_equity",
        existingCurrency: "CAD",
      }),
    ).toBe("CAD");
  });

  it("does not override intentional CAD book with EU listing", () => {
    expect(
      resolveHoldingCurrency({
        events: [],
        pricingTicker: "MSF.DE",
        assetClass: "us_equity",
        existingCurrency: "CAD",
      }),
    ).toBe("CAD");
  });

  it("never flips EUR cash to USD when lots silent (regression)", () => {
    expect(
      resolveHoldingCurrency({
        events: [],
        pricingTicker: null,
        assetClass: "cash",
        existingCurrency: "EUR",
        accountNativeCurrency: "EUR",
      }),
    ).toBe("EUR");
  });

  it("keeps USD cash pot from lots", () => {
    expect(
      resolveHoldingCurrency({
        events: [
          ev({
            transactionType: "opening_balance",
            quantity: 150,
            currency: "USD",
          }),
        ],
        pricingTicker: null,
        assetClass: "cash",
        existingCurrency: "USD",
        accountNativeCurrency: "USD",
      }),
    ).toBe("USD");
  });

  it("heals ETF EUR lots under sticky USD book", () => {
    expect(
      resolveHoldingCurrency({
        events: [
          ev({
            transactionType: "buy",
            quantity: 10,
            currency: "EUR",
          }),
        ],
        pricingTicker: "VWCE.DE",
        assetClass: "etf",
        existingCurrency: "USD",
      }),
    ).toBe("EUR");
  });
});

describe("shouldCheckHoldingCurrencyHeal", () => {
  it("checks USD equity books (dual-list / EUR bank risk)", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "USD",
        assetClass: "us_equity",
        pricingTicker: "AAPL",
      }),
    ).toBe(true);
  });

  it("checks listing vs book mismatch (Xetra on USD book)", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "USD",
        assetClass: "us_equity",
        pricingTicker: "MSF.DE",
      }),
    ).toBe(true);
  });

  it("skips healthy EU book already in EUR", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "EUR",
        assetClass: "eu_equity",
        pricingTicker: "SAP.DE",
      }),
    ).toBe(false);
  });

  it("checks CAD when listing differs (resolve keeps CAD; no-op update)", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "CAD",
        assetClass: "us_equity",
        pricingTicker: "MSFT",
      }),
    ).toBe(true);
    expect(
      resolveHoldingCurrency({
        events: [],
        pricingTicker: "MSFT",
        assetClass: "us_equity",
        existingCurrency: "CAD",
      }),
    ).toBe("CAD");
  });

  it("skips us_equity already healed to EUR with EU listing", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "EUR",
        assetClass: "us_equity",
        pricingTicker: "MSF.DE",
      }),
    ).toBe(false);
  });

  it("never heals cash holdings via listing path", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "EUR",
        assetClass: "cash",
        pricingTicker: null,
      }),
    ).toBe(false);
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "USD",
        assetClass: "cash",
        pricingTicker: null,
      }),
    ).toBe(false);
  });

  it("never heals bitcoin via listing path", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "EUR",
        assetClass: "bitcoin",
        pricingTicker: "BTC",
      }),
    ).toBe(false);
  });

  it("checks USD ETF books for dual-list risk", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "USD",
        assetClass: "etf",
        pricingTicker: "SPY",
      }),
    ).toBe(true);
  });

  it("skips EUR ETF already on EU listing", () => {
    expect(
      shouldCheckHoldingCurrencyHeal({
        currency: "EUR",
        assetClass: "etf",
        pricingTicker: "VWCE.DE",
      }),
    ).toBe(false);
  });
});

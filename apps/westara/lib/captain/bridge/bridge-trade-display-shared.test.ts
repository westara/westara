import { describe, expect, it } from "vitest";

import {
  bridgeTradeQuantityUnit,
  displayTradeTicker,
  formatBridgeTradeAmountLabel,
  formatBridgeTradeInstrument,
  formatBridgeTradePriceLabel,
  formatBridgeTradeQuantityLabel,
  formatBridgeTradeSubline,
  TRADE_NARROW_NBSP,
} from "@/lib/captain/bridge/bridge-trade-display-shared";

describe("displayTradeTicker", () => {
  it("shows the two coins as BTC and XBT, never the book symbol BTCB2", () => {
    expect(displayTradeTicker("BTCB2")).toBe("XBT");
    expect(displayTradeTicker("btcb2")).toBe("XBT");
    expect(displayTradeTicker("BTC")).toBe("BTC");
    expect(displayTradeTicker("XBT")).toBe("BTC");
    expect(displayTradeTicker("BITCOIN")).toBe("BTC");
  });

  it("strips a session suffix and maps the lot to the same instrument", () => {
    expect(displayTradeTicker("MSTR.RTH")).toBe("MSTR");
    expect(displayTradeTicker("mstr.rth")).toBe("MSTR");
    expect(displayTradeTicker("MSTR")).toBe("MSTR");
    expect(displayTradeTicker("MSTR.RTH")).toBe(displayTradeTicker("MSTR"));
  });

  it("strips a venue suffix and keeps a share class", () => {
    expect(displayTradeTicker("SAP.DE")).toBe("SAP");
    expect(displayTradeTicker("ASML.AS")).toBe("ASML");
    expect(displayTradeTicker("BRK.B")).toBe("BRK.B");
    expect(displayTradeTicker("BF.A")).toBe("BF.A");
  });

  it("still folds a CFD book ticker", () => {
    expect(displayTradeTicker("BTC.CFD")).toBe("BTC");
    expect(displayTradeTicker("ETH.CFD")).toBe("ETH");
    expect(displayTradeTicker("TSLA")).toBe("TSLA");
  });
});

describe("formatBridgeTradeInstrument", () => {
  it("reuses the Allokation short name beside the clean ticker", () => {
    expect(formatBridgeTradeInstrument("MSTR.RTH", "STRATEGY INC")).toEqual({
      ticker: "MSTR",
      name: "Strategy",
    });
    expect(formatBridgeTradeInstrument("MSTR", "STRATEGY INC")).toEqual(
      formatBridgeTradeInstrument("MSTR.RTH", "STRATEGY INC"),
    );
    expect(
      formatBridgeTradeInstrument("TSLA", "TESLA INC. REGISTERED SHARES"),
    ).toEqual({ ticker: "TSLA", name: "Tesla" });
  });

  it("omits a name that only repeats the ticker", () => {
    expect(formatBridgeTradeInstrument("SAP", "sap")).toEqual({
      ticker: "SAP",
      name: null,
    });
    expect(formatBridgeTradeInstrument("BTC", null)).toEqual({
      ticker: "BTC",
      name: null,
    });
  });
});

describe("formatBridgeTradeSubline", () => {
  it("builds Kauf, quantity, price, and date", () => {
    const quantityLabel = formatBridgeTradeQuantityLabel({
      quantity: 10,
      unit: "Stk",
      formatLocale: "de-DE",
    });
    const priceLabel = formatBridgeTradePriceLabel({
      price: 1763,
      currency: "EUR",
      formatLocale: "de-DE",
    });
    expect(quantityLabel).toBe("10 Stk");
    expect(priceLabel).toBe(`1.763,00${TRADE_NARROW_NBSP}€`);
    expect(
      formatBridgeTradeSubline({
        typeLabel: "Kauf",
        quantityLabel,
        priceLabel,
        atLabel: "à",
        dateLabel: "07.10.2026",
      }),
    ).toBe(`Kauf · 10 Stk à 1.763,00${TRADE_NARROW_NBSP}€ · 07.10.2026`);
  });

  it("puts the broker name in the line and drops missing quantity or price", () => {
    expect(
      formatBridgeTradeSubline({
        typeLabel: "Kauf",
        quantityLabel: "10 Stk",
        priceLabel: `1.763,00${TRADE_NARROW_NBSP}€`,
        atLabel: "à",
        brokerLabel: "eToro",
        dateLabel: "07.10.2026",
      }),
    ).toBe(
      `Kauf · 10 Stk à 1.763,00${TRADE_NARROW_NBSP}€ · eToro · 07.10.2026`,
    );
    expect(
      formatBridgeTradeSubline({
        typeLabel: "Verkauf",
        quantityLabel: null,
        priceLabel: null,
        atLabel: "à",
        brokerLabel: "eToro",
        dateLabel: "07.10.2026",
      }),
    ).toBe("Verkauf · eToro · 07.10.2026");
    expect(
      formatBridgeTradeSubline({
        typeLabel: "Kauf",
        quantityLabel: "10 Stk",
        priceLabel: null,
        atLabel: "à",
        dateLabel: "07.10.2026",
      }),
    ).toBe("Kauf · 10 Stk · 07.10.2026");
  });

  it("keeps the narrow space inside the price", () => {
    const line = formatBridgeTradeSubline({
      typeLabel: "Kauf",
      quantityLabel: "10 Stk",
      priceLabel: `1.763,00${TRADE_NARROW_NBSP}€`,
      atLabel: "à",
      dateLabel: "07.10.2026",
    });
    expect(line).toContain(`${TRADE_NARROW_NBSP}€`);
    expect(line).not.toMatch(/[\u0020\u00A0]€/);
  });
});

describe("formatBridgeTradeAmountLabel", () => {
  it("keeps a minus on a buy and a narrow space before €", () => {
    const buy = formatBridgeTradeAmountLabel(-17630, "EUR", "de-DE");
    expect(buy.startsWith("\u2212")).toBe(true);
    expect(buy).toContain(`${TRADE_NARROW_NBSP}€`);
    expect(buy).not.toMatch(/[\u0020\u00A0]€/);

    const sell = formatBridgeTradeAmountLabel(4200, "EUR", "de-DE");
    expect(sell.startsWith("+")).toBe(true);
    expect(sell).toContain(`${TRADE_NARROW_NBSP}€`);
  });
});

describe("bridgeTradeQuantityUnit", () => {
  it("uses BTC for bitcoin lots and the share word otherwise", () => {
    expect(bridgeTradeQuantityUnit("BTC", "Stk")).toBe("BTC");
    expect(bridgeTradeQuantityUnit("BTC.CFD", "shares")).toBe("BTC");
    expect(bridgeTradeQuantityUnit("MSTR.RTH", "Stk")).toBe("Stk");
  });
});

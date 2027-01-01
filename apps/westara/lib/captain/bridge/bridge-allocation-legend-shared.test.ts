import { describe, expect, it } from "vitest";
import { buildBridgeAllocationFact } from "@/lib/captain/bridge/bridge-allocation-insight-shared";
import {
  allocationChangeForWindow,
  allocationChangeIsNotable,
  allocationClassLabel,
  allocationHasChangeColumn,
  bridgeAllocationCategoryHref,
  formatAllocationLegendCash,
  formatAllocationLegendLabel,
  formatHoldingLegendLabel,
  formatHoldingLegendParts,
  leanAllocationHoldings,
} from "@/lib/captain/bridge/bridge-allocation-legend-shared";
import { parseFleetViewMode } from "@/lib/captain/fleet/fleet-shared";

describe("formatAllocationLegendCash", () => {
  it("uses a single currency code", () => {
    expect(formatAllocationLegendCash(["EUR"])).toBe("EUR");
  });

  it("joins multiple currencies without a generic prefix", () => {
    expect(formatAllocationLegendCash(["EUR", "USD"], "Bargeld")).toBe(
      "EUR · USD",
    );
  });

  it("falls back to generic when empty", () => {
    expect(formatAllocationLegendCash([], "Cash")).toBe("Cash");
  });

  it("summarizes when more than four currencies", () => {
    expect(
      formatAllocationLegendCash(["AUD", "CAD", "CHF", "EUR", "USD"], "Cash"),
    ).toBe("Cash (5)");
  });
});

describe("formatAllocationLegendLabel", () => {
  it("maps Klassen equity and listing regions", () => {
    expect(
      formatAllocationLegendLabel("equity", {
        fallbackLabel: "Equities",
        equityLabel: "Aktien",
      }),
    ).toBe("Aktien");
    expect(
      formatAllocationLegendLabel("us_equity", {
        fallbackLabel: "US-gelistet",
      }),
    ).toBe("US");
    expect(
      formatAllocationLegendLabel("eu_equity", {
        fallbackLabel: "Europa-gelistet",
      }),
    ).toBe("EU");
    expect(
      formatAllocationLegendLabel("bitcoin", { fallbackLabel: "Bitcoin" }),
    ).toBe("BTC");
    expect(
      formatAllocationLegendLabel("xbt", { fallbackLabel: "Bitcoin XBT" }),
    ).toBe("Bitcoin XBT");
    expect(formatAllocationLegendLabel("etf", { fallbackLabel: "ETF" })).toBe(
      "ETF",
    );
  });

  it("uses written region and bitcoin labels when the product supplies them", () => {
    expect(
      formatAllocationLegendLabel("us_equity", {
        fallbackLabel: "US-gelistet",
        usEquityLabel: "US Aktien",
      }),
    ).toBe("US Aktien");
    expect(
      formatAllocationLegendLabel("eu_equity", {
        fallbackLabel: "Europa-gelistet",
        euEquityLabel: "EU Aktien",
      }),
    ).toBe("EU Aktien");
    expect(
      formatAllocationLegendLabel("bitcoin", {
        fallbackLabel: "Bitcoin",
        bitcoinLabel: "Bitcoin",
      }),
    ).toBe("Bitcoin");
  });

  it("uses the generic Bargeld label for rolled Klassen cash", () => {
    expect(
      formatAllocationLegendLabel("cash", {
        cashCurrencies: ["EUR", "USD"],
        cashGeneric: "Bargeld",
        fallbackLabel: "Bargeld",
      }),
    ).toBe("Bargeld");
  });

  it("uses ISO code for per-fiat cash keys", () => {
    expect(
      formatAllocationLegendLabel("cash:EUR", {
        fallbackLabel: "Bargeld",
      }),
    ).toBe("EUR");
    expect(
      formatAllocationLegendLabel("cash:USD", {
        fallbackLabel: "Cash",
      }),
    ).toBe("USD");
  });

  it("uses the product label for precious metals", () => {
    expect(
      formatAllocationLegendLabel("precious_metals", {
        fallbackLabel: "Precious metals",
        preciousMetalsLabel: "Edelmetalle",
      }),
    ).toBe("Edelmetalle");
    expect(
      formatAllocationLegendLabel("precious_metals", {
        fallbackLabel: "Precious metals",
      }),
    ).toBe("Precious metals");
  });

  it("falls back for unknown keys", () => {
    expect(
      formatAllocationLegendLabel("other", { fallbackLabel: "Sonstige" }),
    ).toBe("Sonstige");
  });
});

describe("bridgeAllocationCategoryHref", () => {
  it("opens stocks, cash, and bitcoin on their Holdings sleeves", () => {
    expect(bridgeAllocationCategoryHref("equity")).toBe("/fleet?view=equities");
    expect(bridgeAllocationCategoryHref("etf")).toBe("/fleet?view=equities");
    expect(bridgeAllocationCategoryHref("cash")).toBe("/fleet?view=cash");
    expect(bridgeAllocationCategoryHref("cash:EUR")).toBe("/fleet?view=cash");
    expect(bridgeAllocationCategoryHref("bitcoin")).toBe("/fleet?view=btc");
    expect(bridgeAllocationCategoryHref("precious_metals")).toBe(
      "/fleet?view=equities&metal=1",
    );
    expect(bridgeAllocationCategoryHref("other")).toBeNull();
  });

  it("opens Fonds on the Finanzwerte Fonds view, not Aktien", () => {
    const href = bridgeAllocationCategoryHref("fund");
    expect(href).toBe("/fleet?view=statement");
    // The view id must be one Finanzwerte opens.
    expect(
      parseFleetViewMode(new URLSearchParams(href?.split("?")[1] ?? "")),
    ).toBe("statement");
  });
});

describe("formatHoldingLegendLabel", () => {
  it("appends a short clean name after the ticker", () => {
    expect(formatHoldingLegendLabel("SAP", "SAP SE")).toBe("SAP · SAP SE");
    expect(
      formatHoldingLegendLabel("TSLA", "TESLA INC. REGISTERED SHARES"),
    ).toBe("TSLA · Tesla");
  });

  it("skips a missing or identical name", () => {
    expect(formatHoldingLegendLabel("BTC", null)).toBe("BTC");
    expect(formatHoldingLegendLabel("TOTAL", "  ")).toBe("TOTAL");
    expect(formatHoldingLegendLabel("SAP", "sap")).toBe("SAP");
  });

  it("splits ticker and short rest — no ALL-CAPS legal names", () => {
    expect(formatHoldingLegendParts("CLSK", "CLEANSPARK INC.")).toEqual({
      ticker: "CLSK",
      rest: "Cleanspark",
    });
    expect(formatHoldingLegendParts("SAP", "sap")).toEqual({
      ticker: "SAP",
      rest: null,
    });
  });
});

describe("Allokation legend in the reader's language (2026-12-21)", () => {
  const de: Record<string, string> = {
    other: "Sonstige",
    managed: "Verwaltet",
    fund: "Fonds",
    bond: "Anleihen",
    equity: "Aktien",
  };
  const translate = (key: string) => de[key] ?? key;

  it("translates classes the server sends in English", () => {
    expect(allocationClassLabel("other", "Other", translate)).toBe("Sonstige");
    expect(allocationClassLabel("managed", "Managed", translate)).toBe(
      "Verwaltet",
    );
    expect(allocationClassLabel("fund", "Funds", translate)).toBe("Fonds");
    expect(allocationClassLabel("bond", "Bonds", translate)).toBe("Anleihen");
  });

  it("keeps a server name for other keys, else falls back to the copy", () => {
    expect(allocationClassLabel("equity", "Equities", translate)).toBe(
      "Equities",
    );
    expect(allocationClassLabel("equity", "  ", translate)).toBe("Aktien");
  });

  it("shows the 30 T column only when a row has a change", () => {
    expect(allocationHasChangeColumn([])).toBe(false);
    expect(
      allocationHasChangeColumn([
        { change30dPct: null },
        { change30dPct: 0 },
        {},
      ]),
    ).toBe(false);
    expect(
      allocationHasChangeColumn([
        { change30dPct: null },
        { change30dPct: -1.2 },
      ]),
    ).toBe(true);
    expect(allocationHasChangeColumn([{ change30dPct: Number.NaN }])).toBe(
      false,
    );
  });
});

describe("Vermögen Allokation, lean (mockup F)", () => {
  const row = (
    key: string,
    value: number,
    kind: "holding" | "cash" | "btc" | "xbt" | "other" = "holding",
    otherCount?: number,
  ) => ({
    key,
    symbol: key.toUpperCase(),
    name: null,
    value,
    pct: value / 10,
    href: null,
    kind,
    otherCount,
    change30dPct: 1,
  });

  it("keeps eight positions and folds the rest into „Sonstige“", () => {
    const rows = [
      row("btc", 300, "btc"),
      row("amzn", 200),
      row("toi", 120),
      row("bkng", 90),
      row("cash", 60, "cash"),
      row("sofi", 50),
      row("goog", 40),
      row("nvda", 30),
      row("sap", 20),
      row("other", 90, "other", 7),
    ];
    const lean = leanAllocationHoldings(rows);
    expect(lean.map((r) => r.key)).toEqual([
      "btc",
      "amzn",
      "toi",
      "bkng",
      "cash",
      "sofi",
      "goog",
      "nvda",
      "other",
    ]);
    const rest = lean.at(-1);
    expect(rest).toMatchObject({ kind: "other", otherCount: 8, value: 110 });
    expect(rest?.pct).toBeCloseTo(11, 9);
    expect(rest?.change7dPct).toBeNull();
    expect(rest?.change30dPct).toBeNull();
    expect(rest?.change90dPct).toBeNull();
  });

  it("leaves eight or fewer positions alone", () => {
    const rows = [row("a", 3), row("b", 2), row("other", 1, "other", 2)];
    expect(leanAllocationHoldings(rows)).toEqual(rows);
  });

  it("keeps nine positions uncollapsed instead of creating Sonstige (1) and defaults folded href to /fleet", () => {
    const nine = Array.from({ length: 9 }, (_, i) => row(`p${i}`, 10 - i));
    expect(leanAllocationHoldings(nine)).toEqual(nine);

    const ten = Array.from({ length: 10 }, (_, i) => row(`p${i}`, 20 - i));
    const folded = leanAllocationHoldings(ten);
    expect(folded).toHaveLength(9);
    expect(folded.at(-1)).toMatchObject({
      kind: "other",
      otherCount: 2,
      href: "/fleet",
    });
  });

  it("marks notable moves at ±5 % for 7d/30d and ±10 % for 90d", () => {
    expect(allocationChangeIsNotable(-21.6)).toBe(true);
    expect(allocationChangeIsNotable(5)).toBe(true);
    expect(allocationChangeIsNotable(4.9)).toBe(false);
    expect(allocationChangeIsNotable(5, "7d")).toBe(true);
    expect(allocationChangeIsNotable(9.9, "90d")).toBe(false);
    expect(allocationChangeIsNotable(10, "90d")).toBe(true);
    expect(allocationChangeIsNotable(null)).toBe(false);
    expect(allocationChangeIsNotable(Number.NaN)).toBe(false);
  });

  it("reads the active period change for 7d, 30d, and 90d", () => {
    const sample = { change7dPct: 1.5, change30dPct: -6.2, change90dPct: 14.1 };
    expect(allocationChangeForWindow(sample, "7d")).toBe(1.5);
    expect(allocationChangeForWindow(sample, "30d")).toBe(-6.2);
    expect(allocationChangeForWindow(sample, "90d")).toBe(14.1);
    expect(allocationHasChangeColumn([sample], "7d")).toBe(true);
    expect(allocationHasChangeColumn([{ change7dPct: null }], "7d")).toBe(
      false,
    );
  });
});

describe("Allokation footer fact (Bitcoin BTC share)", () => {
  const asOf = "2026-10-09";
  const series = Array.from({ length: 60 }, (_, i) => {
    const d = new Date(`${asOf}T12:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - (59 - i));
    return {
      date: d.toISOString().slice(0, 10),
      btcWeight: i === 59 ? 11.3 : 5,
    };
  });

  it("is hidden for a mixed BTC + XBT book", () => {
    const treasury = { btcValue: 1132.9, xbtValue: 400, btcPct: 11.3 };
    expect(buildBridgeAllocationFact(treasury, series, { asOf })).toBeNull();
  });

  it("is returned for a BTC-only book at its high", () => {
    const treasury = { btcValue: 1132.9, xbtValue: 0, btcPct: 11.3 };
    expect(buildBridgeAllocationFact(treasury, series, { asOf })).toMatchObject(
      { kind: "btc_share_high", weightPct: 11.3 },
    );
  });
});

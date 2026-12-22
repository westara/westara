import { describe, expect, it } from "vitest";

import { projectQueryCash } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  buildBridgeAllocationHoldings,
  isBridgeCashHolding,
} from "@/lib/captain/bridge/bridge-shared";
import { allocateAssetClasses } from "@/lib/captain/bridge/treasury-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { partitionFleetRows } from "@/lib/captain/fleet/fleet-shared";
import {
  classifyHoldingBucket,
  type HoldingBucket,
  isHoldingCashBucket,
} from "@/lib/captain/holdings/holding-bucket-shared";

describe("classifyHoldingBucket", () => {
  const cases: Array<{
    name: string;
    input: {
      accountType?: string | null;
      assetClass?: string | null;
      symbol?: string | null;
    };
    expect: HoldingBucket;
  }> = [
    {
      name: "card EUR other → debt",
      input: {
        accountType: "credit_card",
        assetClass: "other",
        symbol: "EUR",
      },
      expect: "debt",
    },
    {
      name: "card wins over cash class",
      input: {
        accountType: "credit_card",
        assetClass: "cash",
        symbol: "EUR",
      },
      expect: "debt",
    },
    {
      name: "non-card other → other",
      input: {
        accountType: "brokerage",
        assetClass: "other",
        symbol: "XAUEUR",
      },
      expect: "other",
    },
    {
      name: "crypto other → other",
      input: {
        accountType: "crypto_wallet",
        assetClass: "other",
        symbol: "ETH-USD",
      },
      expect: "other",
    },
    {
      name: "XAU equity class → securities",
      input: {
        accountType: "brokerage",
        assetClass: "eu_equity",
        symbol: "4GLD",
      },
      expect: "securities",
    },
    {
      name: "EUR cash bank → cash",
      input: {
        accountType: "bank_cash",
        assetClass: "cash",
        symbol: "EUR",
      },
      expect: "cash",
    },
    {
      name: "missing accountType + EUR → cash (symbol fallback)",
      input: { assetClass: "other", symbol: "EUR" },
      expect: "cash",
    },
    {
      name: "missing accountType + USD equity → cash (symbol fallback)",
      input: { assetClass: "us_equity", symbol: "USD" },
      expect: "cash",
    },
    {
      name: "missing accountType + XAUEUR other → other",
      input: { assetClass: "other", symbol: "XAUEUR" },
      expect: "other",
    },
    {
      name: "AAPL → securities",
      input: {
        accountType: "brokerage",
        assetClass: "us_equity",
        symbol: "AAPL",
      },
      expect: "securities",
    },
  ];

  it.each(cases)("$name", ({ input, expect: expected }) => {
    expect(classifyHoldingBucket(input)).toBe(expected);
  });
});

const COMBO = [
  {
    symbol: "EUR",
    assetClass: "cash",
    accountType: "bank_cash",
    marketValue: 1000,
  },
  {
    symbol: "XAUEUR",
    assetClass: "other",
    accountType: "brokerage",
    marketValue: 5000,
  },
  {
    symbol: "EUR",
    assetClass: "other",
    accountType: "credit_card",
    marketValue: -686.95,
  },
] as const;

function fleetStub(
  row: (typeof COMBO)[number],
  i: number,
  name?: string | null,
): FleetRow {
  return {
    id: `h${i}`,
    symbol: row.symbol,
    name: name ?? null,
    accountId: `a${i}`,
    accountName: row.accountType === "credit_card" ? "Visa" : "Giro",
    accountType: row.accountType,
    accountColor: null,
    ownerLabel: null,
    assetClass: row.assetClass,
    currency: "EUR",
    quantity: 1,
    avgCost: null,
    costBasis: null,
    lastPrice: null,
    marketValue: row.marketValue,
    unrealizedPnl: null,
    unrealizedPct: null,
    sharePnl: null,
    lastPurchaseDate: null,
    dayChangePct: null,
    weightPct: null,
    sector: null,
    roic: null,
    ev: null,
    ebitda: null,
    notes: null,
    momentum: {
      score: null,
      signal: null,
      rsi14: null,
      macd: null,
      macdSignal: null,
      strength52w: null,
    },
    sparklineCloses: [],
    pricingTicker: null,
    instrumentIsin: null,
    instrumentWkn: null,
    priceFeedStatus: "na",
    priceUpdatedAt: null,
  };
}

describe("call-site book: 1000 cash + 5000 XAU + card -686.95", () => {
  it("helper buckets", () => {
    expect(COMBO.map((r) => classifyHoldingBucket(r))).toEqual([
      "cash",
      "other",
      "debt",
    ]);
    expect(isHoldingCashBucket(COMBO[2] ?? COMBO[0])).toBe(false);
  });

  it("allocateAssetClasses (treasury / Bridge allocation)", () => {
    const alloc = allocateAssetClasses([...COMBO]);
    expect(alloc.cashValue).toBe(1000);
    expect(alloc.debtValue).toBe(-686.95);
    expect(alloc.securitiesValue).toBe(5000);
  });

  it("isBridgeCashHolding", () => {
    expect(COMBO.map((r) => isBridgeCashHolding(r))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("buildBridgeAllocationHoldings keeps card out of cash:EUR", () => {
    const rows = buildBridgeAllocationHoldings(
      COMBO.map((r, i) => ({
        id: `h${i}`,
        accountId: `a${i}`,
        symbol: r.symbol,
        name: null,
        assetClass: r.assetClass,
        accountType: r.accountType,
        marketValue: r.marketValue,
        currency: "EUR",
      })),
      1000 + 5000 - 686.95,
    );
    const cash = rows.find((r) => r.kind === "cash" && r.symbol === "EUR");
    expect(cash?.value).toBe(1000);
  });

  it("partitionFleetRows puts card in equities, not cash", () => {
    const parts = partitionFleetRows(COMBO.map((r, i) => fleetStub(r, i)));
    expect(parts.cash.map((r) => r.marketValue)).toEqual([1000]);
    expect(parts.equities.map((r) => r.marketValue).sort()).toEqual([
      -686.95, 5000,
    ]);
  });

  it("projectQueryCash lists bank cash only — not the card", () => {
    const out = projectQueryCash({
      rows: COMBO.map((r, i) => fleetStub(r, i)),
    });
    const values = out.rows.map((r) => r.marketValue);
    expect(values).toContain(1000);
    expect(values).not.toContain(-686.95);
  });
});

import { describe, expect, it } from "vitest";

import { priceHistoryStorageSymbol } from "@/lib/captain/pricing/price-lookup-shared";

import {
  applyShowcaseLiveMarks,
  assertShowcaseCryptoGainsInBand,
  assertShowcaseGainsVary,
  fitQuantityForClose,
  latestCloseOnOrBefore,
  type ShowcaseClose,
  type ShowcaseLiveMark,
} from "./showcase-live-marks";
import {
  evaluateShowcasePriceMarks,
  SHOWCASE_NET_WORTH_TARGET_CENTS,
  SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
  type ShowcaseCheckAccount,
} from "./showcase-tenant-checks";
import { SHOWCASE_CLOCK, SHOWCASE_CRYPTO_BUYS } from "./showcase-tenant-config";
import { buildShowcasePlan } from "./showcase-tenant-plan";
import type { ShowcaseHolding, ShowcaseLog } from "./showcase-tenant-types";

function cashAccount(endingCents: number): ShowcaseCheckAccount {
  return {
    key: "giroJan",
    owner: "jan",
    accountType: "bank_cash",
    openingCents: endingCents,
    endingCents,
    yourValueCents: null,
    includeInTotal: false,
    remainingPrincipalCents: null,
  };
}

function holding(
  partial: Partial<ShowcaseHolding> & Pick<ShowcaseHolding, "key">,
): ShowcaseHolding {
  return {
    id: `id-${partial.key}`,
    accountKey: "depotJan",
    owner: "jan",
    instrumentId: "inst",
    name: partial.key,
    symbol: "EUNL",
    isin: null,
    pricingTicker: "EUNL.DE",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    quantity: 10,
    price: 10,
    valueCents: 10_000,
    costCents: 8_200,
    ...partial,
  };
}

function buy(
  partial: Partial<ShowcaseLog> & Pick<ShowcaseLog, "id" | "date">,
): ShowcaseLog {
  return {
    owner: "jan",
    accountKey: "depotJan",
    symbol: "EUNL",
    name: "EUNL",
    transactionType: "buy",
    quantity: 10,
    price: 10,
    amountCents: 10_000,
    ...partial,
  };
}

describe("showcase live marks", () => {
  it("fits a quantity so the rounded value is the target cent", () => {
    for (const [valueCents, close] of [
      [1_833_700, 131.460007],
      [420_000, 68982.054265],
      [42_000, 225.875452],
      [10_000, 20],
    ] as const) {
      const qty = fitQuantityForClose(valueCents, close);
      const price = Number(close.toFixed(6));
      expect(Math.round(qty * price * 100)).toBe(valueCents);
    }
  });

  it("uses the close on or before the buy date", () => {
    const bars: ShowcaseClose[] = [
      { date: "2026-01-10", close: 8 },
      { date: "2026-06-01", close: 50 },
      { date: "2026-10-31", close: 20 },
    ];
    expect(latestCloseOnOrBefore(bars, "2026-01-15")?.close).toBe(8);
    expect(latestCloseOnOrBefore(bars, "2026-01-09")).toBeNull();
    const row = holding({
      key: "eunl",
      valueCents: 10_000,
      quantity: 10,
      price: 10,
    });
    const lot = buy({
      id: "buy-1",
      date: "2026-01-15",
      quantity: 10,
      price: 10,
    });
    const [mark] = applyShowcaseLiveMarks(
      [row],
      [lot],
      new Map([["EUNL.DE", bars]]),
      "2026-10-31",
    );
    expect(mark?.close).toBe(20);
    expect(lot.date).toBe("2026-01-15");
    expect(lot.price).toBe(8);
    expect(mark?.costCents).toBe(Math.round((mark?.quantity ?? 0) * 8 * 100));
    expect(mark?.gainPct).not.toBeCloseTo((0.18 / 0.82) * 100, 1);
  });

  it("dates a lot on the first stored close when the buy is earlier", () => {
    const bars: ShowcaseClose[] = [
      { date: "2026-02-01", close: 9 },
      { date: "2026-10-31", close: 12 },
    ];
    const row = holding({ key: "eunl" });
    const lot = buy({ id: "buy-early", date: "2026-01-15" });
    applyShowcaseLiveMarks(
      [row],
      [lot],
      new Map([["EUNL.DE", bars]]),
      "2026-10-31",
    );
    expect(lot.date).toBe("2026-02-01");
    expect(lot.price).toBe(9);
  });

  it("prices the showcase book from stored closes with varied gains", () => {
    const plan = buildShowcasePlan();
    const bookPrices = new Map(
      plan.holdings.map((row) => [row.key, row.price]),
    );
    const closes = new Map<string, ShowcaseClose[]>();
    for (const row of plan.holdings) {
      const symbol = priceHistoryStorageSymbol(row);
      if (closes.has(symbol)) continue;
      const bars: ShowcaseClose[] = [];
      const cursor = new Date("2025-04-01T00:00:00.000Z");
      const end = new Date(`${SHOWCASE_CLOCK}T00:00:00.000Z`);
      const salt = [...symbol].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
      while (cursor.getTime() <= end.getTime()) {
        const date = cursor.toISOString().slice(0, 10);
        const day = Math.floor(cursor.getTime() / 86_400_000);
        const trend = ((day - 20_400) / 200) * ((salt % 5) - 2);
        bars.push({
          date,
          close: Number(Math.max(1, 40 + (salt % 70) + trend).toFixed(6)),
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      closes.set(symbol, bars);
    }
    const marks = applyShowcaseLiveMarks(
      plan.holdings,
      plan.logbook,
      closes,
      SHOWCASE_CLOCK,
    );
    const marketHoldings = plan.holdings.filter(
      (row) => row.quoteMode !== "statement",
    );
    expect(marks).toHaveLength(marketHoldings.length);
    assertShowcaseGainsVary(marks);
    for (const mark of marks) {
      expect(mark.bookPrice).toBe(bookPrices.get(mark.key));
      expect(mark.close).not.toBe(mark.bookPrice);
      expect(Math.round(mark.quantity * mark.close * 100)).toBe(
        mark.valueCents,
      );
      expect(mark.lots.some((lot) => lot.type === "buy")).toBe(true);
    }
    const stored = [
      ...marks.map((mark) => ({
        key: mark.key,
        owner:
          plan.holdings.find((row) => row.key === mark.key)?.owner ?? "jan",
        quantity: mark.quantity,
        valueCents: mark.valueCents,
        close: mark.close,
      })),
      ...plan.holdings
        .filter((row) => row.quoteMode === "statement")
        .map((row) => ({
          key: row.key,
          owner: row.owner,
          quantity: row.quantity,
          valueCents: row.valueCents,
          close: row.price,
        })),
    ];
    const passed = evaluateShowcasePriceMarks({
      holdings: stored,
      accounts: plan.accounts.map((row) => ({
        key: row.key,
        owner: row.owner,
        accountType: row.accountType,
        openingCents: row.openingCents,
        endingCents: row.endingCents,
        yourValueCents: row.yourValueCents,
        includeInTotal: row.includeInTotal,
        remainingPrincipalCents: row.remainingPrincipalCents,
      })),
      targetCents: SHOWCASE_NET_WORTH_TARGET_CENTS,
      toleranceCents: SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
    });
    expect(passed.filter((line) => line.status === "FAIL")).toEqual([]);
    const tampered = stored.map((row, index) =>
      index === 0 ? { ...row, quantity: row.quantity * 1.05 } : row,
    );
    const failed = evaluateShowcasePriceMarks({
      holdings: tampered,
      accounts: plan.accounts.map((row) => ({
        key: row.key,
        owner: row.owner,
        accountType: row.accountType,
        openingCents: row.openingCents,
        endingCents: row.endingCents,
        yourValueCents: row.yourValueCents,
        includeInTotal: row.includeInTotal,
        remainingPrincipalCents: row.remainingPrincipalCents,
      })),
      targetCents: SHOWCASE_NET_WORTH_TARGET_CENTS,
      toleranceCents: SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
    });
    expect(
      failed.find((line) => line.account === tampered[0]?.key)?.status,
    ).toBe("FAIL");
    expect(failed.find((line) => line.member === "household")?.status).toBe(
      "FAIL",
    );
  });

  it("fails the household line when live marks leave the 325k target", () => {
    const lines = evaluateShowcasePriceMarks({
      holdings: [
        {
          key: "eunl",
          owner: "jan",
          quantity: 10,
          valueCents: 100_000,
          close: 100,
        },
      ],
      accounts: [cashAccount(32_390_000)],
      targetCents: SHOWCASE_NET_WORTH_TARGET_CENTS,
      toleranceCents: SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
    });
    expect(lines.find((line) => line.account === "eunl")?.status).toBe("PASS");
    expect(lines.find((line) => line.member === "household")?.status).toBe(
      "FAIL",
    );
    const missing = evaluateShowcasePriceMarks({
      holdings: [
        {
          key: "eunl",
          owner: "jan",
          quantity: 10,
          valueCents: 100_000,
          close: null,
        },
      ],
      accounts: [cashAccount(0)],
      targetCents: 0,
      toleranceCents: 100,
    });
    expect(missing.find((line) => line.account === "eunl")?.status).toBe(
      "FAIL",
    );
    expect(missing.find((line) => line.account === "eunl")?.detail).toContain(
      "close=missing",
    );
  });

  it("rejects a crypto gain outside -10% to +18%", () => {
    const row = (key: string, gainPct: number | null): ShowcaseLiveMark => ({
      key,
      symbol: key,
      bookPrice: 1,
      close: 1,
      closeDate: SHOWCASE_CLOCK,
      quantity: 1,
      valueCents: 100,
      costCents: 100,
      gainPct,
      lots: [],
    });
    const band = [
      row("btc", 5),
      row("eth", -1.5),
      row("btcExchange", 3),
      row("xbt", 2),
      row("eunl", 40),
    ];
    expect(() => assertShowcaseCryptoGainsInBand(band)).not.toThrow();
    expect(() =>
      assertShowcaseCryptoGainsInBand(
        band.map((mark) =>
          mark.key === "eth" ? { ...mark, gainPct: -10.01 } : mark,
        ),
      ),
    ).toThrow(/eth gain -10.01%/);
    expect(() =>
      assertShowcaseCryptoGainsInBand(
        band.map((mark) =>
          mark.key === "xbt" ? { ...mark, gainPct: 18.01 } : mark,
        ),
      ),
    ).toThrow(/xbt gain 18.01%/);
    expect(() =>
      assertShowcaseCryptoGainsInBand(
        band.filter((mark) => mark.key !== "btc"),
      ),
    ).toThrow(/btc gain n\/a%/);
  });

  it("lands the showcase crypto rows in a mild mix on the public closes", () => {
    const plan = buildShowcasePlan();
    const btc: ShowcaseClose[] = [
      { date: "2026-04-18", close: 65521.781327 },
      { date: "2026-04-26", close: 66317.189094 },
      { date: "2026-05-03", close: 67086.273049 },
      { date: "2026-05-09", close: 68030.058438 },
      { date: "2026-05-18", close: 66434.288439 },
      { date: "2026-05-22", close: 66804.846902 },
      { date: "2026-08-22", close: 67055.680807 },
      { date: "2026-08-26", close: 67250.759503 },
      { date: "2026-08-31", close: 67011.1325 },
      { date: "2026-09-08", close: 68020.458297 },
      { date: "2026-09-12", close: 66534.005987 },
      { date: "2026-09-16", close: 65511.34385 },
      { date: SHOWCASE_CLOCK, close: 68967.906837 },
    ];
    const eth: ShowcaseClose[] = [
      { date: "2026-03-17", close: 2030.915758 },
      { date: "2026-04-16", close: 2003.319703 },
      { date: SHOWCASE_CLOCK, close: 2001.425668 },
    ];
    const xbt: ShowcaseClose[] = [
      { date: "2026-09-03", close: 290.39195 },
      { date: "2026-09-08", close: 287.17652 },
      { date: "2026-09-20", close: 290.34094 },
      { date: "2026-10-28", close: 301.75481 },
      { date: SHOWCASE_CLOCK, close: 299.02276 },
    ];
    const closes = new Map<string, ShowcaseClose[]>();
    for (const holding of plan.holdings) {
      const symbol = priceHistoryStorageSymbol(holding);
      if (closes.has(symbol)) continue;
      if (symbol === "BTC") closes.set(symbol, btc);
      else if (symbol === "ETH") closes.set(symbol, eth);
      else if (symbol === "BTCB2") closes.set(symbol, xbt);
      else {
        closes.set(symbol, [
          { date: "2025-11-03", close: holding.price },
          { date: SHOWCASE_CLOCK, close: holding.price * 1.04 },
        ]);
      }
    }
    const marks = applyShowcaseLiveMarks(
      plan.holdings,
      plan.logbook,
      closes,
      SHOWCASE_CLOCK,
    );
    assertShowcaseCryptoGainsInBand(marks);
    const crypto = ["btc", "eth", "btcExchange", "xbt"] as const;
    const byKey = new Map(marks.map((mark) => [mark.key, mark]));
    for (const key of crypto) {
      const mark = byKey.get(key);
      expect(mark?.gainPct).toBeGreaterThan(-8);
      expect(mark?.gainPct).toBeLessThan(15);
      const buyDates = mark?.lots
        .filter((lot) => lot.type === "buy")
        .map((lot) => lot.date)
        .sort();
      expect(buyDates).toEqual(
        SHOWCASE_CRYPTO_BUYS[key].map((row) => row.date).sort(),
      );
    }
    const negative = crypto.filter((key) => (byKey.get(key)?.gainPct ?? 0) < 0);
    expect(negative).toEqual(["eth"]);
  });
});

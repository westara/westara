import { describe, expect, it } from "vitest";

import { composeBridgeTotals } from "@/lib/captain/accounts/illiquid-net-shared";
import {
  buildStatementLines,
  filterStatementLines,
  isStatementQuoteMode,
  mergeAllocationParts,
  parseStatementMix,
  previousMonthEndIso,
  quotedBookValue,
  resolveStatementNav,
  type StatementSleeveView,
  statementBookSymbol,
  statementFundValue,
  statementKennungParts,
  statementLineFromFund,
  statementLineFromSleeve,
  statementMarkIsStale,
  statementMarksNewestFirst,
  statementMarksWithDeltas,
  statementOpeningUnitPrice,
  statementReportDateReplacesCurrent,
  statementSharesAreFund,
  statementStandSummary,
  statementUnrealized,
  statementValueChange,
  strategyAllocationParts,
} from "@/lib/captain/statements/statement-shared";

describe("statement book symbol", () => {
  it("prefers a WKN and falls back to the ISIN", () => {
    expect(statementBookSymbol({ isin: "DE0008491051", wkn: "849105" })).toBe(
      "849105",
    );
    expect(statementBookSymbol({ isin: "DE0009750273" })).toBe("DE0009750273");
    expect(statementBookSymbol({ isin: "nope", wkn: "12" })).toBeNull();
  });
});

describe("statement opening price", () => {
  it("keeps the unit cost when the share count falls and prices new shares at the new price", () => {
    expect(
      statementOpeningUnitPrice({
        currentQuantity: 10,
        nextQuantity: 4,
        averageCost: 50,
        tradePrice: 80,
      }),
    ).toBe(50);
    expect(
      statementOpeningUnitPrice({
        currentQuantity: 10,
        nextQuantity: 12,
        averageCost: 50,
        tradePrice: 80,
      }),
    ).toBeCloseTo((500 + 160) / 12);
  });
});

describe("statement report date", () => {
  it("replaces the opened report only when the new date is earlier", () => {
    expect(statementReportDateReplacesCurrent("2026-09-30", "2026-08-31")).toBe(
      true,
    );
    expect(statementReportDateReplacesCurrent("2026-09-30", "2026-10-31")).toBe(
      false,
    );
    expect(statementReportDateReplacesCurrent("2026-09-30", "2026-09-30")).toBe(
      false,
    );
  });
});

describe("statement mix", () => {
  it("allows an empty mix and a mix that sums to 100", () => {
    expect(
      parseStatementMix({ equityPct: null, bondPct: null, otherPct: null }),
    ).toEqual({ ok: true, mix: null });
    expect(
      parseStatementMix({ equityPct: 30, bondPct: 60, otherPct: 10 }),
    ).toEqual({
      ok: true,
      mix: { equityPct: 30, bondPct: 60, otherPct: 10 },
    });
  });

  it("rejects a partial mix and a mix that does not sum to 100", () => {
    expect(
      parseStatementMix({ equityPct: 30, bondPct: null, otherPct: null }),
    ).toEqual({
      ok: false,
    });
    expect(
      parseStatementMix({ equityPct: 30, bondPct: 30, otherPct: 30 }),
    ).toEqual({ ok: false });
  });
});

describe("statement freshness and P&L", () => {
  it("asks again after the cadence and stays quiet when cost is missing", () => {
    expect(
      statementMarkIsStale({
        asOf: "2026-08-01",
        cadence: "monthly",
        today: "2026-10-01",
      }),
    ).toBe(true);
    expect(
      statementMarkIsStale({
        asOf: "2026-09-20",
        cadence: "monthly",
        today: "2026-10-01",
      }),
    ).toBe(false);
    expect(
      statementMarkIsStale({
        asOf: "2020-09-06",
        cadence: "none",
        today: "2026-10-21",
      }),
    ).toBe(false);
    expect(statementUnrealized(48230, null)).toBeNull();
    expect(statementUnrealized(48230, 47000)?.pnl).toBe(1230);
  });
});

describe("statement wealth vs the day", () => {
  it("keeps a report fund in wealth and out of the quoted day book", () => {
    const rows = [
      { quoteMode: "market", marketValue: 100 },
      { quoteMode: "statement", marketValue: 40 },
    ];
    expect(statementFundValue(rows)).toBe(40);
    expect(quotedBookValue(rows, 140)).toBe(100);
    expect(isStatementQuoteMode("statement")).toBe(true);
    const totals = composeBridgeTotals({
      marketAum: 100,
      illiquidNet: 0,
      contributingCount: 0,
      statementNet: 40,
    });
    expect(totals.totalWealth).toBe(140);
    expect(totals.marketAum).toBe(100);
  });

  it("splits a strategy mix and leaves an opaque strategy as Verwaltet", () => {
    expect(
      strategyAllocationParts({
        value: 100,
        mix: { equityPct: 30, bondPct: 60, otherPct: 10 },
      }),
    ).toEqual([
      { key: "equity", value: 30 },
      { key: "bond", value: 60 },
      { key: "other", value: 10 },
    ]);
    expect(strategyAllocationParts({ value: 50, mix: null })).toEqual([
      { key: "managed", value: 50 },
    ]);
    const merged = mergeAllocationParts(
      [{ key: "equity", value: 70, pct: 70 }],
      [{ key: "managed", value: 30 }],
      100,
      (part) => ({ key: part.key, value: part.value, pct: 0 }),
    );
    expect(merged.find((slice) => slice.key === "managed")?.pct).toBe(30);
    expect(merged.find((slice) => slice.key === "equity")?.pct).toBe(70);
  });
});

function sleeve(
  overrides: Partial<StatementSleeveView> = {},
): StatementSleeveView {
  return {
    id: "sleeve-1",
    accountId: "depot-1",
    accountName: "Union Depot",
    label: "Wachstum",
    externalRef: null,
    riskLabel: null,
    managerLabel: null,
    currency: "EUR",
    valueNative: 1000,
    valueBase: 1000,
    costBasisNative: null,
    costBasisBase: null,
    asOf: "2026-09-30",
    cadence: "monthly",
    equityPct: null,
    bondPct: null,
    otherPct: null,
    includeInTotal: true,
    stale: false,
    fxMissing: false,
    notes: null,
    previousValueNative: 900,
    previousValueBase: 900,
    previousAsOf: "2026-08-31",
    marks: [
      { asOf: "2026-09-30", valueNative: 1000 },
      { asOf: "2026-08-31", valueNative: 900 },
    ],
    ...overrides,
  };
}

describe("statement lines", () => {
  it("uses the previous month end as the default letter date", () => {
    expect(previousMonthEndIso("2026-10-30")).toBe("2026-09-30");
    expect(previousMonthEndIso("2026-03-01")).toBe("2026-02-28");
    expect(previousMonthEndIso("2024-03-01")).toBe("2024-02-29");
  });

  it("measures the change from the previous stand", () => {
    expect(statementValueChange(110, 100)).toEqual({ amount: 10, pct: 10 });
    expect(statementValueChange(100, null)).toBeNull();
  });

  it("puts a fund and a sleeve in one list and filters by depot", () => {
    const lines = buildStatementLines({
      today: "2026-10-30",
      sleeves: [sleeve()],
      funds: [
        {
          id: "fund-1",
          accountId: "depot-2",
          accountName: "DWS",
          name: "UniRak",
          symbol: "849105",
          instrumentWkn: "849105",
          marketValue: 500,
          quantity: 10,
          lastPriceNative: 50,
          currency: "EUR",
          statementAsOf: "2026-08-31",
        },
      ],
    });
    expect(lines.map((line) => line.name)).toEqual(["UniRak", "Wachstum"]);
    expect(lines[1]?.previousValueBase).toBe(900);
    expect(
      statementValueChange(lines[1]?.valueBase, lines[1]?.previousValueBase)
        ?.amount,
    ).toBe(100);
    expect(lines[0]?.stale).toBe(true);
    expect(
      statementLineFromSleeve({ ...sleeve(), valueBase: null, fxMissing: true })
        .valueBase,
    ).toBeNull();
    expect(
      filterStatementLines(lines, { accountIds: ["depot-1"] }).map(
        (line) => line.kind,
      ),
    ).toEqual(["sleeve"]);
    expect(statementSharesAreFund("DE0008491051", 10)).toBe(true);
    expect(statementSharesAreFund("LV-1", 10)).toBe(false);
    expect(statementSharesAreFund("849105", null)).toBe(false);
    expect(
      resolveStatementNav({
        sharePrice: 12,
        shareCount: 10,
        amount: 200,
        navTouched: true,
        valueTouched: true,
      }),
    ).toBe(12);
    expect(
      resolveStatementNav({
        sharePrice: null,
        shareCount: 10,
        amount: 200,
        navTouched: false,
        valueTouched: true,
      }),
    ).toBe(20);
    expect(
      statementLineFromFund(
        {
          id: "fx",
          accountId: "depot-2",
          accountName: "DWS",
          name: "Offen",
          symbol: "849105",
          currency: "USD",
          marketValue: null,
          marketValueNative: 40,
          quantity: 2,
          lastPriceNative: 20,
        },
        "2026-10-30",
      ).valueBase,
    ).toBeNull();
    expect(statementKennungParts("de0008491051").isin).toBe("DE0008491051");
    expect(statementKennungParts("849105").wkn).toBe("849105");
    expect(
      statementStandSummary(
        lines.filter((line) => line.accountId === "depot-1"),
      ),
    ).toEqual({
      kind: "date",
      asOf: "2026-09-30",
    });
  });

  it("folds European diacritics and searches manager/notes in filterStatementLines", () => {
    const lines = buildStatementLines({
      today: "2026-10-30",
      sleeves: [
        sleeve({
          id: "s-muenchen",
          label: "Münchener Publikumsfonds",
          managerLabel: "Bavaria Finanzberatung",
          notes: "1,5% Verwaltungsgebühr",
        }),
      ],
      funds: [],
    });
    expect(filterStatementLines(lines, { search: "muenchen" })).toHaveLength(1);
    expect(filterStatementLines(lines, { search: "bavaria" })).toHaveLength(1);
    expect(
      filterStatementLines(lines, { search: "verwaltungsgebuehr" }),
    ).toHaveLength(1);
  });

  it("keeps more than 8 monthly reports and pairs each with its delta", () => {
    const marks = Array.from({ length: 14 }, (_, idx) => {
      const month = String((idx % 12) + 1).padStart(2, "0");
      const year = idx < 12 ? "2025" : "2026";
      return { asOf: `${year}-${month}-28`, valueNative: 1000 + idx * 100 };
    });
    const ordered = statementMarksNewestFirst(marks);
    expect(ordered).toHaveLength(14);
    expect(ordered[0]?.asOf).toBe("2026-02-28");

    const withDeltas = statementMarksWithDeltas(marks);
    expect(withDeltas[0]?.change).toEqual({
      amount: 100,
      pct: (100 / 2200) * 100,
    });
    expect(withDeltas.at(-1)?.change).toBeNull();
  });

  it("returns many when dated and undated lines are mixed", () => {
    expect(
      statementStandSummary([{ asOf: "2026-09-30" }, { asOf: null }]),
    ).toEqual({
      kind: "many",
      count: 2,
    });
  });
});

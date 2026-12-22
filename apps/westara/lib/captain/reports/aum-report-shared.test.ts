import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildLivePortfolioSnapshot,
  buildYearEndAumRows,
  buildYearEndAumSummary,
  buildYearEndChartSeries,
  type YearEndAumEntry,
  yearEndLeftOutNote,
} from "@/lib/captain/reports/aum-report-shared";

const entries: YearEndAumEntry[] = [
  {
    year: 2021,
    asOfDate: "2021-12-31",
    totalAum: 100_000.5,
    stocksEur: 80_000.25,
    btcEur: 0,
    cashEur: 20_000.25,
    taxRefundEur: 0,
    btcWeightPct: null,
    notes: null,
    confirmedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    year: 2022,
    asOfDate: "2022-12-31",
    totalAum: 90_000,
    stocksEur: null,
    btcEur: null,
    cashEur: null,
    taxRefundEur: null,
    btcWeightPct: null,
    notes: null,
    confirmedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    year: 2023,
    asOfDate: "2023-12-31",
    totalAum: 120_000,
    stocksEur: 80_000,
    btcEur: 30_000,
    cashEur: 10_000,
    taxRefundEur: null,
    btcWeightPct: null,
    notes: null,
    confirmedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
  },
];

describe("buildYearEndAumRows", () => {
  it("computes YoY change against prior year", () => {
    const rows = buildYearEndAumRows(entries);
    const y2023 = rows.find((r) => r.year === 2023);
    const y2022 = rows.find((r) => r.year === 2022);
    const y2021 = rows.find((r) => r.year === 2021);

    expect(y2021?.yoyChange).toBeNull();
    expect(y2022?.yoyChange).toBeCloseTo(-10_000.5, 2);
    expect(y2023?.yoyChange).toBeCloseTo(30_000, 2);
    expect(y2023?.yoyChangePct).toBeCloseTo(33.333333, 4);
  });
});

describe("buildYearEndAumSummary", () => {
  it("summarizes latest, all-time growth, and best/worst YoY", () => {
    const rows = buildYearEndAumRows(entries);
    const summary = buildYearEndAumSummary(rows);

    expect(summary.latestYear).toBe(2023);
    expect(summary.latestAum).toBe(120_000);
    expect(summary.allTimeGrowthEur).toBeCloseTo(19_999.5, 2);
    expect(summary.bestYear).toBe(2023);
    expect(summary.bestYoyPct).toBeCloseTo(33.333333, 4);
    expect(summary.worstYear).toBe(2022);
    expect(summary.worstYoyPct).toBeCloseTo(-10.0, 2);
    expect(summary.lastUpdatedAt).toBe("2026-03-01T00:00:00.000Z");
  });
});

describe("buildYearEndChartSeries", () => {
  it("sorts ascending by year for charting", () => {
    const rows = buildYearEndAumRows(entries);
    const series = buildYearEndChartSeries(rows);

    expect(series.map((p) => p.year)).toEqual(["2021", "2022", "2023"]);
    expect(series[1].totalAum).toBe(90_000);
    expect(series[1].stocksEur).toBeNull();
  });
});

describe("buildLivePortfolioSnapshot", () => {
  const asOfDate = "2026-10-04";

  it("does not invent a cost value when every holding is missing its FX rate", () => {
    const snapshot = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: 0,
      holdings: [
        {
          symbol: "7203",
          assetClass: "equity",
          currency: "JPY",
          marketValueBase: null,
          marketValue: 1_200_000,
          costBasis: 900_000,
          fxMissing: true,
        },
        {
          symbol: "USD",
          assetClass: "cash",
          currency: "USD",
          marketValueBase: null,
          marketValue: 25_000,
          costBasis: 25_000,
          fxMissing: true,
        },
      ],
    });

    expect(snapshot.hasData).toBe(false);
    expect(snapshot.fxIncomplete).toBe(true);
    expect(snapshot.omittedCount).toBe(2);
    expect(snapshot.totalAum).toBe(0);
    expect(snapshot.stocksEur).toBe(0);
    expect(snapshot.cashEur).toBe(0);
  });

  it("keeps a converted holding and leaves the missing-rate holding out", () => {
    const snapshot = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: 100,
      holdings: [
        {
          symbol: "SAP",
          assetClass: "equity",
          currency: "EUR",
          marketValueBase: 100,
          marketValue: 100,
          costBasis: 80,
          fxMissing: false,
        },
        {
          symbol: "7203",
          assetClass: "equity",
          currency: "JPY",
          marketValueBase: null,
          marketValue: 1_200_000,
          costBasis: 900_000,
          fxMissing: true,
        },
      ],
    });

    expect(snapshot.hasData).toBe(true);
    expect(snapshot.fxIncomplete).toBe(true);
    expect(snapshot.omittedCount).toBe(1);
    expect(snapshot.totalAum).toBe(100);
    expect(snapshot.stocksEur).toBe(100);
  });

  it("still uses cost when the book has rates but no market value", () => {
    const snapshot = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: 0,
      holdings: [
        {
          symbol: "SAP",
          assetClass: "equity",
          currency: "EUR",
          marketValueBase: 0,
          marketValue: 0,
          costBasis: 80,
          fxMissing: false,
        },
      ],
    });

    expect(snapshot.hasData).toBe(true);
    expect(snapshot.fxIncomplete).toBe(false);
    expect(snapshot.omittedCount).toBe(0);
    expect(snapshot.totalAum).toBe(80);
    expect(snapshot.stocksEur).toBe(80);
  });

  it("does not add a missing-rate cost onto that fallback", () => {
    const snapshot = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: 0,
      holdings: [
        {
          symbol: "SAP",
          assetClass: "equity",
          currency: "EUR",
          marketValueBase: 0,
          marketValue: 0,
          costBasis: 80,
          fxMissing: false,
        },
        {
          symbol: "USD",
          assetClass: "cash",
          currency: "USD",
          marketValueBase: null,
          marketValue: 25_000,
          costBasis: 25_000,
          fxMissing: true,
        },
      ],
    });

    expect(snapshot.hasData).toBe(true);
    expect(snapshot.fxIncomplete).toBe(true);
    expect(snapshot.omittedCount).toBe(1);
    expect(snapshot.totalAum).toBe(80);
    expect(snapshot.cashEur).toBe(0);
    expect(snapshot.stocksEur).toBe(80);
  });

  it("converts an unpriced USD cost of 1000 at 0.92 into 920 EUR", () => {
    const byRate = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: 0,
      holdings: [
        {
          symbol: "AAPL",
          assetClass: "equity",
          currency: "USD",
          marketValueBase: null,
          marketValue: 0,
          costBasis: 1_000,
          fxRate: 0.92,
          fxMissing: false,
        },
      ],
    });

    expect(byRate.hasData).toBe(true);
    expect(byRate.fxIncomplete).toBe(false);
    expect(byRate.omittedCount).toBe(0);
    expect(byRate.totalAum).toBeCloseTo(920, 5);
    expect(byRate.stocksEur).toBeCloseTo(920, 5);

    const byBaseCost = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: 0,
      holdings: [
        {
          symbol: "AAPL",
          assetClass: "equity",
          currency: "USD",
          marketValueBase: null,
          marketValue: 0,
          costBasis: 1_000,
          costBasisBase: 920,
          fxRate: 0.5,
          fxMissing: false,
        },
      ],
    });

    expect(byBaseCost.totalAum).toBe(920);
    expect(byBaseCost.fxIncomplete).toBe(false);
  });

  it("leaves out a foreign cost when the base cost and the rate are both missing", () => {
    const snapshot = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: 0,
      holdings: [
        {
          symbol: "AAPL",
          assetClass: "equity",
          currency: "USD",
          marketValueBase: null,
          marketValue: 0,
          costBasis: 1_000,
          costBasisBase: null,
          fxRate: null,
          fxMissing: false,
        },
      ],
    });

    expect(snapshot.hasData).toBe(false);
    expect(snapshot.totalAum).toBe(0);
    expect(snapshot.fxIncomplete).toBe(true);
    expect(snapshot.omittedCount).toBe(1);
    expect(snapshot.stocksEur).toBe(0);
  });

  it("keeps a live snapshot when card debt exceeds cash assets", () => {
    const snapshot = buildLivePortfolioSnapshot({
      asOfDate,
      baseCurrency: "EUR",
      totalMarketValueBase: -500,
      holdings: [
        {
          symbol: "EUR",
          assetClass: "cash",
          currency: "EUR",
          accountType: "bank_cash",
          marketValueBase: 1000,
          marketValue: 1000,
          costBasis: 1000,
          fxMissing: false,
        },
        {
          symbol: "EUR",
          assetClass: "other",
          currency: "EUR",
          accountType: "credit_card",
          marketValueBase: -1500,
          marketValue: -1500,
          costBasis: -1500,
          fxMissing: false,
        },
      ],
    });

    expect(snapshot.hasData).toBe(true);
    expect(snapshot.totalAum).toBe(-500);
    expect(snapshot.cashEur).toBe(1000);
    expect(snapshot.stocksEur).toBe(0);
  });
});

describe("yearEndLeftOutNote", () => {
  it("shows the count on the prefill and keeps it on the saved year", () => {
    const live = {
      hasData: true,
      fxIncomplete: true,
      omittedCount: 2,
    };

    expect(yearEndLeftOutNote(live, false)).toEqual({
      count: 2,
      onPrefill: true,
      onSavedYear: false,
      onEmpty: false,
    });
    expect(yearEndLeftOutNote(live, true)).toEqual({
      count: 2,
      onPrefill: false,
      onSavedYear: true,
      onEmpty: false,
    });
  });

  it("gives the empty book a reason when every holding was left out", () => {
    expect(
      yearEndLeftOutNote(
        { hasData: false, fxIncomplete: true, omittedCount: 3 },
        false,
      ),
    ).toEqual({
      count: 3,
      onPrefill: false,
      onSavedYear: false,
      onEmpty: true,
    });
  });

  it("stays quiet when every holding converted", () => {
    expect(
      yearEndLeftOutNote(
        { hasData: true, fxIncomplete: false, omittedCount: 0 },
        false,
      ),
    ).toEqual({
      count: 0,
      onPrefill: false,
      onSavedYear: false,
      onEmpty: false,
    });
  });
});

describe("year-end left-out copy", () => {
  const locales = [
    "en",
    "de",
    "es",
    "fr",
    "it",
    "pt",
    "nl",
    "da",
    "pl",
    "el",
    "ru",
  ] as const;

  function leftOutTemplate(locale: string): string {
    const messages = JSON.parse(
      readFileSync(
        path.join(process.cwd(), "messages", `${locale}.json`),
        "utf8",
      ),
    ) as { reports: { aum: { snapshot: { leftOut: string } } } };
    return messages.reports.aum.snapshot.leftOut;
  }

  function applyPlural(
    template: string,
    count: number,
    locale: string,
  ): string {
    const category = new Intl.PluralRules(locale).select(count);
    const branches = new Map<string, string>();
    for (const match of template.matchAll(/(\w+)\s*\{([^}]*)\}/g)) {
      branches.set(match[1] ?? "", match[2] ?? "");
    }
    const text = branches.get(category) ?? branches.get("other");
    expect(text).toBeTruthy();
    return (text ?? "").replaceAll("#", String(count));
  }

  it("says how many holdings were left out, in every locale", () => {
    for (const locale of locales) {
      const template = leftOutTemplate(locale);
      expect(template).toContain("{count, plural,");
      expect(template.endsWith(".")).toBe(false);
      expect(applyPlural(template, 1, locale)).toContain("1");
      expect(applyPlural(template, 2, locale)).toContain("2");
    }

    const de = leftOutTemplate("de");
    expect(de).toContain("Kurs");
    expect(de).toContain("Posten");
    expect(de).not.toMatch(/\bSie\b/);
    expect(applyPlural(de, 2, "de")).toContain("2 Posten");

    const ru = leftOutTemplate("ru");
    expect(ru).toContain("few {");
    expect(ru).toContain("many {");
    expect(ru).not.toMatch(/ты|тебе|твой/i);
    expect(applyPlural(ru, 1, "ru")).toContain("1 позиция");
    expect(applyPlural(ru, 2, "ru")).toContain("2 позиции");
    expect(applyPlural(ru, 5, "ru")).toContain("5 позиций");
    expect(applyPlural(ru, 21, "ru")).toContain("21 позиция");

    const pl = leftOutTemplate("pl");
    expect(pl).toContain("few {");
    expect(pl).toContain("many {");
    expect(applyPlural(pl, 1, "pl")).toContain("1 pozycja");
    expect(applyPlural(pl, 2, "pl")).toContain("2 pozycje");
    expect(applyPlural(pl, 5, "pl")).toContain("5 pozycji");

    expect(applyPlural(leftOutTemplate("en"), 1, "en")).toBe(
      "1 holding left out — rate or price missing",
    );
    expect(applyPlural(leftOutTemplate("en"), 2, "en")).toBe(
      "2 holdings left out — rate or price missing",
    );
    expect(applyPlural(leftOutTemplate("fr"), 1, "fr")).toContain("1 poste");
    expect(applyPlural(leftOutTemplate("fr"), 2, "fr")).toContain("2 postes");
  });

  it("shows that note on the prefill, the saved year, and the empty state", () => {
    const panel = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/reports/year-end-aum-panel.tsx",
      ),
      "utf8",
    );
    expect(panel).toContain("yearEndLeftOutNote");
    expect(panel).toContain("onPrefill");
    expect(panel).toContain("onSavedYear");
    expect(panel).toContain("onEmpty");
    expect(panel).toContain("snapshot.leftOut");
    expect(panel).toContain('data-testid="year-end-left-out"');
  });
});

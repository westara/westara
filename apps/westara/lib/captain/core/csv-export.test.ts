import { describe, expect, it } from "vitest";

import {
  budgetRowsToCsv,
  closedRowsToCsv,
  csvCell,
  dividendsRowsToCsv,
} from "@/lib/captain/core/csv-export";

describe("csv-export", () => {
  it("escapes quotes in cells", () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it("neutralizes formula-leading text but keeps numbers numeric", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("@SUM(A1)")).toBe('"\'@SUM(A1)"');
    expect(csvCell("+cmd|' /C calc'!A0")).toBe("\"'+cmd|' /C calc'!A0\"");
    expect(csvCell("-2+3")).toBe('"\'-2+3"');
    expect(csvCell("\tx")).toBe('"\'\tx"');
    expect(csvCell("\rx")).toBe('"\'\rx"');
    expect(csvCell(-12.5)).toBe('"-12.5"');
    expect(csvCell("-12,50")).toBe('"-12,50"');
    expect(csvCell("-1.234,56")).toBe('"-1.234,56"');
    expect(csvCell("+3.5%")).toBe('"+3.5%"');
    expect(csvCell("-")).toBe('"-"');
    expect(csvCell("Apple")).toBe('"Apple"');
  });

  it("exports closed rows with header", () => {
    const csv = closedRowsToCsv([
      {
        name: "MicroStrategy",
        symbol: "MSTR",
        accountName: "Brokerage",
        closeDate: "2026-01-15",
        openDate: "2025-10-01",
        sharesTotal: 10,
        avgCostPerShare: 400,
        avgSellPricePerShare: 520,
        pnlPerShare: 120,
        costBasis: 4000,
        feesTotal: 12,
        tradeTaxTotal: 50,
        proceeds: 5200,
        realizedPnl: 1200,
        realizedPct: 30,
        netPnlEur: 1138,
        dividendsNetEur: 0,
        dividendTaxTotal: 0,
        dividendYieldPct: 0,
        holdingDays: 90,
      },
    ]);
    expect(csv).toContain("Holding");
    expect(csv).toContain("MSTR");
  });

  it("exports dividend and budget rows", () => {
    expect(
      dividendsRowsToCsv([
        {
          name: "Apple",
          symbol: "AAPL",
          accountName: "Main Bank",
          paymentDate: "2026-03-01",
          grossEur: 42.5,
          withholdingTax: 5,
          netEur: 37.5,
          source: "logbook",
        },
      ]),
    ).toContain("AAPL");

    expect(
      budgetRowsToCsv([
        {
          year: 2026,
          month: 3,
          category: "Food",
          planned: 500,
          actual: 480,
          variance: 20,
        },
      ]),
    ).toContain("Food");
  });
});

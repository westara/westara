import { describe, expect, it } from "vitest";

import {
  computeDividendTotals,
  dividendDedupeKey,
  mapImportDividendRow,
  mapLogbookDividendRow,
  mergeDividendRows,
  summarizeDividendsByYear,
  topPayerForRows,
} from "@/lib/captain/reports/dividends-from-logbook-shared";

const baseMeta = {
  accountId: "acc-1",
  accountName: "Brokerage",
  accountColor: "#c9a227",
  paymentDate: "2024-06-15",
  amount: 100,
  currency: "EUR",
  amountEur: 100,
  withholdingTax: 15,
  notes: null as string | null,
  resolvedName: "Vanguard ETF",
};

describe("mergeDividendRows", () => {
  it("prefers logbook rows over duplicate import payments", () => {
    const logbook = [
      mapLogbookDividendRow({
        id: "log-1",
        symbol: "VUSA",
        name: null,
        ...baseMeta,
      }),
    ];
    const imported = [
      mapImportDividendRow({
        id: "imp-1",
        symbol: "VUSA",
        ...baseMeta,
      }),
    ];

    const merged = mergeDividendRows(logbook, imported);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.source).toBe("logbook");
    expect(merged[0]?.id).toBe("log-1");
  });

  it("keeps import-only rows when logbook has no match", () => {
    const imported = [
      mapImportDividendRow({
        id: "imp-1",
        symbol: "AAPL",
        ...baseMeta,
        paymentDate: "2023-01-10",
        amountEur: 42,
        withholdingTax: 5,
      }),
    ];

    const merged = mergeDividendRows([], imported);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.source).toBe("import");
    expect(merged[0]?.netEur).toBeCloseTo(37);
  });
});

describe("dividend aggregates", () => {
  it("rolls up gross, withholding, and net by year", () => {
    const rows = [
      mapLogbookDividendRow({
        id: "1",
        symbol: "VUSA",
        name: null,
        ...baseMeta,
      }),
      mapLogbookDividendRow({
        id: "2",
        symbol: "VUSA",
        name: null,
        ...baseMeta,
        paymentDate: "2024-09-01",
        amountEur: 50,
        withholdingTax: 0,
      }),
      mapLogbookDividendRow({
        id: "3",
        symbol: "AAPL",
        name: null,
        ...baseMeta,
        paymentDate: "2023-03-01",
        amountEur: 20,
        withholdingTax: 2,
      }),
    ];

    const totals = computeDividendTotals(rows);
    expect(totals.grossEur).toBeCloseTo(170);
    expect(totals.withholdingEur).toBeCloseTo(17);
    expect(totals.netEur).toBeCloseTo(153);
    expect(totals.uniqueSymbols).toBe(2);

    const years = summarizeDividendsByYear(rows);
    expect(years).toHaveLength(2);
    expect(years[0]?.year).toBe(2024);
    expect(years[0]?.netEur).toBeCloseTo(135);
    expect(years[0]?.topSymbol).toBe("VUSA");
  });

  it("picks the top payer by net income", () => {
    const rows = [
      mapLogbookDividendRow({
        id: "1",
        symbol: "VUSA",
        name: null,
        ...baseMeta,
        amountEur: 80,
        withholdingTax: 0,
      }),
      mapLogbookDividendRow({
        id: "2",
        symbol: "AAPL",
        name: null,
        ...baseMeta,
        amountEur: 60,
        withholdingTax: 0,
      }),
    ];

    expect(topPayerForRows(rows)?.symbol).toBe("VUSA");
    expect(rows[0] && dividendDedupeKey(rows[0])).toContain("acc-1");
  });
});

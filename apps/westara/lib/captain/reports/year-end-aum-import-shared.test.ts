import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildImportCommitRows,
  formatYearEndImportPreviewSummary,
  mergeExistingYearsAfterCommit,
  parseYearEndAumCsv,
  parseYearEndAumFile,
  resolveImportRowStatus,
  summarizeImportResult,
  summarizeYearEndImportPreview,
  YEAR_END_AUM_EXAMPLE_CSV,
  YEAR_END_AUM_HELP_HREF,
} from "@/lib/captain/reports/year-end-aum-import-shared";

describe("YEAR_END_AUM_HELP_HREF", () => {
  it("opens the year-end wealth article", () => {
    expect(YEAR_END_AUM_HELP_HREF).toBe("/help?item=accounts-year-end-aum");
  });
});

describe("parseYearEndAumCsv", () => {
  it("parses year-end breakdown rows from CSV", () => {
    const csv = `Year,Stocks,BTC,Cash,Tax Refund,Total AUM
2021,80000.25,0,20000.25,0,100000.5
2022,,,,,90000`;

    const preview = parseYearEndAumCsv(csv);
    expect(preview.rows).toHaveLength(2);
    expect(preview.rows[0].year).toBe(2021);
    expect(preview.rows[0].totalAum).toBeCloseTo(100_000.5, 2);
    expect(preview.rows[1].totalAum).toBe(90_000);
    expect(preview.rows[1].stocksEur).toBeNull();
  });

  it("parses the public example CSV used for download", () => {
    const preview = parseYearEndAumCsv(YEAR_END_AUM_EXAMPLE_CSV);
    expect(preview.errors).toEqual([]);
    expect(preview.rows).toHaveLength(4);
    expect(preview.rows.map((row) => row.year)).toEqual([
      2022, 2023, 2024, 2025,
    ]);
    expect(preview.rows[0]?.totalAum).toBe(24_800);
    expect(preview.rows[1]?.taxRefundEur).toBe(1180);
    expect(preview.rows[3]?.btcEur).toBe(0);
  });

  it("keeps public/examples file in sync with YEAR_END_AUM_EXAMPLE_CSV", () => {
    const onDisk = readFileSync(
      resolve(process.cwd(), "public/examples/year-end-aum-example.csv"),
      "utf8",
    );
    expect(onDisk.replace(/\r\n/g, "\n").trim()).toBe(
      YEAR_END_AUM_EXAMPLE_CSV.replace(/\r\n/g, "\n").trim(),
    );
  });

  it("rejects excel via parseYearEndAumFile", () => {
    const preview = parseYearEndAumFile(new ArrayBuffer(8), "aum.xlsx");
    expect(preview.rows).toHaveLength(0);
    expect(preview.errors[0]).toMatch(/CSV|Westara import JSON/i);
  });

  it("parses Year-end AUM sheet from Westara import JSON template", () => {
    const buf = readFileSync(
      resolve(process.cwd(), "fixtures/Westara-Import-Template.json"),
    );
    const ab = buf.buffer.slice(
      buf.byteOffset,
      buf.byteOffset + buf.byteLength,
    );
    const preview = parseYearEndAumFile(ab, "Westara-Import-Template.json");
    expect(preview.errors).toEqual([]);
    expect(preview.sheetName).toBe("Year-end AUM");
    expect(preview.rows).toHaveLength(4);
    expect(preview.rows.map((row) => row.year)).toEqual([
      2022, 2023, 2024, 2025,
    ]);
    expect(preview.rows[0]?.totalAum).toBe(21_000);
  });
});

describe("import preview helpers", () => {
  it("summarizes new vs update counts", () => {
    const rows = [
      {
        year: 2022,
        asOfDate: "2022-12-31",
        stocksEur: 1,
        btcEur: null,
        cashEur: null,
        taxRefundEur: null,
        totalAum: 1,
        sourceRow: 2,
      },
      {
        year: 2023,
        asOfDate: "2023-12-31",
        stocksEur: 2,
        btcEur: null,
        cashEur: null,
        taxRefundEur: null,
        totalAum: 2,
        sourceRow: 3,
      },
    ];
    const summary = summarizeYearEndImportPreview(rows, new Set([2022]));
    expect(summary).toEqual({ total: 2, newCount: 1, updateCount: 1 });
    expect(formatYearEndImportPreviewSummary(summary, "CSV")).toContain("CSV");
  });

  it("resolves row status with overrides", () => {
    expect(resolveImportRowStatus(2022, new Set([2022]), "update")).toEqual({
      action: "upsert",
      statusKey: "update",
    });
    expect(resolveImportRowStatus(2022, new Set([2022]), "skip")).toEqual({
      action: "skip",
      statusKey: "skip",
    });
    expect(
      resolveImportRowStatus(2024, new Set([2022]), "update", "skip"),
    ).toEqual({ action: "skip", statusKey: "skip" });
  });

  it("builds commit rows and merges years after commit", () => {
    const rows = [
      {
        year: 2022,
        asOfDate: "2022-12-31",
        stocksEur: 1,
        btcEur: null,
        cashEur: null,
        taxRefundEur: null,
        totalAum: 1,
        sourceRow: 2,
      },
      {
        year: 2023,
        asOfDate: "2023-12-31",
        stocksEur: 2,
        btcEur: null,
        cashEur: null,
        taxRefundEur: null,
        totalAum: 2,
        sourceRow: 3,
      },
    ];
    const existing = new Set([2022]);
    const commit = buildImportCommitRows(rows, existing, "update");
    expect(commit.filter((r) => r.action === "upsert")).toHaveLength(2);
    const next = mergeExistingYearsAfterCommit(existing, rows, "update");
    expect(next.has(2023)).toBe(true);
    expect(summarizeImportResult(commit, existing)).toMatchObject({
      total: 2,
    });
  });
});

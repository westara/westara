import { describe, expect, it } from "vitest";

import type { ImportRowManifestEntry } from "@/lib/captain/core/types";
import {
  countsFromManifest,
  filterRowManifest,
  importableRowCount,
  summarizeRowManifest,
} from "@/lib/captain/import/import-row-manifest-shared";

const ZEROS = {
  accounts: 0,
  holdings: 0,
  transactions: 0,
  closedPositions: 0,
  dividends: 0,
  budgetEntries: 0,
  aumSnapshots: 0,
  momentumSignals: 0,
};

describe("import row manifest", () => {
  it("summarizes only selected sheets, in catalogue order", () => {
    const entries: ImportRowManifestEntry[] = [
      {
        sheet: "transactions",
        row: 3,
        status: "clean",
        flags: [],
        summary: "hidden",
        willImport: true,
      },
      {
        sheet: "dividends",
        row: 2,
        status: "skipped",
        flags: [],
        summary: "skip",
        willImport: false,
      },
      {
        sheet: "accounts",
        row: 2,
        status: "clean",
        flags: [],
        summary: "ok",
        willImport: true,
      },
    ];
    const summary = summarizeRowManifest(entries, [
      "dividends",
      "accounts",
      "holdings",
    ]);
    expect(summary.stats).toEqual({
      clean: 1,
      info: 0,
      suspicious: 0,
      skipped: 1,
      importing: 1,
    });
    expect(summary.bySheet.map((row) => row.sheet)).toEqual([
      "accounts",
      "dividends",
    ]);
    expect(summary.bySheet.map((row) => row.label)).toEqual([
      "sheets.accounts",
      "sheets.dividends",
    ]);
    expect(filterRowManifest(entries, ["accounts"])).toEqual([entries[2]]);
    expect(
      countsFromManifest(filterRowManifest(entries, ["accounts"])),
    ).toEqual({
      ...ZEROS,
      accounts: 1,
    });
  });

  it("prefers the manifest over fallback totals, including an empty one", () => {
    const fallback = { ...ZEROS, accounts: 4 };
    expect(importableRowCount(fallback)).toBe(4);
    expect(importableRowCount({ ...fallback, rowManifest: [] })).toBe(0);
    expect(
      importableRowCount({
        ...fallback,
        rowManifest: [
          {
            sheet: "accounts",
            row: 2,
            status: "skipped",
            flags: [],
            summary: "skip",
            willImport: false,
          },
        ],
      }),
    ).toBe(0);
    expect(summarizeRowManifest([], ["transactions"])).toEqual({
      stats: { clean: 0, info: 0, suspicious: 0, skipped: 0, importing: 0 },
      bySheet: [],
    });
    expect(filterRowManifest([], ["transactions"])).toEqual([]);
    expect(countsFromManifest([])).toEqual(ZEROS);
  });
});

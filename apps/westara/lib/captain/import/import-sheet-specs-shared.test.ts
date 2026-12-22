import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { ImportSheetInfo, ImportSheetKey } from "@/lib/captain/core/types";
import {
  countsFromManifest,
  filterRowManifest,
  importableRowCount,
  summarizeRowManifest,
} from "@/lib/captain/import/import-row-manifest-shared";
import {
  resolveSheetKeyFromTab,
  SHEET_SPECS,
} from "@/lib/captain/import/import-sheet-specs-shared";

const SHEET_KEYS: ImportSheetKey[] = [
  "accounts",
  "holdings",
  "transactions",
  "closed",
  "dividends",
  "budget",
  "aum",
  "momentum",
];

function sheet(overrides: Partial<ImportSheetInfo> = {}): ImportSheetInfo {
  return {
    key: "holdings",
    label: "sheets.holdings",
    required: false,
    status: "found",
    tabName: "Holdings",
    rowCount: 1,
    ...overrides,
  };
}

describe("import sheet specs", () => {
  it("lists every sheet key once, in stable order", () => {
    expect(SHEET_SPECS.map((spec) => spec.key)).toEqual(SHEET_KEYS);
    expect(new Set(SHEET_SPECS.map((spec) => spec.key)).size).toBe(
      SHEET_KEYS.length,
    );
    for (const spec of SHEET_SPECS) {
      expect(spec.required).toBe(false);
      expect(spec.labelKey.startsWith("sheets.")).toBe(true);
      expect(spec.aliases.length).toBeGreaterThan(0);
      expect(spec.aliases.every((alias) => alias === alias.toLowerCase())).toBe(
        true,
      );
    }
  });

  it("rejects a blank tab and the workbook label", () => {
    const sheets = [sheet()];
    expect(resolveSheetKeyFromTab("", sheets)).toBeNull();
    expect(resolveSheetKeyFromTab("   ", sheets)).toBeNull();
    expect(resolveSheetKeyFromTab("workbook", sheets)).toBeNull();
    expect(resolveSheetKeyFromTab("  Workbook  ", sheets)).toBeNull();
    expect(
      resolveSheetKeyFromTab("workbook", [sheet({ tabName: "Workbook" })]),
    ).toBeNull();
  });

  it("prefers an exact tab name over a later alias", () => {
    const sheets = [
      sheet({
        key: "budget",
        tabName: "Summary",
        label: "sheets.budget",
      }),
    ];
    expect(resolveSheetKeyFromTab(" Summary ", sheets)).toBe("budget");
    expect(resolveSheetKeyFromTab("summary", [])).toBe("aum");
  });

  it("matches aliases case-insensitively and keeps the first catalogue hit", () => {
    expect(resolveSheetKeyFromTab("My Log Export", [])).toBe("transactions");
    expect(resolveSheetKeyFromTab("ACCOUNT LOG", [])).toBe("accounts");
    expect(resolveSheetKeyFromTab("Closed Position", [])).toBe("closed");
    expect(resolveSheetKeyFromTab("signals", [])).toBe("momentum");
    expect(resolveSheetKeyFromTab("not a sheet", [])).toBeNull();
    expect(resolveSheetKeyFromTab("not a sheet", [sheet()])).toBeNull();
  });

  it("keeps the parent re-exports bound to these modules", async () => {
    const preview = await import("@/lib/captain/import/import-preview-shared");
    const audit = await import("@/lib/captain/import/import-row-audit-shared");
    expect(preview.SHEET_SPECS).toBe(SHEET_SPECS);
    expect(preview.resolveSheetKeyFromTab).toBe(resolveSheetKeyFromTab);
    expect(audit.summarizeRowManifest).toBe(summarizeRowManifest);
    expect(audit.filterRowManifest).toBe(filterRowManifest);
    expect(audit.countsFromManifest).toBe(countsFromManifest);
    expect(audit.importableRowCount).toBe(importableRowCount);

    const previewSource = readFileSync(
      new URL("./import-preview-shared.ts", import.meta.url),
      "utf8",
    );
    const auditSource = readFileSync(
      new URL("./import-row-audit-shared.ts", import.meta.url),
      "utf8",
    );
    expect(previewSource.includes("import-row-audit-shared")).toBe(false);
    expect(auditSource.includes("import-preview-shared")).toBe(false);
  });
});

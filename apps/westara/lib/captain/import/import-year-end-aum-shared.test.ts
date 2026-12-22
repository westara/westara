import { describe, expect, it } from "vitest";

import {
  hasImportableYearEndRows,
  importCommitBlockedByEmptyActivity,
  importWizardBlockedByDuplicates,
  relaxImportGateForYearEnd,
  yearEndAumExistingForPlan,
} from "@/lib/captain/import/import-year-end-aum-shared";
import { resolveReportsAccess } from "@/lib/captain/reports/reports-access-shared";
import type { YearEndAumImportRow } from "@/lib/captain/reports/year-end-aum-import-shared";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";

function snapshot(
  planId: EntitlementSnapshot["planId"],
  billingMode: EntitlementSnapshot["billingMode"],
): EntitlementSnapshot {
  const plan = getPlanDefinition(planId);
  return {
    planId,
    billingMode,
    features: { ...plan.features },
    quotas: { ...plan.quotas },
    supporterTier: "none",
    source: "plan",
  };
}

const YEAR_ROW: YearEndAumImportRow = {
  year: 2024,
  asOfDate: "2024-12-31",
  stocksEur: 1,
  btcEur: null,
  cashEur: null,
  taxRefundEur: null,
  totalAum: 1,
  sourceRow: 2,
};

describe("import-year-end-aum-shared", () => {
  it("hides stored years from Free and keeps them for Solo", () => {
    const stored = [2023, 2024];
    const free = resolveReportsAccess({
      saas: true,
      entitlements: snapshot("saas_free", "subscription"),
    });
    const solo = resolveReportsAccess({
      saas: true,
      entitlements: snapshot("saas_pro", "subscription"),
    });
    expect(free).toBe(false);
    expect(solo).toBe(true);

    const locked = yearEndAumExistingForPlan({
      rows: [YEAR_ROW],
      existingYears: stored,
      canViewReports: free,
    });
    expect(locked.existingYears).toEqual([]);
    expect(locked.summary).toEqual({ total: 1, newCount: 1, updateCount: 0 });

    const open = yearEndAumExistingForPlan({
      rows: [YEAR_ROW],
      existingYears: stored,
      canViewReports: solo,
    });
    expect(open.existingYears).toEqual([2023, 2024]);
    expect(open.summary).toEqual({ total: 1, newCount: 0, updateCount: 1 });
  });

  it("returns false for null, undefined, and empty previews", () => {
    expect(hasImportableYearEndRows(null)).toBe(false);
    expect(hasImportableYearEndRows(undefined)).toBe(false);
    expect(
      hasImportableYearEndRows({
        preview: { rows: [], sheetName: null, errors: [] },
        existingYears: [],
        summary: { total: 0, newCount: 0, updateCount: 0 },
      }),
    ).toBe(false);
  });

  it("returns true when preview rows exist", () => {
    const bundle = {
      preview: {
        rows: [
          {
            year: 2024,
            asOfDate: "2024-12-31",
            stocksEur: 800_000,
            btcEur: 100_000,
            cashEur: 100_000,
            taxRefundEur: null,
            totalAum: 1_000_000,
            sourceRow: 2,
          },
        ],
        sheetName: "Year-end AUM",
        errors: [],
      },
      existingYears: [2023],
      summary: { total: 1, newCount: 1, updateCount: 0 },
    };
    expect(hasImportableYearEndRows(bundle)).toBe(true);
  });

  it("relaxes empty-tab gates when year-end is ready", () => {
    expect(
      relaxImportGateForYearEnd(
        { ok: false, reason: { key: "noImportableRows" } },
        true,
      ).ok,
    ).toBe(true);
    expect(
      relaxImportGateForYearEnd(
        { ok: false, reason: { key: "noImportableRowsPickTab" } },
        true,
      ).ok,
    ).toBe(true);
    expect(
      relaxImportGateForYearEnd(
        { ok: false, reason: { key: "selectAtLeastOneTab" } },
        true,
      ).ok,
    ).toBe(true);
  });

  it("does not relax blocking gates or when year-end is off", () => {
    expect(
      relaxImportGateForYearEnd(
        { ok: false, reason: { key: "noImportableRows" } },
        false,
      ).ok,
    ).toBe(false);
    expect(
      relaxImportGateForYearEnd(
        {
          ok: false,
          reason: { key: "fixBlockingIssuesOne", params: { count: 1 } },
        },
        true,
      ).ok,
    ).toBe(false);
    expect(relaxImportGateForYearEnd({ ok: true }, true).ok).toBe(true);
  });

  it("keeps the wizard open when year-end is opted in over duplicate activity", () => {
    expect(
      importWizardBlockedByDuplicates({
        alreadyInLogbookCount: 3,
        yearEndReady: true,
      }),
    ).toBe(false);
    expect(
      importWizardBlockedByDuplicates({
        alreadyInLogbookCount: 3,
        yearEndReady: false,
      }),
    ).toBe(true);
    expect(
      importWizardBlockedByDuplicates({
        alreadyInLogbookCount: 0,
        yearEndReady: false,
      }),
    ).toBe(false);
    expect(
      importCommitBlockedByEmptyActivity({
        newTradeCount: 0,
        yearEndReady: true,
      }),
    ).toBe(false);
    expect(
      importCommitBlockedByEmptyActivity({
        newTradeCount: 0,
        yearEndReady: false,
      }),
    ).toBe(true);
    expect(
      importCommitBlockedByEmptyActivity({
        newTradeCount: null,
        yearEndReady: false,
      }),
    ).toBe(false);
  });
});

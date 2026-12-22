import { describe, expect, it } from "vitest";

import { isRealImportedOrSyncedBudgetImportHash } from "@/lib/captain/budget/budget-statement-activity-shared";

describe("isRealImportedOrSyncedBudgetImportHash", () => {
  it("counts file and bank sync hashes", () => {
    expect(isRealImportedOrSyncedBudgetImportHash("bankais:abc")).toBe(true);
    expect(isRealImportedOrSyncedBudgetImportHash("bankcsv:abc")).toBe(true);
    expect(isRealImportedOrSyncedBudgetImportHash("csv-custom-1")).toBe(true);
  });

  it("rejects manual, demo, starter, legacy, and reconcile rows", () => {
    expect(isRealImportedOrSyncedBudgetImportHash(null)).toBe(false);
    expect(isRealImportedOrSyncedBudgetImportHash(undefined)).toBe(false);
    expect(isRealImportedOrSyncedBudgetImportHash("")).toBe(false);
    expect(isRealImportedOrSyncedBudgetImportHash("   ")).toBe(false);
    expect(isRealImportedOrSyncedBudgetImportHash("demo:row-1")).toBe(false);
    expect(isRealImportedOrSyncedBudgetImportHash("Demo:row-1")).toBe(false);
    expect(
      isRealImportedOrSyncedBudgetImportHash("legacy-bucket:2026-01"),
    ).toBe(false);
    expect(isRealImportedOrSyncedBudgetImportHash("reconcile:drop:1")).toBe(
      false,
    );
    expect(isRealImportedOrSyncedBudgetImportHash("starter:shell")).toBe(false);
    expect(isRealImportedOrSyncedBudgetImportHash("  starter:shell")).toBe(
      false,
    );
  });
});

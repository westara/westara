import { describe, expect, it } from "vitest";

import {
  dividendImportHash,
  dividendLegacyMigrationHash,
  purgeDivimportHashesFromSet,
} from "@/lib/captain/reports/dividend-import-hash-shared";

describe("dividendImportHash", () => {
  it("is stable for the same payment", () => {
    const input = {
      accountId: "acc-1",
      symbol: "vusa",
      paymentDate: "2024-06-15",
      amountEur: 100,
    };
    expect(dividendImportHash(input)).toBe(dividendImportHash(input));
  });

  it("differs when amount changes", () => {
    const base = {
      accountId: "acc-1",
      symbol: "VUSA",
      paymentDate: "2024-06-15",
      amountEur: 100,
    };
    expect(dividendImportHash(base)).not.toBe(
      dividendImportHash({ ...base, amountEur: 101 }),
    );
  });
});

describe("dividendLegacyMigrationHash", () => {
  it("prefixes legacy row ids", () => {
    expect(dividendLegacyMigrationHash("abc-123")).toBe("divlegacy:abc-123");
  });
});

describe("purgeDivimportHashesFromSet", () => {
  it("clears only divimport hashes after a sheet wipe", () => {
    const existingHashes = new Set([
      "divimport:abc",
      "tximport:keep",
      "divimport:def",
    ]);
    purgeDivimportHashesFromSet(existingHashes);
    expect([...existingHashes]).toEqual(["tximport:keep"]);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  parseImportSourceAccount,
  parseVolksbankSourceAccount,
} from "@/lib/captain/import/import-source-account-shared";

const FIXTURE = join(
  import.meta.dirname,
  "fixtures/volksbank-depot-sample.csv",
);

describe("parseVolksbankSourceAccount", () => {
  it("reads depot number, holder, last 4, and period from the preamble", () => {
    const text = readFileSync(FIXTURE, "utf8");
    expect(parseVolksbankSourceAccount(text, "Depotumsaetze.csv")).toEqual({
      depotNumber: "12340042",
      holder: "Max Beispiel",
      ibanLast4: "0042",
      periodFrom: "2025-12-01",
      periodTo: "2026-06-30",
    });
  });

  it("falls back to a depot number in the filename", () => {
    const text = "Depotumsatzanzeige\nDepotinhaber;Max Beispiel\n";
    expect(
      parseVolksbankSourceAccount(text, "Depotumsaetze_12340042.csv"),
    ).toMatchObject({
      depotNumber: "12340042",
      holder: "Max Beispiel",
    });
  });

  it("returns null when the file has no identity", () => {
    expect(
      parseVolksbankSourceAccount("Date;Symbol\n", "trades.csv"),
    ).toBeNull();
  });
});

describe("parseImportSourceAccount", () => {
  it("drops a short depot number and a last-4 that is not four characters", () => {
    const parsed = parseImportSourceAccount({
      depotNumber: "42",
      holder: "Max Beispiel",
      ibanLast4: "42",
    });
    expect(parsed?.holder).toBe("Max Beispiel");
    expect(parsed?.depotNumber).toBeUndefined();
    expect(parsed?.ibanLast4).toBeUndefined();
  });
});

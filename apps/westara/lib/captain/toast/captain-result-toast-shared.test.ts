import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildPortfolioImportResultModel,
  captainResultDuration,
  captainResultLiveRole,
  captainResultNotesFromRunOn,
  formatCaptainPeriodRange,
  type PortfolioImportResultCopy,
  portfolioImportErrorCount,
  portfolioImportResultInputFromPersist,
} from "@/lib/captain/toast/captain-result-toast-shared";

const periods = [
  { year: 2026, month: 9 },
  { year: 2026, month: 10 },
];

describe("formatCaptainPeriodRange", () => {
  it("uses the UI language and collapses one year", () => {
    expect(formatCaptainPeriodRange(periods, "de-DE")).toBe("Sep–Okt 2026");
    expect(formatCaptainPeriodRange(periods, "en-GB")).toBe("Sep–Oct 2026");
    expect(formatCaptainPeriodRange(periods, "de-DE")).not.toContain("Oct");
  });

  it("keeps both years when the span crosses a year", () => {
    expect(
      formatCaptainPeriodRange(
        [
          { year: 2026, month: 12 },
          { year: 2027, month: 1 },
        ],
        "de-DE",
      ),
    ).toBe("Dez 2026–Jan 2027");
  });
});

describe("captainResultDuration", () => {
  it("uses an alert role only for the error tone", () => {
    expect(captainResultLiveRole("error")).toBe("alert");
    expect(captainResultLiveRole("warning")).toBe("status");
    expect(captainResultLiveRole("success")).toBe("status");
    expect(captainResultLiveRole("info")).toBe("status");
  });

  it("reads for 8 seconds, warns for 10, and keeps errors up", () => {
    expect(captainResultDuration("success")).toBe(8_000);
    expect(captainResultDuration("info")).toBe(8_000);
    expect(captainResultDuration("warning")).toBe(10_000);
    expect(captainResultDuration("error")).toBe(Number.POSITIVE_INFINITY);
    expect(captainResultDuration("warning", 30_000)).toBe(30_000);
  });
});

describe("captainResultNotesFromRunOn", () => {
  it("splits a mid-dot fact line", () => {
    expect(captainResultNotesFromRunOn("21 Ausgaben · Sep 2026")).toEqual([
      "21 Ausgaben",
      "Sep 2026",
    ]);
  });
});

const portfolioCopy: PortfolioImportResultCopy = {
  title: "Import complete",
  nothingTitle: "Nothing imported",
  addedLabel: (count) =>
    count === 1 ? "new activity row" : "new activity rows",
  skippedLabel: () => "already there, skipped",
  removedLabel: (count) =>
    count === 1 ? "position removed" : "positions removed",
  unknownAccountLabel: (count) =>
    count === 1
      ? "row skipped, account not on your list"
      : "rows skipped, account not on your list",
  missingFxLabel: (count) =>
    count === 1
      ? "row skipped, no exchange rate"
      : "rows skipped, no exchange rate",
  errorsLabel: (count) =>
    count === 1 ? "row not imported" : "rows not imported",
  yearNew: "Year-end new",
  yearUpdated: "Year-end updated",
  yearSkipped: "Year-end skipped",
};

function portfolioModel(
  input: Partial<Parameters<typeof buildPortfolioImportResultModel>[0]>,
) {
  return buildPortfolioImportResultModel(
    {
      transactions: 0,
      skipped: 0,
      positionsRemoved: 0,
      formatLocale: "en-GB",
      ...input,
    },
    portfolioCopy,
  );
}

describe("buildPortfolioImportResultModel", () => {
  it("shows an unknown-account skip when nothing was imported", () => {
    const model = portfolioModel({ unknownAccount: 2 });
    expect(model.tone).toBe("error");
    expect(model.title).toBe("Nothing imported");
    expect(model.hero).toBeUndefined();
    expect(model.support).toBeUndefined();
    expect(model.facts).toEqual([
      {
        label: "rows skipped, account not on your list",
        value: "2",
        tone: "warn",
      },
    ]);
  });

  it("shows a missing exchange-rate skip when nothing was imported", () => {
    const model = portfolioModel({ missingFx: 1 });
    expect(model.tone).toBe("error");
    expect(model.title).toBe("Nothing imported");
    expect(model.facts).toEqual([
      {
        label: "row skipped, no exchange rate",
        value: "1",
        tone: "warn",
      },
    ]);
  });

  it("shows rows that failed to import when nothing was imported", () => {
    const model = portfolioModel({ errors: 3 });
    expect(model.tone).toBe("error");
    expect(model.facts).toEqual([
      { label: "rows not imported", value: "3", tone: "warn" },
    ]);
  });

  it("shows duplicates as the only figure when they are the only skip", () => {
    const model = portfolioModel({ skipped: 4 });
    expect(model.tone).toBe("error");
    expect(model.title).toBe("Nothing imported");
    expect(model.hero).toBeUndefined();
    expect(model.support).toEqual({
      figure: "4",
      label: "already there, skipped",
    });
    expect(model.facts).toEqual([]);
  });

  it("keeps imported rows and lists every skip bucket", () => {
    const model = portfolioModel({
      transactions: 4,
      skipped: 5,
      unknownAccount: 2,
      missingFx: 1,
      errors: 1,
    });
    expect(model.tone).toBe("error");
    expect(model.title).toBe("Import complete");
    expect(model.hero).toEqual({ figure: "4", label: "new activity rows" });
    expect(model.support).toEqual({
      figure: "5",
      label: "already there, skipped",
    });
    expect(model.facts).toEqual([
      {
        label: "rows skipped, account not on your list",
        value: "2",
        tone: "warn",
      },
      { label: "row skipped, no exchange rate", value: "1", tone: "warn" },
      { label: "row not imported", value: "1", tone: "warn" },
    ]);
  });

  it("warns when rows imported and a skip is not a persist error", () => {
    const model = portfolioModel({
      transactions: 4,
      skipped: 5,
      unknownAccount: 2,
      missingFx: 1,
    });
    expect(model.tone).toBe("warning");
    expect(model.title).toBe("Import complete");
  });

  it("stays a plain success when every row imported", () => {
    const model = portfolioModel({ transactions: 4, positionsRemoved: 1 });
    expect(model.tone).toBe("success");
    expect(model.title).toBe("Import complete");
    expect(model.hero?.figure).toBe("4");
    expect(model.support).toBeUndefined();
    expect(model.facts).toEqual([{ label: "position removed", value: "1" }]);
  });

  it("warns when year-end rows imported and an exchange rate was missing", () => {
    const model = portfolioModel({
      yearEnd: { imported: 2, updated: 0, skipped: 0 },
      missingFx: 1,
    });
    expect(model.tone).toBe("warning");
    expect(model.hero).toEqual({ figure: "2", label: "Year-end new" });
    expect(model.facts).toEqual([
      { label: "row skipped, no exchange rate", value: "1", tone: "warn" },
    ]);
  });

  it("shows an empty error card when nothing was imported and nothing was skipped", () => {
    const model = portfolioModel({});
    expect(model.tone).toBe("error");
    expect(model.title).toBe("Nothing imported");
    expect(model.hero).toBeUndefined();
    expect(model.support).toBeUndefined();
    expect(model.facts).toEqual([]);
  });

  it("warns when holdings imported and an account was unknown", () => {
    const model = portfolioModel({ holdings: 3, unknownAccount: 1 });
    expect(model.tone).toBe("warning");
    expect(model.title).toBe("Import complete");
    expect(model.hero).toBeUndefined();
    expect(model.facts?.[0]?.tone).toBe("warn");
  });

  it("subtracts missing-FX warnings from the error bucket", () => {
    expect(portfolioImportErrorCount({ errorsLength: 4, missingFx: 1 })).toBe(
      3,
    );
    const input = portfolioImportResultInputFromPersist(
      {
        counts: {
          transactions: 0,
          transactionsSkipped: 0,
          holdingsRemoved: 0,
          holdings: 0,
          rowsSkippedUnknownAccount: 2,
          rowsSkippedMissingFx: 1,
        },
        errors: [{}, {}, {}],
      },
      "en-GB",
    );
    expect(input.errors).toBe(2);
    expect(input.unknownAccount).toBe(2);
    expect(input.missingFx).toBe(1);
  });
});

describe("result toast catalogs", () => {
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
  ];
  const dir = join(
    dirname(fileURLToPath(import.meta.url)),
    "../../../messages",
  );

  it("has plural result labels in every locale", () => {
    for (const locale of locales) {
      const data = JSON.parse(
        readFileSync(join(dir, `${locale}.json`), "utf8"),
      );
      expect(data.bankCsv.toasts.resultNewLabel).toContain("plural");
      expect(data.bankCsv.toasts.resultUnreadableLabel).toContain("plural");
      expect(data.bankCsv.toasts.resultFailedLabel).toContain("plural");
      expect(data.bankCsv.toasts.resultNewLabel).not.toContain("#");
      expect(data.import.toasts.resultAdded).toContain("plural");
      expect(data.import.toasts.resultNothingTitle.length).toBeGreaterThan(0);
      expect(data.import.toasts.resultUnknownAccount).toContain("plural");
      expect(data.import.toasts.resultMissingFx).toContain("plural");
      expect(data.import.toasts.resultErrors).toContain("plural");
      expect(data.reports.aum.toasts.resultTitle.length).toBeGreaterThan(0);
      expect(data.bankCsv.toasts.resultCashAsOf).toContain("{date}");
    }
    const de = JSON.parse(readFileSync(join(dir, "de.json"), "utf8"));
    expect(de.bankCsv.toasts.resultReady).toBe("Import fertig");
    expect(de.bankCsv.toasts.resultViewBookings).toBe("Buchungen ansehen");
    expect(de.bankCsv.toasts.resultNewLabel).toContain("Buchung");
    expect(de.bankCsv.toasts.resultFailedLabel).toContain("Buchung");
    const ru = JSON.parse(readFileSync(join(dir, "ru.json"), "utf8"));
    expect(ru.bankCsv.toasts.resultNewLabel).toContain("few");
    expect(ru.bankCsv.toasts.resultNewLabel).toContain("many");
    expect(de.bankCsv.toasts.resultUnreadableLabel).not.toMatch(/\bSie\b/);
    expect(de.import.toasts.resultUnknownAccount).toContain("bei dir");
    expect(de.import.toasts.resultUnknownAccount).not.toMatch(/\bSie\b/);
    expect(ru.import.toasts.resultUnknownAccount).toContain("few");
    expect(ru.import.toasts.resultErrors).toContain("many");
    const pl = JSON.parse(readFileSync(join(dir, "pl.json"), "utf8"));
    expect(pl.import.toasts.resultMissingFx).toContain("few");
    expect(pl.import.toasts.resultMissingFx).toContain("many");
  });
});

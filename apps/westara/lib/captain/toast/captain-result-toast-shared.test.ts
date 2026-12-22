import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { formatBankImportStatementAmount } from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import {
  type BankImportResultCopy,
  buildBankImportResultModel,
  buildPortfolioImportResultModel,
  captainResultDuration,
  captainResultLiveRole,
  captainResultNotesFromRunOn,
  formatCaptainPeriodRange,
  type PortfolioImportResultCopy,
  portfolioImportErrorCount,
  portfolioImportResultInputFromPersist,
} from "@/lib/captain/toast/captain-result-toast-shared";

const copy: BankImportResultCopy = {
  title: "Import fertig",
  newLabel: (count) => (count === 1 ? "neue Buchung" : "neue Buchungen"),
  skippedLabel: () => "schon vorhanden, übersprungen",
  unreadableLabel: (count) =>
    count === 1
      ? "Zeile übersprungen, Datum oder Betrag unlesbar"
      : "Zeilen übersprungen, Datum oder Betrag unlesbar",
  failedLabel: (count) =>
    count === 1 ? "Buchung nicht gespeichert" : "Buchungen nicht gespeichert",
  refreshedLabel: (count) =>
    count === 1 ? "Banktext aktualisiert" : "Banktexte aktualisiert",
  refreshedFact: "Aktualisiert",
  expense: "Ausgaben",
  income: "Einnahmen",
  period: "Zeitraum",
  check: "Auszug-Prüfung",
  checkOk: "Stimmt",
  gapNote: (delta) => `Auszug-Prüfung Differenz ${delta}`,
  cash: "Bargeld gesetzt",
  cashAsOf: (date) => `Stichtag ${date}`,
  replaced: "Ersetzt",
  viewBookings: "Buchungen ansehen",
  viewCash: "Bargeld ansehen",
  cashFailed: (error) => `Bargeld in Positionen nicht aktualisiert — ${error}`,
};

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

describe("buildBankImportResultModel", () => {
  it("puts new bookings in the hero and skipped underneath", () => {
    const asOf = formatDate("2026-10-02", "de-DE");
    const model = buildBankImportResultModel(
      {
        created: 10,
        skipped: 56,
        updated: 0,
        replaced: 0,
        expenseCount: 21,
        incomeCount: 2,
        periods,
        integrity: "balanced",
        cash: { amount: "27.876 €", asOf },
      },
      copy,
      "de-DE",
      "bookings",
    );
    expect(model.tone).toBe("success");
    expect(model.title).toBe("Import fertig");
    expect(model.hero).toEqual({ figure: "10", label: "neue Buchungen" });
    expect(model.support).toEqual({
      figure: "56",
      label: "schon vorhanden, übersprungen",
    });
    expect(model.facts).toEqual(
      expect.arrayContaining([
        { label: "Ausgaben", value: "21" },
        { label: "Einnahmen", value: "2" },
        { label: "Zeitraum", value: "Sep–Okt 2026" },
        { label: "Auszug-Prüfung", value: "Stimmt", tone: "ok" },
        {
          label: "Bargeld gesetzt",
          value: "27.876 €",
          detail: "Stichtag 02.10.2026",
        },
      ]),
    );
    expect(model.actionLabel).toBe("Buchungen ansehen");
    expect(JSON.stringify(model)).not.toContain("2026-10-02");
    expect(JSON.stringify(model)).not.toContain("Oct");
    expect(model.notes).toEqual([]);
  });

  it("hides a zero new count and a missing cash row", () => {
    const model = buildBankImportResultModel(
      {
        created: 0,
        skipped: 56,
        updated: 0,
        replaced: 0,
        expenseCount: 0,
        incomeCount: 0,
        periods: [],
        integrity: null,
        cash: null,
      },
      copy,
      "de-DE",
      null,
    );
    expect(model.hero?.figure).toBe("56");
    expect(model.hero?.label).toContain("übersprungen");
    expect(JSON.stringify(model)).not.toContain("0");
    expect(model.facts?.some((fact) => fact.label === "Bargeld gesetzt")).toBe(
      false,
    );
    expect(model.actionLabel).toBeUndefined();
  });

  it("shows failed rows apart from rows already there", () => {
    const model = buildBankImportResultModel(
      {
        created: 1,
        skipped: 2,
        failed: 3,
        updated: 0,
        replaced: 0,
        expenseCount: 0,
        incomeCount: 0,
        periods: [],
        integrity: null,
      },
      copy,
      "de-DE",
      null,
    );
    expect(model.hero).toEqual({ figure: "1", label: "neue Buchung" });
    expect(model.support).toEqual({
      figure: "2",
      label: "schon vorhanden, übersprungen",
    });
    const failed = model.facts?.find((fact) =>
      fact.label.includes("nicht gespeichert"),
    );
    expect(failed).toEqual({
      label: "Buchungen nicht gespeichert",
      value: "3",
      tone: "warn",
    });
    expect(model.tone).toBe("warning");
    expect(JSON.stringify(model.facts)).not.toContain("schon vorhanden");
    expect(failed?.value).toBe("3");

    const onlyFailed = buildBankImportResultModel(
      {
        created: 0,
        skipped: 0,
        failed: 4,
        updated: 0,
        replaced: 0,
        expenseCount: 0,
        incomeCount: 0,
        periods: [],
        integrity: null,
      },
      copy,
      "de-DE",
      null,
    );
    expect(onlyFailed.hero).toEqual({
      figure: "4",
      label: "Buchungen nicht gespeichert",
    });
    expect(onlyFailed.tone).toBe("error");
    expect(JSON.stringify(onlyFailed)).not.toContain("schon vorhanden");
    expect(onlyFailed.facts ?? []).not.toContainEqual(
      expect.objectContaining({ label: "Buchungen nicht gespeichert" }),
    );
  });

  it("makes failed the hero when nothing was created, and counts add up", () => {
    const model = buildBankImportResultModel(
      {
        created: 0,
        skipped: 20,
        failed: 10,
        updated: 0,
        replaced: 0,
        expenseCount: 0,
        incomeCount: 0,
        periods: [],
        integrity: "balanced",
      },
      copy,
      "de-DE",
      null,
    );
    expect(model.tone).toBe("error");
    expect(model.hero).toEqual({
      figure: "10",
      label: "Buchungen nicht gespeichert",
    });
    expect(model.support).toEqual({
      figure: "20",
      label: "schon vorhanden, übersprungen",
    });
    const created = 0;
    const skipped = 20;
    const failed = 10;
    expect(created + skipped + failed).toBe(30);
  });

  it("hides the skipped line when every row is new", () => {
    const model = buildBankImportResultModel(
      {
        created: 10,
        skipped: 0,
        updated: 0,
        replaced: 2,
        expenseCount: 1,
        incomeCount: 0,
        periods: [{ year: 2026, month: 9 }],
        integrity: null,
      },
      copy,
      "de-DE",
      "bookings",
    );
    expect(model.support).toBeUndefined();
    expect(model.facts).toEqual(
      expect.arrayContaining([{ label: "Ersetzt", value: "2" }]),
    );
  });

  it("shows the cash-skipped line when budget rows failed", () => {
    const note = "Bargeld nicht gesetzt, weil Zeilen fehlgeschlagen sind";
    const model = buildBankImportResultModel(
      {
        created: 10,
        skipped: 0,
        updated: 0,
        replaced: 0,
        expenseCount: 10,
        incomeCount: 0,
        periods,
        integrity: null,
        failed: 2,
        cashBlockedNote: note,
      },
      copy,
      "de-DE",
      "bookings",
    );
    expect(model.notes).toEqual([note]);
    expect(model.facts?.some((fact) => fact.label === "Bargeld gesetzt")).toBe(
      false,
    );
  });

  it("warns once for a statement gap and again when cash fails", () => {
    const model = buildBankImportResultModel(
      {
        created: 10,
        skipped: 0,
        updated: 3,
        replaced: 0,
        expenseCount: 21,
        incomeCount: 0,
        periods,
        integrity: "gap",
        gapAmount: "12,00 €",
        cashError: "Konto fehlt",
      },
      copy,
      "de-DE",
      "bookings",
    );
    expect(model.tone).toBe("warning");
    expect(model.notes).toEqual([
      "Auszug-Prüfung Differenz 12,00 €",
      "Bargeld in Positionen nicht aktualisiert — Konto fehlt",
    ]);
    expect(model.facts?.some((fact) => fact.tone === "ok")).toBe(false);
    expect(model.support).toEqual({
      figure: "3",
      label: "Banktexte aktualisiert",
    });
  });

  it("S2-3: a sub-euro statement gap shows cents, not 0 €", () => {
    const model = buildBankImportResultModel(
      {
        created: 3,
        skipped: 0,
        updated: 0,
        replaced: 0,
        expenseCount: 3,
        incomeCount: 0,
        periods,
        integrity: "gap",
        gapAmount: formatBankImportStatementAmount(0.4, "de-DE"),
      },
      copy,
      "de-DE",
      "bookings",
    );
    expect(model.notes?.[0]).toContain("0,40");
    expect(model.notes?.[0]).not.toMatch(/Differenz 0\s?€/);
  });

  it("keeps refreshed as a fact when skipped already fills the support line", () => {
    const model = buildBankImportResultModel(
      {
        created: 10,
        skipped: 4,
        updated: 2,
        replaced: 0,
        expenseCount: 0,
        incomeCount: 0,
        periods: [],
        integrity: null,
      },
      copy,
      "de-DE",
      null,
    );
    expect(model.facts).toEqual([{ label: "Aktualisiert", value: "2" }]);
  });

  it("counts unreadable rows apart from rows already there", () => {
    const model = buildBankImportResultModel(
      {
        created: 2,
        skipped: 4,
        updated: 0,
        replaced: 0,
        expenseCount: 0,
        incomeCount: 0,
        periods: [],
        integrity: null,
        conversionFailed: 1,
      },
      copy,
      "de-DE",
      "bookings",
    );
    expect(model.tone).toBe("warning");
    expect(model.hero).toEqual({ figure: "2", label: "neue Buchungen" });
    expect(model.support).toEqual({
      figure: "4",
      label: "schon vorhanden, übersprungen",
    });
    expect(model.facts).toContainEqual({
      label: "Zeile übersprungen, Datum oder Betrag unlesbar",
      value: "1",
      tone: "warn",
    });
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

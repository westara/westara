import { describe, expect, it } from "vitest";

import { CashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import {
  formatImportApiErrorForLocale,
  formatImportApiMessageForLocale,
  formatImportCashLogbookNameForLocale,
  formatImportCashLogbookNotesForLocale,
  formatImportCashSnapshotErrorForLocale,
  formatImportPrepNoticeForLocale,
  formatImportRateLimitErrorForLocale,
  formatImportValidationErrorForLocale,
} from "@/lib/captain/import/import-copy-server";

describe("formatImportApiErrorForLocale", () => {
  it("returns German missing-file copy", () => {
    expect(formatImportApiErrorForLocale("de", "missingFile")).toBe(
      "Datei fehlt",
    );
  });

  it("normalizes de-DE to German messages", () => {
    expect(formatImportApiErrorForLocale("de-DE", "missingFile")).toBe(
      "Datei fehlt",
    );
  });

  it("interpolates file size limit", () => {
    expect(
      formatImportApiErrorForLocale("en", "fileTooLarge", { limit: "10 MB" }),
    ).toBe("File exceeds 10 MB limit");
  });
});

describe("formatImportApiMessageForLocale", () => {
  it("returns portfolio-specific started message", () => {
    expect(
      formatImportApiMessageForLocale("en", "portfolioImportStarted"),
    ).toBe("Portfolio import started");
  });
});

describe("formatImportValidationErrorForLocale", () => {
  it("returns German Depotbestand guidance", () => {
    expect(
      formatImportValidationErrorForLocale("de", "depotbestandNotTrades"),
    ).toMatch(/Depotbestand.*Depotumsätze/);
  });
});

describe("formatImportPrepNoticeForLocale", () => {
  it("formats Volksbank mapped notice in German", () => {
    expect(
      formatImportPrepNoticeForLocale(
        "de",
        { key: "brokerMapped", params: { count: 9 } },
        "volksbank",
      ),
    ).toBe("Volksbank-Export-Datei — 9 Umsätze zugeordnet");
  });
});

describe("formatImportRateLimitErrorForLocale", () => {
  it("formats workbook rate limit in German", () => {
    expect(formatImportRateLimitErrorForLocale("de", 5, 3_600_000)).toContain(
      "5",
    );
    expect(formatImportRateLimitErrorForLocale("de", 5, 3_600_000)).toContain(
      "60",
    );
  });
});

describe("formatImportCashSnapshotErrorForLocale", () => {
  it("maps typed cash snapshot codes", () => {
    expect(
      formatImportCashSnapshotErrorForLocale(
        "de",
        new CashSnapshotError("accountNotFound"),
      ),
    ).toBe("Konto nicht gefunden");
    expect(
      formatImportCashSnapshotErrorForLocale(
        "en",
        new CashSnapshotError("cardAccountNotPositive"),
      ),
    ).toBe("A credit-card account cannot take a positive Giro cash snapshot");
  });

  it("localizes the card-statement-on-Giro refusal in all 11 locales (#392 S2-3)", () => {
    const err = new CashSnapshotError("cardStatementOnGiro");
    expect(formatImportCashSnapshotErrorForLocale("de", err)).toBe(
      "Das ist eine Kreditkartenabrechnung. Sie darf keinen Giro-Saldo setzen. Wähle das Kreditkartenkonto.",
    );
    const en = formatImportCashSnapshotErrorForLocale("en", err);
    for (const locale of [
      "da",
      "el",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ]) {
      const text = formatImportCashSnapshotErrorForLocale(locale, err);
      expect(text).not.toBe("cardStatementOnGiro");
      expect(text).not.toBe(en);
    }
  });

  it("falls back to snapshotFailed for unknown errors", () => {
    expect(
      formatImportCashSnapshotErrorForLocale("en", new Error("boom")),
    ).toBe("Snapshot failed");
    expect(
      formatImportCashSnapshotErrorForLocale("de", new Error("boom")),
    ).toBe("Stand konnte nicht gespeichert werden");
  });
});

describe("formatImportCashLogbookNotesForLocale", () => {
  it("localizes snapshot default notes", () => {
    expect(formatImportCashLogbookNotesForLocale("en", "snapshot")).toBe(
      "Cash balance snapshot",
    );
    expect(formatImportCashLogbookNotesForLocale("de", "snapshot")).toBe(
      "Bargeld-Saldo-Stand",
    );
  });

  it("localizes statement closing with optional label", () => {
    expect(
      formatImportCashLogbookNotesForLocale("en", "statement_closing"),
    ).toBe("Bank statement closing");
    expect(
      formatImportCashLogbookNotesForLocale(
        "de",
        "statement_closing",
        "Volksbank März",
      ),
    ).toBe("Auszugs-Endsaldo · Volksbank März");
  });
});

describe("formatImportCashLogbookNameForLocale", () => {
  it("localizes cash opening display name", () => {
    expect(formatImportCashLogbookNameForLocale("en")).toBe("Cash");
    expect(formatImportCashLogbookNameForLocale("de")).toBe("Geld");
  });
});

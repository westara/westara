import { describe, expect, it } from "vitest";

import {
  createImportTranslator,
  formatImportPrepNotice,
  formatImportRowFlag,
  formatImportValidationError,
  importPluralize,
} from "@/lib/captain/import/import-copy-loader";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

function lookupImportMessage(key: string): string {
  const parts = key.split(".");
  let current: unknown = enMessages.import;
  for (const part of parts) {
    if (!current || typeof current !== "object") return key;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : key;
}

const t = createImportTranslator(
  Object.assign(lookupImportMessage, { raw: lookupImportMessage }),
);

describe("importPluralize", () => {
  it("uses singular key for count 1", () => {
    expect(
      importPluralize(
        t,
        1,
        "yearEndAum.snapshotsOne",
        "yearEndAum.snapshotsMany",
      ),
    ).toBe("1 snapshot");
  });

  it("uses plural key with count for other values", () => {
    expect(
      importPluralize(
        t,
        3,
        "yearEndAum.snapshotsOne",
        "yearEndAum.snapshotsMany",
      ),
    ).toBe("3 snapshots");
  });
});

function lookupLocaleImportMessage(
  messages: { import: unknown },
  key: string,
): string {
  const parts = key.split(".");
  let current: unknown = messages.import;
  for (const part of parts) {
    if (!current || typeof current !== "object") return key;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : key;
}

const deT = createImportTranslator(
  Object.assign((key: string) => lookupLocaleImportMessage(deMessages, key), {
    raw: (key: string) => lookupLocaleImportMessage(deMessages, key),
  }),
);

describe("formatImportValidationError", () => {
  it("localizes Depotbestand vs Depotumsätze guidance", () => {
    expect(formatImportValidationError(t, "depotbestandNotTrades")).toContain(
      "Depotbestand",
    );
    expect(formatImportValidationError(t, "depotbestandNotTrades")).toContain(
      "Depotumsätze",
    );
    expect(formatImportValidationError(deT, "depotbestandNotTrades")).toBe(
      "Das ist ein Depotbestand (offene Stücke), keine Depotumsätze. Im Online-Banking Depotumsätze exportieren — Käufe, Verkäufe, Spesen und Steuern stehen nur dort.",
    );
  });

  it("uses du for the Robinhood Europe quantity error", () => {
    expect(formatImportValidationError(t, "robinhoodEuQuantity")).toContain(
      "no quantity column",
    );
    expect(formatImportValidationError(deT, "robinhoodEuQuantity")).toBe(
      "Diese Robinhood-Europe-Datei hat keine Mengenspalte. Ergänze Menge oder Quantity, bevor du importierst. Westara leitet die Stückzahl nicht aus dem Betrag ab.",
    );
    expect(formatImportValidationError(deT, "robinhoodNoRows")).toContain(
      "Prüfe",
    );
    expect(formatImportValidationError(t, "notRobinhoodFile")).toBe(
      "This is not a Robinhood file.",
    );
    expect(formatImportValidationError(deT, "notRobinhoodFile")).toBe(
      "Das ist keine Robinhood-Datei. Lade einen Robinhood-Export hoch.",
    );
  });
});

describe("formatImportPrepNotice", () => {
  it("localizes broker mapped toast copy", () => {
    expect(
      formatImportPrepNotice(
        t,
        { key: "brokerMapped", params: { count: 9 } },
        "volksbank",
      ),
    ).toBe("Volksbank export file — 9 transactions mapped");
    expect(
      formatImportPrepNotice(
        deT,
        { key: "brokerMapped", params: { count: 9 } },
        "volksbank",
      ),
    ).toBe("Volksbank-Export-Datei — 9 Umsätze zugeordnet");
  });

  it("localizes the Robinhood skip notice", () => {
    expect(
      formatImportPrepNotice(t, {
        key: "robinhoodMappedSkipped",
        params: { count: 12, skipped: 4 },
      }),
    ).toBe("Robinhood CSV — 12 transactions mapped, 4 rows skipped");
    expect(
      formatImportPrepNotice(deT, {
        key: "robinhoodMappedSkipped",
        params: { count: 12, skipped: 4 },
      }),
    ).toBe("Robinhood-CSV — 12 Umsätze zugeordnet, 4 Zeilen übersprungen");
  });

  it("localizes eToro skip notice", () => {
    expect(
      formatImportPrepNotice(deT, {
        key: "etoroMappedSkipped",
        params: { count: 6, skipped: 4 },
      }),
    ).toBe(
      "eToro-CSV — 6 Umsätze zugeordnet, 4 CFD-/Hebel-/Copy-Zeilen übersprungen",
    );
  });
});

describe("formatImportRowFlag", () => {
  it("localizes inferred ticker and duplicate flags", () => {
    expect(
      formatImportRowFlag(deT, {
        code: "info_ticker_inferred",
        message: "Symbol “BKNG” inferred from “Booking Holdings”",
        params: { symbol: "BKNG", from: "Booking Holdings" },
      }),
    ).toBe("Ticker BKNG aus „Booking Holdings“ abgeleitet");
    expect(
      formatImportRowFlag(deT, {
        code: "duplicate_existing",
        message: "Already in your logbook",
      }),
    ).toBe(
      "Schon in den Depotumsätzen — Treffer über Datum, Betrag, Menge (und Order-ID, wenn vorhanden)",
    );
  });

  it("localizes transaction type in zero-qty flags", () => {
    expect(
      formatImportRowFlag(deT, {
        code: "suspicious_zero_qty",
        message: "buy with quantity 0",
        params: { type: "buy" },
      }),
    ).toBe("Kauf mit Menge 0");
  });

  it("falls back to English message for unknown codes", () => {
    expect(
      formatImportRowFlag(t, {
        code: "skipped_parse_error",
        message: "Missing Symbol, Date",
      }),
    ).toBe("Missing Symbol, Date");
  });
});

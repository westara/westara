import { describe, expect, it } from "vitest";
import {
  askVisibleBookingRow,
  bankCsvReviewDisplay,
  bankCsvStoredTexts,
} from "@/lib/captain/ai/bank-csv-stored-text-shared";
import {
  bankFileRowNames,
  healBankBookingPayee,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  bookingBankDetails,
  bookingPurposeLines,
  bookingPurposeSummary,
} from "@/lib/captain/budget/booking-bank-details-shared";

const FULL = "Musterkopf GmbH\nRechnung 2026-118, Beratung November";

describe("bankCsvStoredTexts", () => {
  it("stores the purpose behind the name the import kept", () => {
    expect(
      bankCsvStoredTexts({
        payee: "Musterkopf GmbH",
        bankPayee: null,
        fullText: FULL,
      }),
    ).toEqual({ payee: FULL, bankPayee: null });
  });

  it("keeps a rule's new name and puts the full text on the original", () => {
    expect(
      bankCsvStoredTexts({
        payee: "Steuerberatung",
        bankPayee: "Musterkopf GmbH",
        fullText: FULL,
      }),
    ).toEqual({ payee: "Steuerberatung", bankPayee: FULL });
  });

  it("changes nothing without a full text, or when it belongs to another line", () => {
    const line = { payee: "REWE", bankPayee: null };
    expect(bankCsvStoredTexts({ ...line, fullText: undefined })).toEqual(line);
    expect(bankCsvStoredTexts({ ...line, fullText: "  " })).toEqual(line);
    expect(bankCsvStoredTexts({ ...line, fullText: FULL })).toEqual(line);
  });

  it("stays within the 256 characters a payee may have", () => {
    const { payee } = bankCsvStoredTexts({
      payee: "Musterkopf GmbH",
      bankPayee: null,
      fullText: `Musterkopf GmbH\n${"Position ".repeat(60)}`,
    });
    expect(payee.length).toBeLessThanOrEqual(256);
    expect(payee.startsWith("Musterkopf GmbH\nPosition")).toBe(true);
  });

  it("does not change the name other screens read", () => {
    const { payee } = bankCsvStoredTexts({
      payee: "Musterkopf GmbH",
      bankPayee: null,
      fullText: FULL,
    });
    expect(healBankBookingPayee(payee).title).toBe("Musterkopf GmbH");
  });
});

describe("askVisibleBookingRow", () => {
  it("keeps the purpose of a file import away from Ask", () => {
    const row = { id: "1", payee: FULL, importHash: "bankcsv:ref:1" };
    expect(askVisibleBookingRow(row).payee).toBe("Musterkopf GmbH");
  });

  it("leaves bank-connected and hand-typed rows as they were", () => {
    for (const importHash of ["bankais:finapi:a:1", null]) {
      const row = { payee: FULL, importHash };
      expect(askVisibleBookingRow(row)).toBe(row);
    }
  });
});

describe("bankFileRowNames", () => {
  it("offers the bare name of a file row for the next import", () => {
    expect(
      bankFileRowNames({ payee: FULL, importHash: "bankcsv:ref:1" }),
    ).toEqual(["Musterkopf GmbH"]);
    expect(
      bankFileRowNames({ payee: "REWE", importHash: "bankcsv:ref:1" }),
    ).toEqual([]);
    expect(
      bankFileRowNames({ payee: FULL, importHash: "bankais:finapi:a:1" }),
    ).toEqual([]);
  });
});

describe("booking details", () => {
  it("shows the purpose in the review as the list will", () => {
    const line = bankCsvReviewDisplay({
      description: "Musterkopf GmbH",
      slotMatchText: FULL,
    });
    expect(line.title).toBe("Musterkopf");
    expect(line.memo).toBe("Rechnung 2026-118, Beratung November");
    expect(line.details).toEqual({
      bankName: "Musterkopf GmbH",
      purposeLines: ["Rechnung 2026-118, Beratung November"],
    });
  });

  it("offers nothing to open when the bank sent only a name", () => {
    expect(bankCsvReviewDisplay({ description: "REWE" }).details).toBeNull();
    expect(
      bankCsvReviewDisplay({ description: "Musterkopf GmbH" }).details,
    ).toBeNull();
  });

  it("shows the bank's text of a renamed booking", () => {
    expect(
      bookingBankDetails({
        title: "Steuerberatung",
        memo: null,
        payee: "Steuerberatung",
        bankPayee: FULL,
      }),
    ).toEqual({
      bankName: "Musterkopf GmbH",
      purposeLines: ["Rechnung 2026-118, Beratung November"],
    });
  });

  it("puts each SEPA field on its own line", () => {
    expect(
      bookingPurposeLines("EREF+R-118 MREF+M-7 CRED+DE00TEST SVWZ+Beratung"),
    ).toEqual(["EREF+R-118", "MREF+M-7", "CRED+DE00TEST", "SVWZ+Beratung"]);
    expect(
      bookingPurposeSummary("EREF+R-118 MREF+M-7 SVWZ+Beratung November"),
    ).toBe("Beratung November");
    expect(bookingPurposeSummary("EREF+R-118")).toBeNull();
    expect(bookingPurposeLines("Miete  Dezember")).toEqual(["Miete Dezember"]);
    expect(bookingPurposeLines(null)).toEqual([]);
  });
});

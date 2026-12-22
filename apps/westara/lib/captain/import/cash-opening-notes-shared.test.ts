import { describe, expect, it } from "vitest";

import {
  CASH_OPENING_NOTES_FALLBACK,
  formatCashOpeningLogbookNotes,
} from "@/lib/captain/import/cash-opening-notes-shared";

describe("formatCashOpeningLogbookNotes", () => {
  it("returns base only when detail is empty", () => {
    expect(
      formatCashOpeningLogbookNotes({
        baseLabel: CASH_OPENING_NOTES_FALLBACK.statement_closing,
        detail: null,
      }),
    ).toBe("Bank statement closing");
    expect(
      formatCashOpeningLogbookNotes({
        baseLabel: CASH_OPENING_NOTES_FALLBACK.snapshot,
        detail: "  ",
      }),
    ).toBe("Cash balance snapshot");
  });

  it("joins base and detail with middle dot", () => {
    expect(
      formatCashOpeningLogbookNotes({
        baseLabel: "Bank statement closing",
        detail: "Volksbank · Mar 2026",
      }),
    ).toBe("Bank statement closing · Volksbank · Mar 2026");
  });

  it("trims whitespace", () => {
    expect(
      formatCashOpeningLogbookNotes({
        baseLabel: "  Auszugs-Endsaldo  ",
        detail: "  Kontoauszug  ",
      }),
    ).toBe("Auszugs-Endsaldo · Kontoauszug");
  });
});

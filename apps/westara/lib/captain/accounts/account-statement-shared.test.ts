import { describe, expect, it } from "vitest";

import {
  accountStatementClampDate,
  accountStatementFilename,
  accountStatementLineText,
  accountStatementPeriodIssue,
  accountStatementPresentation,
  accountStatementPresetRange,
  buildAccountStatementBook,
  parseAccountStatementDocument,
  pickImportedStatementClosing,
  shiftIsoMonths,
} from "@/lib/captain/accounts/account-statement-shared";

describe("accountStatementPresentation", () => {
  it("keeps cash and leftover other on the booking ledger", () => {
    expect(accountStatementPresentation("bank_cash")).toBe("ledger");
    expect(accountStatementPresentation("other")).toBe("ledger");
  });

  it("lists a loan as activity", () => {
    expect(accountStatementPresentation("loan")).toBe("activity");
  });

  it("hides depot, bitcoin, and illiquid", () => {
    expect(accountStatementPresentation("bank_portfolio")).toBeNull();
    expect(accountStatementPresentation("btc_wallet")).toBeNull();
    expect(accountStatementPresentation("home")).toBeNull();
  });
});

describe("account statement periods", () => {
  const today = "2026-10-13";

  it("fills the four chips from today", () => {
    expect(accountStatementPresetRange("thisMonth", today)).toEqual({
      start: "2026-10-01",
      end: today,
    });
    expect(accountStatementPresetRange("lastQuarter", today)).toEqual({
      start: "2026-07-01",
      end: "2026-09-30",
    });
    expect(accountStatementPresetRange("thisYear", today)).toEqual({
      start: "2026-01-01",
      end: today,
    });
    expect(accountStatementPresetRange("last12Months", today)).toEqual({
      start: "2025-10-13",
      end: today,
    });
  });

  it("uses the previous calendar quarter, including across a new year", () => {
    expect(accountStatementPresetRange("lastQuarter", "2026-02-01")).toEqual({
      start: "2025-10-01",
      end: "2025-12-31",
    });
    expect(accountStatementPresetRange("lastQuarter", "2026-04-15")).toEqual({
      start: "2026-01-01",
      end: "2026-03-31",
    });
  });

  it("clamps a leap day when shifting a year", () => {
    expect(shiftIsoMonths("2024-02-29", -12)).toBe("2023-02-28");
  });

  it("clamps a future day to today and rejects an end before the start", () => {
    expect(accountStatementClampDate("2026-12-01", today)).toBe(today);
    expect(accountStatementClampDate("2026-10-01", today)).toBe("2026-10-01");
    expect(accountStatementPeriodIssue("2026-10-02", "2026-10-01")).toBe(
      "order",
    );
    expect(accountStatementPeriodIssue("", "2026-10-01")).toBe("invalid");
    expect(accountStatementPeriodIssue("2026-10-01", "2026-10-13")).toBeNull();
  });
});

describe("buildAccountStatementBook", () => {
  it("runs the balance from the book and keeps the last row on the closing figure", () => {
    const book = buildAccountStatementBook({
      presentation: "ledger",
      bookBefore: 100,
      asOf: "2026-10-13",
      periodEnd: "2026-10-13",
      snapshotBalance: 80,
      importedClosing: 80,
      lines: [
        { date: "2026-10-02", text: "  Rent  ", signedAmount: -30 },
        { date: "2026-10-01", text: "Pay", signedAmount: 10 },
      ],
    });
    expect(
      book.rows.map((row) => [row.date, row.signedAmount, row.balance]),
    ).toEqual([
      ["2026-10-01", 10, 110],
      ["2026-10-02", -30, 80],
    ]);
    expect(book.opening).toBe(100);
    expect(book.closing).toBe(80);
    expect(book.net).toBe(-20);
    expect(book.inflow).toBe(10);
    expect(book.outflow).toBe(30);
    expect(book.snapshotDiffers).toBe(false);
    expect(book.importedClosingDiffers).toBe(false);
  });

  it("notes a live snapshot or imported closing that the book does not match", () => {
    const book = buildAccountStatementBook({
      presentation: "ledger",
      bookBefore: 0,
      asOf: "2026-10-13",
      periodEnd: "2026-10-13",
      snapshotBalance: 50,
      importedClosing: 40,
      lines: [{ date: "2026-10-02", text: "Shop", signedAmount: -3 }],
    });
    expect(book.closing).toBe(-3);
    expect(book.snapshotDiffers).toBe(true);
    expect(book.importedClosingDiffers).toBe(true);
  });

  it("does not compare today's snapshot with an earlier period", () => {
    const book = buildAccountStatementBook({
      presentation: "ledger",
      bookBefore: 10,
      asOf: "2026-10-13",
      periodEnd: "2026-09-30",
      snapshotBalance: 999,
      importedClosing: null,
      lines: [],
    });
    expect(book.opening).toBe(10);
    expect(book.closing).toBe(10);
    expect(book.rows).toEqual([]);
    expect(book.snapshotDiffers).toBe(false);
  });

  it("omits a running balance on a loan", () => {
    const book = buildAccountStatementBook({
      presentation: "activity",
      bookBefore: 0,
      asOf: "2026-10-13",
      periodEnd: "2026-10-13",
      snapshotBalance: 12000,
      importedClosing: 12000,
      lines: [{ date: "2026-10-01", text: "Instalment", signedAmount: -400 }],
    });
    expect(book.rows[0]?.balance).toBeNull();
    expect(book.snapshotDiffers).toBe(false);
    expect(book.importedClosingDiffers).toBe(false);
  });
});

describe("statement text and filename", () => {
  it("keeps a short note and cuts a long slip", () => {
    expect(
      accountStatementLineText({ payee: "REWE", notes: "Weekly shop" }),
    ).toBe("REWE · Weekly shop");
    expect(accountStatementLineText({ payee: "REWE", notes: "REWE" })).toBe(
      "REWE",
    );
    expect(accountStatementLineText({ payee: "", notes: "" })).toBe("—");
    expect(accountStatementLineText({ payee: "A".repeat(200) })).toHaveLength(
      120,
    );
  });

  it("builds a portable filename", () => {
    expect(
      accountStatementFilename("Kontokorrent · MG", "2026-10-01", "2026-10-13"),
    ).toBe("westara-statement-kontokorrent-mg-2026-10-01-2026-10-13.pdf");
  });

  it("prefers an imported closing for the same period", () => {
    expect(
      pickImportedStatementClosing("2026-10-01", "2026-10-13", "eur", [
        {
          periodStart: "2026-09-01",
          periodEnd: "2026-10-13",
          closingBalance: 10,
          currency: "EUR",
        },
        {
          periodStart: "2026-10-01",
          periodEnd: "2026-10-13",
          closingBalance: 22,
          currency: "EUR",
        },
      ]),
    ).toBe(22);
  });
});

describe("parseAccountStatementDocument", () => {
  it("rejects a payload without a currency", () => {
    expect(parseAccountStatementDocument({ accountName: "Giro" })).toBeNull();
  });
});

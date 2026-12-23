import { describe, expect, it } from "vitest";

import {
  bankImportPrintedBalance,
  bankImportSavedBalance,
} from "@/lib/captain/budget/bank-import-saved-shared";

const file = { amount: 4212.88, asOfDate: "2026-12-21" };

function account(
  over: Partial<
    NonNullable<Parameters<typeof bankImportSavedBalance>[0]["account"]>
  > = {},
) {
  return {
    balanceMissing: null,
    balanceAsOf: "2026-12-22",
    cashOpeningAsOf: "2026-12-22",
    nativeCashBalance: 3980.15,
    ...over,
  };
}

describe("bankImportSavedBalance", () => {
  it("shows the balance taken from the file, with the way back", () => {
    const previous = { balanceEur: 100, asOfDate: "2026-11-30", notes: null };
    const taken = { accountId: "a", ...file, previous, undoToken: "t" };
    expect(bankImportSavedBalance({ account: account(), file, taken })).toEqual(
      {
        kind: "from_file",
        ...file,
        undo: { accountId: "a", token: "t", previous },
      },
    );
    // First balance ever, or no signed token: nothing to go back to.
    expect(
      bankImportSavedBalance({
        account: null,
        file,
        taken: { ...taken, previous: null },
      }),
    ).toMatchObject({ kind: "from_file", undo: null });
    expect(
      bankImportSavedBalance({
        account: null,
        file,
        taken: { ...taken, undoToken: undefined },
      }),
    ).toMatchObject({ undo: null });
  });

  it("asks when the account has bookings but no balance", () => {
    const missing = account({
      balanceMissing: { bookingCount: 43, lastBookingDate: "2026-12-18" },
      balanceAsOf: null,
      nativeCashBalance: null,
    });
    expect(bankImportSavedBalance({ account: missing, file: null })).toEqual({
      kind: "missing",
      fileHadBalance: false,
    });
    expect(bankImportSavedBalance({ account: missing, file })).toEqual({
      kind: "missing",
      fileHadBalance: true,
    });
  });

  it("says a failed balance failed, whatever the account says", () => {
    const failed = {
      ...file,
      error: "Zeitüberschreitung",
      statementIban: null,
    };
    expect(
      bankImportSavedBalance({ account: account(), file, failed }),
    ).toEqual({ kind: "failed", ...failed });
  });

  it("keeps a newer balance and counts the days across a clock change", () => {
    expect(bankImportSavedBalance({ account: account(), file })).toEqual({
      kind: "kept",
      amount: 3980.15,
      asOfDate: "2026-12-22",
      reason: { kind: "file_older", days: 1 },
    });
    expect(
      bankImportSavedBalance({
        account: account({ balanceAsOf: "2026-11-01" }),
        file: { amount: 1, asOfDate: "2026-10-20" },
      }),
    ).toMatchObject({ reason: { kind: "file_older", days: 12 } });
  });

  it("compares the same day to the cent", () => {
    const same = account({
      balanceAsOf: file.asOfDate,
      nativeCashBalance: 4212.880000000001,
    });
    expect(bankImportSavedBalance({ account: same, file })).toMatchObject({
      reason: { kind: "same" },
    });
    expect(
      bankImportSavedBalance({
        account: { ...same, nativeCashBalance: 4212.87 },
        file,
      }),
    ).toMatchObject({ reason: { kind: "file_differs", amount: 4212.88 } });
  });

  it("explains a balance the new bookings moved", () => {
    const moved = account({
      balanceAsOf: "2026-12-18",
      cashOpeningAsOf: "2026-11-30",
    });
    expect(bankImportSavedBalance({ account: moved, file: null })).toEqual({
      kind: "kept",
      amount: 3980.15,
      asOfDate: "2026-12-18",
      reason: { kind: "computed", openingAsOf: "2026-11-30" },
    });
    expect(
      bankImportSavedBalance({ account: account(), file: null }),
    ).toMatchObject({ kind: "kept", reason: null });
  });

  it("leaves accounts alone whose balance is not kept by hand", () => {
    expect(bankImportSavedBalance({ account: null, file })).toEqual({
      kind: "none",
    });
    expect(
      bankImportSavedBalance({ account: account({ balanceAsOf: null }), file }),
    ).toEqual({ kind: "none" });
  });
});

describe("bankImportPrintedBalance", () => {
  it("steps back behind a checked closing and several statements", () => {
    const printedBalance = file;
    expect(bankImportPrintedBalance({ printedBalance }, null)).toEqual(file);
    expect(bankImportPrintedBalance({ printedBalance }, 0)).toBeNull();
    expect(
      bankImportPrintedBalance({ printedBalance, multiStatement: true }, null),
    ).toBeNull();
    expect(bankImportPrintedBalance({ printedBalance: null }, null)).toBeNull();
    expect(bankImportPrintedBalance(null, null)).toBeNull();
  });
});

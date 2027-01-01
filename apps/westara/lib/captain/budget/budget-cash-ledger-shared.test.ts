import { describe, expect, it } from "vitest";

import {
  cashLedgerAmountAllowed,
  cashLedgerEditKind,
  cashOpeningDefaultDate,
  cashStandAfterEdit,
  depositOutlivedBooking,
} from "@/lib/captain/budget/budget-cash-ledger-shared";

describe("cash ledger rules", () => {
  it("edits every opening and only hand-typed movements", () => {
    expect(
      cashLedgerEditKind({
        transactionType: "opening_balance",
        importHash: "file:1",
      }),
    ).toBe("opening");
    expect(cashLedgerEditKind({ transactionType: "transfer_in" })).toBe(
      "movement",
    );
    expect(
      cashLedgerEditKind({
        transactionType: "transfer_in",
        externalRef: "atm:wd-1",
      }),
    ).toBeNull();
    expect(cashLedgerEditKind({ transactionType: "buy" })).toBeNull();
  });

  it("only removes a row from a file or a deposit without its withdrawal", () => {
    expect(
      cashLedgerEditKind({ transactionType: "fee", importHash: "file:1" }),
    ).toBe("remove");
    const deposit = { transactionType: "transfer_in", externalRef: "atm:wd-1" };
    expect(cashLedgerEditKind(deposit, true)).toBe("remove");
    expect(cashLedgerAmountAllowed("remove", 10)).toBe(false);
  });

  it("knows when the booking behind a deposit is gone", () => {
    expect(depositOutlivedBooking(null)).toBe(true);
    expect(depositOutlivedBooking({ category: "Groceries" })).toBe(true);
    expect(depositOutlivedBooking({ category: "Account transfer" })).toBe(
      false,
    );
    expect(
      depositOutlivedBooking({ category: "Groceries", splitRole: "identity" }),
    ).toBe(false);
  });

  it("takes 0 for an opening and never for a movement", () => {
    expect(cashLedgerAmountAllowed("opening", 0)).toBe(true);
    expect(cashLedgerAmountAllowed("movement", 0)).toBe(false);
    expect(cashLedgerAmountAllowed("movement", 0.004)).toBe(false);
    expect(cashLedgerAmountAllowed("movement", 0.01)).toBe(true);
    expect(cashLedgerAmountAllowed("opening", -1)).toBe(false);
    expect(cashLedgerAmountAllowed("opening", Number.NaN)).toBe(false);
  });

  it("dates a new opening on the day before, across a year end", () => {
    expect(cashOpeningDefaultDate("2030-03-01")).toBe("2030-02-28");
    expect(cashOpeningDefaultDate("2030-01-01")).toBe("2029-12-31");
  });

  it("dates it before the first entry when there is one", () => {
    expect(cashOpeningDefaultDate("2030-03-10", "2030-02-01")).toBe(
      "2030-01-31",
    );
    expect(cashOpeningDefaultDate("2030-03-10", "2030-03-20")).toBe(
      "2030-03-09",
    );
  });
});

describe("cashStandAfterEdit", () => {
  const into = { signed: 50, origin: "atm", date: "2026-12-01T00:00:00Z" };
  const out = { signed: -20, origin: "out", date: "2026-12-01" };
  const day = "2026-12-01";

  it("swaps the old amount for the new one", () => {
    const base = { stand: 80, date: day };
    expect(cashStandAfterEdit({ ...base, entry: into, amount: 60 })).toBe(90);
    expect(cashStandAfterEdit({ ...base, entry: out, amount: 30 })).toBe(70);
    expect(cashStandAfterEdit({ ...base, entry: into, amount: 0 })).toBe(30);
  });

  it("rounds to cents", () => {
    const entry = { ...into, signed: 0.1 };
    expect(
      cashStandAfterEdit({ stand: 0.3, entry, amount: 0.1, date: day }),
    ).toBe(0.3);
  });

  it("stays silent for a new entry, no amount or another day", () => {
    const base = { stand: 80, entry: into, amount: 60, date: day };
    expect(cashStandAfterEdit({ ...base, entry: null })).toBeNull();
    expect(cashStandAfterEdit({ ...base, amount: null })).toBeNull();
    expect(cashStandAfterEdit({ ...base, date: "2026-12-02" })).toBeNull();
  });
});

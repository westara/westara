/**
 * Import balance parity (pure). Synthetic amounts only.
 * Shape of the S2: the file is self-consistent (Auszug-Prüfung "Stimmt"),
 * one new row is dated on the cash opening snapshot day and moves no balance.
 */
import { describe, expect, it } from "vitest";

import {
  computeImportBalanceParity,
  importRowsBeforeCashOpening,
  statementCheckAfterSave,
} from "@/lib/captain/budget/budget-import-balance-parity-shared";

const rows = [
  { date: "2030-12-08", flow: "expense" as const, amount: 90 },
  { date: "2030-12-08", flow: "expense" as const, amount: "12.50" },
  { date: "2030-12-07", flow: "expense" as const, amount: 4.17 },
];

const base = {
  closing: 893.33,
  periodEnd: "2030-12-08",
  currency: "EUR",
  manualCash: true,
  westaraBalance: 897.5,
  latestBookingDate: "2030-12-08",
  openingAsOf: "2030-12-07",
  createdRows: rows,
};

describe("importRowsBeforeCashOpening", () => {
  it("counts rows dated on or before the snapshot, signed", () => {
    expect(importRowsBeforeCashOpening(rows, "2030-12-07")).toEqual({
      count: 1,
      sum: -4.17,
    });
    expect(importRowsBeforeCashOpening(rows, "2030-12-08")).toEqual({
      count: 3,
      sum: -106.67,
    });
  });
  it("is empty without an opening or for split legs", () => {
    expect(importRowsBeforeCashOpening(rows, null)).toEqual({
      count: 0,
      sum: 0,
    });
    expect(
      importRowsBeforeCashOpening(
        [
          {
            date: "2030-12-07",
            flow: "expense",
            amount: 4.17,
            splitRole: "leg",
          },
        ],
        "2030-12-07",
      ),
    ).toEqual({ count: 0, sum: 0 });
  });
  it("adds income as positive", () => {
    expect(
      importRowsBeforeCashOpening(
        [{ date: "2030-12-01", flow: "income", amount: 10 }],
        "2030-12-07",
      ),
    ).toEqual({ count: 1, sum: 10 });
  });
});

describe("computeImportBalanceParity", () => {
  it("flags Westara +4.17 above the bank and names the row before the snapshot", () => {
    const r = computeImportBalanceParity(base);
    expect(r.status).toBe("gap");
    expect(r.delta).toBe(4.17);
    expect(r.beforeOpening).toEqual({ count: 1, sum: -4.17 });
    expect(r.openingAsOf).toBe("2030-12-07");
  });

  it("matches when the snapshot predates every new row", () => {
    const r = computeImportBalanceParity({
      ...base,
      westaraBalance: 893.33,
      openingAsOf: "2030-12-06",
    });
    expect(r).toMatchObject({ status: "match", delta: 0 });
    expect(r.beforeOpening.count).toBe(0);
  });

  it("tolerates one cent", () => {
    expect(
      computeImportBalanceParity({ ...base, westaraBalance: 893.34 }).status,
    ).toBe("match");
    expect(
      computeImportBalanceParity({ ...base, westaraBalance: 893.35 }).status,
    ).toBe("gap");
  });

  it.each([
    ["multi_statement", { multiStatement: true }],
    ["not_manual_cash", { manualCash: false }],
    ["currency_mismatch", { currency: "CHF" }],
    ["no_closing", { closing: null }],
    ["no_period_end", { periodEnd: null }],
    ["no_statement", { westaraBalance: null }],
    ["later_bookings", { latestBookingDate: "2030-12-09" }],
  ] as const)("is unknown: %s", (reason, patch) => {
    const r = computeImportBalanceParity({ ...base, ...patch });
    expect(r.status).toBe("unknown");
    expect(r.reason).toBe(reason);
    expect(r.delta).toBe(0);
  });
});

describe("statementCheckAfterSave", () => {
  const balanced = { status: "balanced" as const, delta: 0 };
  it("turns a balanced file check into a gap when Westara is too high", () => {
    const parity = computeImportBalanceParity(base);
    expect(statementCheckAfterSave(balanced, parity)).toEqual({
      status: "gap",
      delta: -4.17,
    });
  });
  it("turns it into a gap when Westara is too low", () => {
    const parity = computeImportBalanceParity({
      ...base,
      westaraBalance: 889.33,
    });
    expect(statementCheckAfterSave(balanced, parity)).toEqual({
      status: "gap",
      delta: 4,
    });
  });
  it("keeps the file check on match, unknown or no parity", () => {
    const match = computeImportBalanceParity({
      ...base,
      westaraBalance: 893.33,
    });
    const unknown = computeImportBalanceParity({ ...base, manualCash: false });
    for (const parity of [match, unknown, null, undefined]) {
      expect(statementCheckAfterSave(balanced, parity)).toEqual(balanced);
    }
    expect(statementCheckAfterSave(null, null)).toEqual({
      status: null,
      delta: 0,
    });
  });
});

/**
 * zhRtb1Q: a saved row on the cash opening day is listed but outside the
 * balance. When parity cannot compare (a booking after the statement end
 * already sits on the account), the after-save check must not keep the
 * file's "balanced" ("Stimmt"). It reuses the #407 gap path.
 */
describe("statementCheckAfterSave with rows before the opening (zhRtb1Q)", () => {
  const balanced = { status: "balanced" as const, delta: 0 };
  it("is a gap when later bookings hide the parity and a row predates the opening", () => {
    const parity = computeImportBalanceParity({
      ...base,
      latestBookingDate: "2030-12-09",
    });
    expect(parity.status).toBe("unknown");
    expect(parity.reason).toBe("later_bookings");
    expect(parity.beforeOpening).toEqual({ count: 1, sum: -4.17 });
    expect(statementCheckAfterSave(balanced, parity)).toEqual({
      status: "gap",
      delta: -4.17,
    });
  });
  it("is a gap for an unknown parity of any reason when rows predate the opening", () => {
    for (const extra of [
      { latestBookingDate: "2030-12-31" },
      { periodEnd: null },
      { closing: null },
    ]) {
      const parity = computeImportBalanceParity({ ...base, ...extra });
      expect(parity.status).toBe("unknown");
      expect(statementCheckAfterSave(balanced, parity).status).toBe("gap");
    }
  });
  it("keeps the file check when the rows before the opening net to zero", () => {
    // Same-day pair (VV Cash shape): +25 and −25 on the opening day.
    const parity = computeImportBalanceParity({
      ...base,
      latestBookingDate: "2030-12-09",
      createdRows: [
        { date: "2030-12-07", flow: "income", amount: 25 },
        { date: "2030-12-07", flow: "expense", amount: 25 },
      ],
    });
    expect(parity.beforeOpening).toEqual({ count: 2, sum: 0 });
    expect(statementCheckAfterSave(balanced, parity)).toEqual(balanced);
  });
  it("keeps 'balanced' on a match: the snapshot already holds the backfilled rows", () => {
    const parity = computeImportBalanceParity({
      ...base,
      westaraBalance: 893.33,
    });
    expect(parity.status).toBe("match");
    expect(parity.beforeOpening.count).toBe(1);
    expect(statementCheckAfterSave(balanced, parity)).toEqual(balanced);
  });
  it("never flags rows on a balance Westara does not own (not manual cash)", () => {
    const parity = computeImportBalanceParity({
      ...base,
      manualCash: false,
    });
    expect(parity.beforeOpening).toEqual({ count: 0, sum: 0 });
    expect(statementCheckAfterSave(balanced, parity)).toEqual(balanced);
  });
});

/**
 * An older statement added after the balance was entered: its rows are
 * history the entered balance already holds. Nothing is missing.
 */
describe("statementCheckAfterSave with an older statement", () => {
  const older = {
    ...base,
    closing: 1204.4,
    periodEnd: "2030-10-31",
    westaraBalance: 897.5,
    latestBookingDate: "2030-10-31",
    openingAsOf: "2030-12-07",
    createdRows: [
      { date: "2030-10-02", flow: "expense" as const, amount: 90 },
      { date: "2030-10-31", flow: "income" as const, amount: 20 },
    ],
  };
  const balanced = { status: "balanced" as const, delta: 0 };
  const unchecked = { status: "unknown" as const, delta: 0 };

  it("does not compare today's balance with a closing from before it", () => {
    const parity = computeImportBalanceParity(older);
    expect(parity).toMatchObject({
      status: "unknown",
      reason: "before_opening",
      delta: 0,
      beforeOpening: { count: 2, sum: -70 },
    });
    expect(statementCheckAfterSave(balanced, parity)).toEqual(balanced);
  });

  it("stays quiet with newer bookings on the account", () => {
    const parity = computeImportBalanceParity({
      ...older,
      latestBookingDate: "2030-12-20",
    });
    expect(statementCheckAfterSave(balanced, parity)).toEqual(balanced);
  });

  it("keeps the gap the file has in itself", () => {
    const gap = { status: "gap" as const, delta: 3.5 };
    expect(
      statementCheckAfterSave(gap, computeImportBalanceParity(older)),
    ).toEqual(gap);
  });

  it("still compares a statement that ends on the opening day", () => {
    const parity = computeImportBalanceParity({
      ...older,
      periodEnd: "2030-12-07",
      latestBookingDate: "2030-12-07",
    });
    expect(parity.status).toBe("gap");
    expect(statementCheckAfterSave(balanced, parity).status).toBe("gap");
  });

  it.each([
    ["no balance in the file", { closing: null }],
    ["several statements in one file", { multiStatement: true }],
    [
      "no balance, up to and past the opening day",
      { closing: null, periodEnd: "2030-12-08", createdRows: rows },
    ],
  ])("finds no gap where the file could not be checked: %s", (_, patch) => {
    const parity = computeImportBalanceParity({ ...older, ...patch });
    expect(parity.status).toBe("unknown");
    expect(parity.beforeOpening.count).toBeGreaterThan(0);
    expect(statementCheckAfterSave(unchecked, parity)).toEqual(unchecked);
  });

  it("finds a gap without an opening in the file when the closing differs", () => {
    // Only a closing: the file check is unknown, the comparison is not.
    const parity = computeImportBalanceParity(base);
    expect(statementCheckAfterSave(unchecked, parity)).toEqual({
      status: "gap",
      delta: -4.17,
    });
  });
});

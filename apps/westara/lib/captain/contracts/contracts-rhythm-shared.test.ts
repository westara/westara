import { describe, expect, it } from "vitest";

import {
  type ContractRhythmRow,
  contractRhythmFlag,
} from "@/lib/captain/contracts/contracts-rhythm-shared";

const TODAY = "2026-12-26";

function row(
  cadence: ContractRhythmRow["cadence"],
  charges: [date: string, amount: number][],
  extra: Partial<ContractRhythmRow> = {},
): ContractRhythmRow {
  return {
    status: "active",
    cadence,
    category: "Insurance",
    kind: null,
    lastAmount: charges[0]?.[1] ?? null,
    accountBookedUntil: "2026-12-23",
    evidenceBookings: charges.map(([date, amount]) => ({ date, amount })),
    ...extra,
  };
}
const flag = (input: ContractRhythmRow) => contractRhythmFlag(input, TODAY);
const on = (...dates: string[]) =>
  dates.map((date): [string, number] => [date, 30]);

describe("a rhythm the bookings contradict", () => {
  // 89, 91 and 92 days apart, with two other charges of the same insurer.
  const quarterly: [string, number][] = [
    ["2026-10-01", 480.43],
    ["2026-08-03", 729.47],
    ["2026-07-01", 480.43],
    ["2026-04-01", 480.43],
    ["2026-03-02", 140.1],
    ["2026-01-02", 480.43],
  ];

  it("reads a yearly contract debited every quarter as quarterly", () => {
    expect(flag(row("yearly", quarterly))).toEqual({
      kind: "cadence",
      cadence: "quarterly",
      debits: ["2026-10-01", "2026-07-01", "2026-04-01", "2026-01-02"],
    });
    expect(flag(row("quarterly", quarterly))).toBeNull();
  });

  it("reads monthly and yearly debits, over a skipped month", () => {
    const monthly = on("2026-12-15", "2026-11-16", "2026-10-15", "2026-08-17");
    expect(flag(row("yearly", monthly))).toMatchObject({ cadence: "monthly" });
    const yearly = on("2026-12-01", "2025-12-01");
    expect(flag(row("monthly", yearly))).toMatchObject({ cadence: "yearly" });
  });

  it("does not guess from one gap, top-ups or an irregular contract", () => {
    const twice = on("2026-12-15", "2026-09-15");
    expect(flag(row("yearly", twice))).toBeNull();
    const topUps = on("2026-12-18", "2026-12-08", "2026-12-03", "2026-12-01");
    expect(flag(row("monthly", topUps))).toBeNull();
    expect(flag(row("irregular", quarterly))).toBeNull();
  });
});

describe("a debit that did not come", () => {
  const monthly = on("2026-09-15", "2026-08-17", "2026-07-15");

  it("names the last debit and the day the next was due", () => {
    expect(flag(row("monthly", monthly))).toEqual({
      kind: "missing",
      lastIso: "2026-09-15",
      dueIso: "2026-10-15",
    });
    // One booking is enough: the captain set the rhythm.
    expect(flag(row("quarterly", on("2026-07-01")))).toMatchObject({
      kind: "missing",
      dueIso: "2026-10-01",
    });
  });

  it("waits ten days, and a month for a yearly debit", () => {
    const until = (accountBookedUntil: string) => ({ accountBookedUntil });
    expect(flag(row("monthly", monthly, until("2026-10-24")))).toBeNull();
    expect(flag(row("monthly", monthly, until("2026-10-25")))).not.toBeNull();
    const yearly = on("2025-11-20");
    expect(flag(row("yearly", yearly, until("2026-12-19")))).toBeNull();
    expect(flag(row("yearly", yearly, until("2026-12-20")))).not.toBeNull();
  });

  it("stays quiet while the paying account has no newer bookings", () => {
    for (const accountBookedUntil of ["2026-09-30", null, undefined]) {
      expect(flag(row("monthly", monthly, { accountBookedUntil }))).toBeNull();
    }
    // A booking dated ahead does not make the account up to date.
    expect(
      contractRhythmFlag(
        row("monthly", monthly, { accountBookedUntil: "2027-01-31" }),
        "2026-10-20",
      ),
    ).toBeNull();
  });

  it("counts a later debit of the payee that is not linked", () => {
    const later = (laterPayeeDebitIso: string) => ({ laterPayeeDebitIso });
    expect(flag(row("monthly", monthly, later("2026-12-15")))).toBeNull();
    // That one is overdue too: the pill names it, not the older linked one.
    expect(flag(row("monthly", monthly, later("2026-10-15")))).toEqual({
      kind: "missing",
      lastIso: "2026-10-15",
      dueIso: "2026-11-15",
    });
  });

  it("only looks at active contracts with a rhythm and a booking", () => {
    for (const status of ["paused", "ended", "suggested"] as const) {
      expect(flag(row("monthly", monthly, { status }))).toBeNull();
    }
    expect(flag(row("irregular", monthly))).toBeNull();
    expect(flag(row("monthly", []))).toBeNull();
  });
});

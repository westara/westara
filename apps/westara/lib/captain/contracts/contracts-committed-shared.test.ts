import { describe, expect, it } from "vitest";

import {
  contractPhoneRowDebit,
  monthlyCommittedFromLastSeen,
  pickContractsNextDue,
  shouldShowCommittedTile,
  sumCommittedMonthly,
  yearlyPaymentFromLastSeen,
} from "@/lib/captain/contracts/contracts-committed-shared";

describe("monthlyCommittedFromLastSeen", () => {
  it("normalizes cadence from last-seen, not dossier price", () => {
    expect(
      monthlyCommittedFromLastSeen({
        status: "active",
        cadence: "weekly",
        lastSeenBase: 12,
      }),
    ).toBeCloseTo(12 * (52 / 12));
    expect(
      monthlyCommittedFromLastSeen({
        status: "active",
        cadence: "monthly",
        lastSeenBase: 40,
      }),
    ).toBe(40);
    expect(
      monthlyCommittedFromLastSeen({
        status: "active",
        cadence: "quarterly",
        lastSeenBase: 90,
      }),
    ).toBe(30);
    expect(
      monthlyCommittedFromLastSeen({
        status: "active",
        cadence: "yearly",
        lastSeenBase: 120,
      }),
    ).toBe(10);
  });

  it("omits irregular unless a monthly equivalent is typed", () => {
    expect(
      monthlyCommittedFromLastSeen({
        status: "active",
        cadence: "irregular",
        lastSeenBase: 80,
      }),
    ).toBeNull();
    expect(
      monthlyCommittedFromLastSeen({
        status: "active",
        cadence: "irregular",
        lastSeenBase: 80,
        monthlyEquivalentBase: 25,
      }),
    ).toBe(25);
  });

  it("omits non-active statuses", () => {
    expect(
      monthlyCommittedFromLastSeen({
        status: "paused",
        cadence: "monthly",
        lastSeenBase: 40,
      }),
    ).toBeNull();
  });
});

describe("yearlyPaymentFromLastSeen", () => {
  it("annualizes last-seen by cadence, including paused rows", () => {
    expect(
      yearlyPaymentFromLastSeen({ cadence: "weekly", lastSeenBase: 12 }),
    ).toBe(624);
    expect(
      yearlyPaymentFromLastSeen({ cadence: "monthly", lastSeenBase: 40 }),
    ).toBe(480);
    expect(
      yearlyPaymentFromLastSeen({ cadence: "quarterly", lastSeenBase: 90 }),
    ).toBe(360);
    expect(
      yearlyPaymentFromLastSeen({ cadence: "yearly", lastSeenBase: 120 }),
    ).toBe(120);
  });

  it("uses typed monthly equivalent for irregular only", () => {
    expect(
      yearlyPaymentFromLastSeen({
        cadence: "irregular",
        lastSeenBase: 80,
      }),
    ).toBeNull();
    expect(
      yearlyPaymentFromLastSeen({
        cadence: "irregular",
        lastSeenBase: 80,
        monthlyEquivalentBase: 25,
      }),
    ).toBe(300);
  });
});

describe("contractPhoneRowDebit", () => {
  it("shows the monthly equivalent for an irregular contract with no last debit", () => {
    expect(
      contractPhoneRowDebit({
        cadence: "irregular",
        lastSeenBase: null,
        monthlyEquivalentBase: 40,
      }),
    ).toBe(40);
  });
});

describe("committed tile", () => {
  const active = {
    status: "active" as const,
    cadence: "monthly" as const,
    lastSeenBase: 20,
  };

  it("hides when the gate is off or nothing is active", () => {
    expect(shouldShowCommittedTile(false, [active])).toBe(false);
    expect(shouldShowCommittedTile(true, [])).toBe(false);
    expect(
      shouldShowCommittedTile(true, [
        { status: "suggested", cadence: "monthly", lastSeenBase: 20 },
      ]),
    ).toBe(false);
  });

  it("sums in-scope active monthly figures", () => {
    expect(shouldShowCommittedTile(true, [active])).toBe(true);
    expect(sumCommittedMonthly([active, active])).toBe(40);
  });
});

describe("pickContractsNextDue", () => {
  const row = (
    contractId: string,
    dueIso: string | null,
    amount: number | null = 10,
    countsTowardCommitted = true,
  ) => ({ contractId, dueIso, amount, countsTowardCommitted });

  it("the earliest next debit among active contracts", () => {
    expect(
      pickContractsNextDue([
        row("strom", "2027-01-15", 94),
        row("kfz", "2027-01-02", 412),
        row("paused", "2026-12-28", 30, false),
        row("irregular", null),
      ]),
    ).toEqual({ contractId: "kfz", amount: 412, dueIso: "2027-01-02" });
  });

  it("same day: the larger debit; unknown amounts stay null", () => {
    expect(
      pickContractsNextDue([
        row("small", "2027-01-02", 9.99),
        row("big", "2027-01-02", -412),
      ]),
    ).toEqual({ contractId: "big", amount: 412, dueIso: "2027-01-02" });
    expect(pickContractsNextDue([row("x", "2027-01-02", null)])?.amount).toBe(
      null,
    );
  });

  it("nothing active with a date: null", () => {
    expect(pickContractsNextDue([])).toBeNull();
    expect(pickContractsNextDue([row("x", null)])).toBeNull();
  });
});

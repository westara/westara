import { describe, expect, it } from "vitest";
import {
  accountsOverviewNetWorth,
  buildAccountsNetWorthRing,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import { composeBridgeTotals } from "@/lib/captain/accounts/illiquid-net-shared";
import {
  buildReceivableAccountView,
  receivableCountsAsOpen,
  receivableLayout,
  receivableOpenBalance,
  receivableOpenInBase,
  receivablePaidShare,
  receivableReopenPlan,
  receivableScheduleWhisper,
  splitReceivablePayment,
  withReceivableAllocationSlice,
} from "@/lib/captain/receivables/receivable-balance-shared";
import type { ReceivableEventView } from "@/lib/captain/receivables/receivable-types-shared";

function event(
  kind: ReceivableEventView["kind"],
  amount: number,
  date = "2026-01-01",
): ReceivableEventView {
  return {
    id: `${kind}-${amount}-${date}`,
    kind,
    amount,
    currency: "EUR",
    date,
    source: "user",
  };
}

describe("receivable reopen plan", () => {
  it("drops a write-off and restores the open amount", () => {
    expect(
      receivableReopenPlan({
        closedReason: "written_off",
        events: [event("payout", 5000), event("write_off", 5000)],
      }),
    ).toEqual({ dropKind: "write_off", openBalance: 5000 });
  });

  it("keeps repayments when a forgiveness mark comes off", () => {
    expect(
      receivableReopenPlan({
        closedReason: "forgiven",
        events: [
          event("payout", 5000),
          event("repayment", 1000),
          event("forgiveness", 4000),
        ],
      }),
    ).toEqual({ dropKind: "forgiveness", openBalance: 4000 });
  });

  it("leaves a repaid loan closed", () => {
    expect(
      receivableReopenPlan({
        closedReason: "repaid",
        events: [event("payout", 5000), event("repayment", 5000)],
      }),
    ).toBeNull();
  });

  it("leaves a partial mark on an open loan", () => {
    expect(
      receivableReopenPlan({
        closedReason: null,
        events: [event("payout", 5000), event("write_off", 1000)],
      }),
    ).toBeNull();
  });
});

describe("receivable open balance", () => {
  it("starts at the payout", () => {
    expect(receivableOpenBalance([event("payout", 2000)])).toBe(2000);
  });

  it("subtracts partial repayments and ignores interest", () => {
    expect(
      receivableOpenBalance([
        event("payout", 2000),
        event("repayment", 400),
        event("interest", 30),
      ]),
    ).toBe(1600);
  });

  it("subtracts forgiveness and write-off and floors at zero", () => {
    expect(
      receivableOpenBalance([
        event("payout", 1000),
        event("repayment", 200),
        event("forgiveness", 300),
        event("write_off", 600),
      ]),
    ).toBe(0);
  });

  it("applies a signed adjustment", () => {
    expect(
      receivableOpenBalance([
        event("payout", 100),
        { kind: "adjustment", amount: -40 },
        { kind: "adjustment", amount: 10 },
      ]),
    ).toBe(70);
  });

  it("converts the open balance and keeps a missing rate out of the sum", () => {
    const rates = new Map([["USD", 0.9]]);
    expect(
      receivableOpenInBase({
        openBalance: 100,
        currency: "USD",
        baseCurrency: "EUR",
        rates,
      }),
    ).toBe(90);
    expect(
      receivableOpenInBase({
        openBalance: 100,
        currency: "CHF",
        baseCurrency: "EUR",
        rates,
      }),
    ).toBeNull();
    expect(
      receivableOpenInBase({
        openBalance: 0,
        currency: "CHF",
        baseCurrency: "EUR",
        rates,
      }),
    ).toBe(0);
  });

  it("caps surplus principal and books interest only when asked", () => {
    expect(
      splitReceivablePayment({
        amount: 250,
        openBalance: 200,
        surplusAsInterest: false,
      }),
    ).toEqual({ repayment: 200, interest: 0 });
    expect(
      splitReceivablePayment({
        amount: 250,
        openBalance: 200,
        surplusAsInterest: true,
      }),
    ).toEqual({ repayment: 200, interest: 50 });
  });

  it("does not count forgiven principal as paid", () => {
    expect(receivablePaidShare(1000, 400)).toBe(0.4);
    expect(receivablePaidShare(0, 10)).toBe(0);
  });

  it("counts only an open balance toward the cap", () => {
    expect(
      receivableCountsAsOpen({ closedReason: null, openBalance: 10 }),
    ).toBe(true);
    expect(
      receivableCountsAsOpen({ closedReason: "forgiven", openBalance: 10 }),
    ).toBe(false);
    expect(receivableCountsAsOpen({ closedReason: null, openBalance: 0 })).toBe(
      false,
    );
  });

  it("switches to compact rows after four", () => {
    expect(receivableLayout(4)).toBe("cards");
    expect(receivableLayout(5)).toBe("rows");
  });

  it("marks a monthly rate overdue only after 14 days", () => {
    expect(
      receivableScheduleWhisper({
        planKind: "monthly",
        firstDue: "2026-01-01",
        dueDate: null,
        closedReason: null,
        today: "2026-01-10",
      }),
    ).toBe("due_soon");
    expect(
      receivableScheduleWhisper({
        planKind: "monthly",
        firstDue: "2026-01-01",
        dueDate: null,
        closedReason: null,
        today: "2026-01-20",
      }),
    ).toBe("overdue");
    expect(
      receivableScheduleWhisper({
        planKind: "one_off",
        firstDue: null,
        dueDate: "2026-01-01",
        closedReason: null,
        today: "2026-01-02",
      }),
    ).toBe("overdue");
  });

  it("builds a partly repaid view and leaves interest out of the open balance", () => {
    const view = buildReceivableAccountView({
      terms: {
        planKind: "open",
        instalment: null,
        firstDue: null,
        dueDate: null,
        interestRatePa: 3.5,
        closedReason: null,
        closedAt: null,
      },
      events: [
        event("payout", 1000, "2026-01-01"),
        event("repayment", 250, "2026-02-01"),
        event("interest", 12, "2026-02-01"),
      ],
      currency: "EUR",
      baseCurrency: "EUR",
      rates: new Map([["EUR", 1]]),
      today: "2026-03-01",
    });
    expect(view.openBalance).toBe(750);
    expect(view.interestReceived).toBe(12);
    expect(view.lifecycle).toBe("partly_repaid");
    expect(view.paidShare).toBe(0.25);
    expect(view.fxMissing).toBe(false);
  });
});

describe("receivable net worth", () => {
  it("adds included open balances beside market AUM and Sachwerte", () => {
    expect(
      composeBridgeTotals({
        marketAum: 100,
        illiquidNet: 40,
        contributingCount: 1,
        receivableNet: 25,
      }),
    ).toEqual({
      marketAum: 100,
      illiquidNet: 40,
      receivableNet: 25,
      statementNet: 0,
      contributingCount: 1,
      totalWealth: 165,
    });
  });

  it("keeps a receivable out of market AUM and on its own ring group", () => {
    const rows = [
      { id: "cash", accountType: "bank_cash", totalValue: 80 },
      {
        id: "lent",
        accountType: "receivable",
        totalValue: 20,
        includeInTotal: true,
      },
      {
        id: "private",
        accountType: "receivable",
        totalValue: 50,
        includeInTotal: false,
      },
      {
        id: "missing",
        accountType: "receivable",
        totalValue: 0,
        includeInTotal: true,
        receivableFxMissing: true,
      },
    ];
    const overview = accountsOverviewNetWorth({ rows });
    expect(overview.total).toBe(100);
    expect(overview.receivableNet).toBe(20);
    expect(overview.receivableCount).toBe(3);
    const ring = buildAccountsNetWorthRing(rows);
    const group = ring.groups.find((item) => item.group === "receivables");
    expect(group?.net).toBe(20);
    expect(group?.count).toBe(3);
    expect(ring.total).toBe(100);
  });

  it("adds a receivables slice so allocation still sums", () => {
    const slices = withReceivableAllocationSlice(
      [
        {
          key: "cash",
          label: "Cash",
          value: 75,
          pct: 100,
          fill: "#000",
        },
      ],
      25,
      100,
      "Verliehenes Geld",
    );
    const sum = slices.reduce((total, slice) => total + slice.pct, 0);
    expect(sum).toBeCloseTo(100);
    expect(slices.some((slice) => slice.key === "receivables")).toBe(true);
  });
});

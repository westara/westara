import { describe, expect, it } from "vitest";
import {
  buildCashArrivalTape,
  type CashArrivalBudgetRow,
  type CashArrivalLogbookRow,
} from "@/lib/captain/budget/budget-cash-tape-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";

const WALLET = "wallet-a";

function opening(amount: number, date = "2026-01-01"): CashArrivalLogbookRow {
  return {
    id: "open",
    accountId: WALLET,
    date,
    createdAt: `${date}T08:00:00.000Z`,
    transactionType: "opening_balance",
    amountEur: amount,
  };
}

function budget(
  id: string,
  amount: number,
  category: string,
  extra: Partial<CashArrivalBudgetRow> = {},
): CashArrivalBudgetRow {
  return {
    id,
    accountId: WALLET,
    date: "2026-02-02",
    createdAt: "2026-02-02T10:00:00.000Z",
    flow: "expense",
    amount,
    category,
    ...extra,
  };
}

function face(entries: { signed: number; running: number }[], balance: number) {
  const sum =
    Math.round(entries.reduce((acc, row) => acc + row.signed, 0) * 100) / 100;
  expect(sum).toBe(balance);
  if (entries.length > 0) expect(entries[0]?.running).toBe(balance);
}

describe("buildCashArrivalTape", () => {
  it("opening plus a wallet Ausgabe equals the face", () => {
    const entries = buildCashArrivalTape({
      balance: 260,
      walletAccountIds: [WALLET],
      logbook: [opening(300)],
      budget: [budget("markt", 40, "Groceries")],
    });
    face(entries, 260);
    expect(
      entries.map((row) => [row.origin, row.signed, row.budgetId]),
    ).toEqual([
      ["spent", -40, "markt"],
      ["opening", 300, null],
    ]);
    expect(entries.find((row) => row.origin === "plug")).toBeUndefined();
  });

  it("shows an ATM inflow and the categorized spend that net to the remainder", () => {
    const entries = buildCashArrivalTape({
      balance: 70,
      walletAccountIds: [WALLET],
      logbook: [
        {
          id: "dep",
          accountId: WALLET,
          date: "2026-03-01",
          createdAt: "2026-03-01T09:00:00.000Z",
          transactionType: "transfer_in",
          amountEur: 70,
          externalRef: "atm:slip-1",
        },
      ],
      budget: [
        budget("slip-1", 100, "Groceries", {
          accountId: "giro",
          date: "2026-03-01",
          flow: "expense",
          splitRole: "identity",
          atm: true,
        }),
        budget("leg-g", 30, "Groceries", {
          accountId: "giro",
          date: "2026-03-01",
          splitRole: "leg",
          splitParentId: "slip-1",
        }),
        budget("leg-t", 70, BUDGET_ACCOUNT_TRANSFER_CATEGORY, {
          accountId: "giro",
          date: "2026-03-01",
          splitRole: "leg",
          splitParentId: "slip-1",
        }),
      ],
    });
    face(entries, 70);
    expect(
      entries.map((row) => [row.origin, row.category, row.signed]),
    ).toEqual([
      ["spent", "Groceries", -30],
      ["in", null, 100],
    ]);
    expect(
      entries.find((row) => row.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY),
    ).toBeUndefined();
    expect(entries.find((row) => row.origin === "spent")?.undoIdentityId).toBe(
      "slip-1",
    );
  });

  it("lets only a deposit without its withdrawal be removed", () => {
    const id = "00000000-0000-4000-8000-0000000000aa";
    const kind = (category: string | null) =>
      buildCashArrivalTape({
        balance: 50,
        walletAccountIds: [WALLET],
        logbook: [
          {
            id: "dep",
            accountId: WALLET,
            date: "2026-03-01",
            createdAt: "2026-03-01T09:00:00.000Z",
            transactionType: "transfer_in",
            amountEur: 50,
            externalRef: `atm:${id}`,
          },
        ],
        budget: category
          ? [budget(id, 50, category, { accountId: "giro", atm: true })]
          : [],
      }).find((row) => row.signed === 50)?.ledgerEdit?.kind ?? null;
    expect(kind(null)).toBe("remove");
    expect(kind("Groceries")).toBe("remove");
    expect(kind(BUDGET_ACCOUNT_TRANSFER_CATEGORY)).toBeNull();
  });

  it("keeps a fully spent ATM in the tape without moving the face", () => {
    const entries = buildCashArrivalTape({
      balance: 0,
      walletAccountIds: [WALLET],
      logbook: [],
      budget: [
        budget("slip-2", 80, "Restaurants", {
          accountId: "giro",
          date: "2026-04-01",
          splitRole: "identity",
          atm: true,
        }),
        budget("leg", 80, "Restaurants", {
          accountId: "giro",
          date: "2026-04-01",
          splitRole: "leg",
          splitParentId: "slip-2",
        }),
      ],
    });
    face(entries, 0);
    expect(entries.map((row) => row.signed)).toEqual([-80, 80]);
  });

  it("ignores wallet bookings on or before the latest opening", () => {
    const entries = buildCashArrivalTape({
      balance: 50,
      walletAccountIds: [WALLET],
      logbook: [opening(50, "2026-02-01")],
      budget: [
        budget("old", 20, "Groceries", { date: "2026-01-15" }),
        budget("leg", 20, "Groceries", {
          splitRole: "leg",
          splitParentId: "parent",
          date: "2026-03-01",
        }),
      ],
    });
    face(entries, 50);
    expect(entries.map((row) => row.origin)).toEqual(["opening"]);
  });

  it("adds one plug so a short logbook still ends on the face", () => {
    const entries = buildCashArrivalTape({
      balance: 80,
      walletAccountIds: [WALLET],
      logbook: [
        {
          id: "out",
          accountId: WALLET,
          date: "2026-05-01",
          transactionType: "transfer_out",
          amountEur: 20,
          externalRef: "cash-deposit:x",
        },
      ],
      budget: [],
    });
    face(entries, 80);
    expect(entries.map((row) => [row.origin, row.signed])).toEqual([
      ["out", -20],
      ["plug", 100],
    ]);
  });

  it("does not expand an ATM deposit that does not match its slips", () => {
    const entries = buildCashArrivalTape({
      balance: 50,
      walletAccountIds: [WALLET],
      logbook: [
        {
          id: "dep",
          accountId: WALLET,
          date: "2026-03-01",
          transactionType: "transfer_in",
          amountEur: 50,
          externalRef: "atm:slip-9",
        },
      ],
      budget: [
        budget("slip-9", 100, "Groceries", {
          accountId: "giro",
          splitRole: "identity",
          atm: true,
        }),
        budget("leg", 30, "Groceries", {
          accountId: "giro",
          splitRole: "leg",
          splitParentId: "slip-9",
        }),
      ],
    });
    face(entries, 50);
    expect(entries.map((row) => [row.origin, row.signed])).toEqual([
      ["in", 50],
    ]);
  });
});

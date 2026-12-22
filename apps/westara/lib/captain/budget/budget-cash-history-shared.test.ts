import { describe, expect, it } from "vitest";

import { buildCashHistoryLedger } from "@/lib/captain/budget/budget-cash-history-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

const WALLET = "wallet-a";

function row(
  id: string,
  date: string,
  amount: number,
  flow: "income" | "expense",
  category = "Groceries",
): BudgetTransactionRow {
  return {
    id,
    date,
    payee: id,
    amount,
    flow,
    category,
    notes: null,
    accountId: WALLET,
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: true,
    transferPairId: null,
    createdAt: `${date}T10:00:00Z`,
    updatedAt: `${date}T10:00:00Z`,
  };
}

// Design §4: 300 → −41,60 → −18,40 → +120 Abhebung (Offen) = 360.
const rows = [
  row("markt", "2026-10-10", 41.6, "expense"),
  row("cafe", "2026-10-11", 18.4, "expense"),
  row("atm", "2026-10-14", 120, "income", BUDGET_ACCOUNT_TRANSFER_CATEGORY),
];

describe("S2 Verlauf (done-when #11)", () => {
  const ledger = buildCashHistoryLedger({
    rows,
    balance: 360,
    walletAccountId: WALLET,
    open: [
      {
        budgetTransactionId: "giro-atm",
        date: "2026-10-14",
        payee: "",
        amount: 120,
        bankAccountId: "giro",
        walletAccountId: WALLET,
      },
    ],
  });

  it("Anfangsbestand plus all rows equals the face", () => {
    expect(ledger.opening).toBe(300);
    const total = ledger.entries.reduce((sum, e) => sum + e.signed, 0);
    expect(Math.round((ledger.opening + total) * 100) / 100).toBe(360);
    expect(ledger.opening + ledger.withdrawals + ledger.expenses).toBe(360);
  });

  it("every row carries the running Stand, newest first", () => {
    expect(ledger.entries.map((e) => [e.row.id, e.running])).toEqual([
      ["atm", 360],
      ["cafe", 240],
      ["markt", 258.4],
    ]);
  });

  it("only the open withdrawal is tagged Offen", () => {
    expect(ledger.entries.filter((e) => e.open).map((e) => e.row.id)).toEqual([
      "atm",
    ]);
    expect(ledger.entries.find((e) => e.row.id === "atm")?.kind).toBe(
      "withdrawal",
    );
  });

  it("several wallets: opening plus rows equals the summed face", () => {
    const secondExpense = {
      ...row("cafe-b", "2026-10-12", 10, "expense"),
      accountId: "wallet-b",
    };
    const secondAtm = {
      ...row(
        "atm-b",
        "2026-10-13",
        25,
        "income",
        BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      ),
      accountId: "wallet-b",
    };
    const balance = 360 + 15;
    const out = buildCashHistoryLedger({
      rows: [...rows, secondExpense, secondAtm],
      balance,
      walletAccountId: WALLET,
      walletAccountIds: [WALLET, "wallet-b"],
      open: [
        {
          budgetTransactionId: "giro-atm",
          date: "2026-10-14",
          payee: "",
          amount: 120,
          bankAccountId: "giro",
          walletAccountId: WALLET,
        },
        {
          budgetTransactionId: "giro-b",
          date: "2026-10-13",
          payee: "",
          amount: 25,
          bankAccountId: "giro",
          walletAccountId: "wallet-b",
        },
        {
          budgetTransactionId: "other",
          date: "2026-10-13",
          payee: "",
          amount: 25,
          bankAccountId: "giro",
          walletAccountId: "wallet-c",
        },
      ],
    });
    const signed = out.entries.reduce((sum, entry) => sum + entry.signed, 0);
    expect(Math.round((out.opening + signed) * 100) / 100).toBe(balance);
    expect(
      out.entries
        .filter((entry) => entry.open)
        .map((entry) => entry.row.id)
        .sort(),
    ).toEqual(["atm", "atm-b"]);
  });

  it("a deposit to Giro is an outflow of kind deposit", () => {
    const out = buildCashHistoryLedger({
      rows: [
        row(
          "dep",
          "2026-10-12",
          50,
          "expense",
          BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        ),
      ],
      balance: 0,
      walletAccountId: WALLET,
      open: [],
    });
    expect(out.opening).toBe(50);
    expect(out.entries[0]?.kind).toBe("deposit");
    expect(out.entries[0]?.running).toBe(0);
  });
});

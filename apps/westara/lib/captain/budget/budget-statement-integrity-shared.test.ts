import { describe, expect, it } from "vitest";

import {
  computeStatementIntegrity,
  roundStatementMoney,
  STATEMENT_INTEGRITY_TOLERANCE,
  signedAmountFromTx,
  statementIntegrityTxsFromBankRows,
} from "@/lib/captain/budget/budget-statement-integrity-shared";

describe("roundStatementMoney", () => {
  it("rounds to cents", () => {
    expect(roundStatementMoney(1.005)).toBe(1.01);
    expect(roundStatementMoney(10.1 + 0.2)).toBe(10.3);
  });
});

describe("signedAmountFromTx", () => {
  it("uses signedAmount when present", () => {
    expect(
      signedAmountFromTx({ signedAmount: -12.5, amount: 99, flow: "income" }),
    ).toBe(-12.5);
  });

  it("maps income/expense flow", () => {
    expect(signedAmountFromTx({ amount: 50, flow: "income" })).toBe(50);
    expect(signedAmountFromTx({ amount: 50, flow: "expense" })).toBe(-50);
  });

  it("treats bare amount as already signed", () => {
    expect(signedAmountFromTx({ amount: -3.2 })).toBe(-3.2);
  });
});

describe("computeStatementIntegrity", () => {
  it("returns balanced when opening + txs = closing", () => {
    const result = computeStatementIntegrity({
      opening: 1000,
      closing: 1120,
      transactions: [
        { amount: 200, flow: "income" },
        { amount: 80, flow: "expense" },
      ],
      currency: "EUR",
    });
    expect(result.status).toBe("balanced");
    expect(result.delta).toBe(0);
    expect(result.expectedClose).toBe(1120);
    expect(result.signedTxSum).toBe(120);
    expect(result.txCount).toBe(2);
  });

  it("statement Σ uses identity + unsplit only — never legs", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 12.57,
      transactions: [
        { amount: 87.43, flow: "expense", splitRole: "identity" },
        { amount: 40, flow: "expense", splitRole: "leg" },
        { amount: 47.43, flow: "expense", splitRole: "leg" },
      ],
    });
    expect(result.signedTxSum).toBe(-87.43);
    expect(result.txCount).toBe(1);
    expect(result.status).toBe("balanced");
  });

  it("returns gap with correct delta when off by more than tolerance", () => {
    const result = computeStatementIntegrity({
      opening: 500,
      closing: 480,
      transactions: [
        { amount: 50, flow: "expense" },
        // missing 30 expense → expected 450, bank says 480 → delta +30
      ],
    });
    expect(result.status).toBe("gap");
    expect(result.expectedClose).toBe(450);
    expect(result.delta).toBe(30);
  });

  it("treats within-tolerance as balanced", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 100 + STATEMENT_INTEGRITY_TOLERANCE,
      transactions: [],
    });
    expect(result.status).toBe("balanced");
    expect(result.delta).toBe(0);
  });

  it("flags gap just outside tolerance", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 100 + STATEMENT_INTEGRITY_TOLERANCE + 0.01,
      transactions: [],
    });
    expect(result.status).toBe("gap");
    expect(result.delta).toBe(0.02);
  });

  it("returns unknown when both balances missing", () => {
    const result = computeStatementIntegrity({
      opening: null,
      closing: null,
      transactions: [{ amount: 10, flow: "expense" }],
    });
    expect(result.status).toBe("unknown");
    expect(result.reason).toBe("missing_balances");
  });

  it("returns unknown for partial balances", () => {
    const openOnly = computeStatementIntegrity({
      opening: 1000,
      closing: null,
      transactions: [{ amount: 50, flow: "income" }],
    });
    expect(openOnly.status).toBe("unknown");
    expect(openOnly.reason).toBe("partial_balances");
    expect(openOnly.expectedClose).toBe(1050);

    const closeOnly = computeStatementIntegrity({
      opening: undefined,
      closing: 200,
      transactions: [],
    });
    expect(closeOnly.status).toBe("unknown");
    expect(closeOnly.reason).toBe("partial_balances");
  });

  it("returns multi_statement unknown even with balances", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 100,
      transactions: [],
      multiStatement: true,
    });
    expect(result.status).toBe("unknown");
    expect(result.reason).toBe("multi_statement");
  });

  it("handles empty transactions (opening equals closing)", () => {
    const balanced = computeStatementIntegrity({
      opening: 42.5,
      closing: 42.5,
      transactions: [],
    });
    expect(balanced.status).toBe("balanced");

    const gap = computeStatementIntegrity({
      opening: 42.5,
      closing: 40,
      transactions: [],
    });
    expect(gap.status).toBe("gap");
    expect(gap.delta).toBe(-2.5);
  });

  it("accepts pre-signed amounts", () => {
    const result = computeStatementIntegrity({
      opening: 1000,
      closing: 950,
      transactions: [{ signedAmount: -30 }, { signedAmount: -20 }],
    });
    expect(result.status).toBe("balanced");
  });

  it("flags currency mismatch as unknown (not a false gap)", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 90,
      transactions: [{ amount: 10, flow: "expense" }],
      currency: "EUR",
      transactionCurrencies: ["EUR", "USD"],
    });
    expect(result.status).toBe("unknown");
    expect(result.reason).toBe("currency_mismatch");
  });

  it("flags mixed tx currencies even without statement currency", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 90,
      transactions: [{ amount: 10, flow: "expense" }],
      transactionCurrencies: ["EUR", "USD"],
    });
    expect(result.status).toBe("unknown");
    expect(result.reason).toBe("currency_mismatch");
  });

  it("adopts sole tx currency when statement currency omitted", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 90,
      transactions: [{ amount: 10, flow: "expense" }],
      transactionCurrencies: ["usd", "USD"],
    });
    expect(result.status).toBe("balanced");
    expect(result.currency).toBe("USD");
  });

  it("allows matching currencies", () => {
    const result = computeStatementIntegrity({
      opening: 100,
      closing: 90,
      transactions: [{ amount: 10, flow: "expense" }],
      currency: "EUR",
      transactionCurrencies: ["EUR", "eur"],
    });
    expect(result.status).toBe("balanced");
  });

  it("includes transfers in per-account math (signed sum)", () => {
    // Transfer out -200 + salary 3000 + rent -1200 → net +1600
    const result = computeStatementIntegrity({
      opening: 5000,
      closing: 6600,
      transactions: [
        { amount: 200, flow: "expense" }, // transfer out still moves cash
        { amount: 3000, flow: "income" },
        { amount: 1200, flow: "expense" },
      ],
    });
    expect(result.signedTxSum).toBe(1600);
    expect(result.status).toBe("balanced");
  });

  it("handles debit opening (overdraft)", () => {
    const result = computeStatementIntegrity({
      opening: -50,
      closing: 25,
      transactions: [{ amount: 75, flow: "income" }],
    });
    expect(result.status).toBe("balanced");
  });

  it("returns empty_input when nothing provided", () => {
    const result = computeStatementIntegrity({
      opening: null,
      closing: null,
      transactions: [],
    });
    expect(result.status).toBe("unknown");
    expect(result.reason).toBe("empty_input");
  });
});

describe("statementIntegrityTxsFromBankRows", () => {
  it("maps bank rows and collects currencies", () => {
    const { transactions, transactionCurrencies } =
      statementIntegrityTxsFromBankRows([
        {
          amount: 12,
          flow: "expense",
          date: "2026-01-05",
          currency: "EUR",
        },
        { amount: 100, flow: "income", currency: "EUR" },
      ]);
    expect(transactions).toHaveLength(2);
    expect(transactionCurrencies).toEqual(["EUR", "EUR"]);
    expect(
      computeStatementIntegrity({
        opening: 0,
        closing: 88,
        transactions,
        currency: "EUR",
        transactionCurrencies,
      }).status,
    ).toBe("balanced");
  });
});

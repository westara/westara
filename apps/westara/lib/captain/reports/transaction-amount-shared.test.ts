import { describe, expect, it } from "vitest";

import {
  logbookCashFlowSign,
  normalizeTransactionAmountEur,
} from "@/lib/captain/reports/transaction-amount-shared";

/**
 * Golden household cash-flow matrix.
 * Outflow (−): money spent / left the wallet.
 * Inflow (+): money / value received.
 * Neutral (0): non-cash corporate actions.
 */
const CASH_FLOW_GOLDEN: ReadonlyArray<{
  type: string;
  sign: -1 | 0 | 1;
  sampleMagnitude: number;
  expectedNormalized: number;
}> = [
  { type: "buy", sign: -1, sampleMagnitude: 1500, expectedNormalized: -1500 },
  { type: "fee", sign: -1, sampleMagnitude: 25, expectedNormalized: -25 },
  {
    type: "transfer_out",
    sign: -1,
    sampleMagnitude: 100,
    expectedNormalized: -100,
  },
  { type: "sell", sign: 1, sampleMagnitude: 1500, expectedNormalized: 1500 },
  { type: "dividend", sign: 1, sampleMagnitude: 250, expectedNormalized: 250 },
  {
    type: "transfer_in",
    sign: 1,
    sampleMagnitude: 500,
    expectedNormalized: 500,
  },
  {
    type: "opening_balance",
    sign: 1,
    sampleMagnitude: 10_000,
    expectedNormalized: 10_000,
  },
  {
    type: "stock_split",
    sign: 0,
    sampleMagnitude: 99,
    expectedNormalized: 0,
  },
];

describe("logbookCashFlowSign", () => {
  it.each(CASH_FLOW_GOLDEN)("$type → $sign", ({ type, sign }) => {
    expect(logbookCashFlowSign(type)).toBe(sign);
  });
});

describe("normalizeTransactionAmountEur", () => {
  it.each(CASH_FLOW_GOLDEN)(
    "$type normalizes ±magnitude to $expectedNormalized",
    ({ type, sampleMagnitude, expectedNormalized }) => {
      expect(normalizeTransactionAmountEur(type, sampleMagnitude)).toBe(
        expectedNormalized,
      );
      // Idempotent on already-signed values (uses abs then type sign).
      expect(normalizeTransactionAmountEur(type, -sampleMagnitude)).toBe(
        expectedNormalized,
      );
      expect(normalizeTransactionAmountEur(type, expectedNormalized)).toBe(
        expectedNormalized,
      );
    },
  );
});

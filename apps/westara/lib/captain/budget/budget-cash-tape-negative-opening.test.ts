/**
 * #388 S3-1: the Verlauf opening takes its sign from `quantity`, the same
 * rule as the balance (`cashWalletLogbookEventValue`). `amount_eur` is stored
 * unsigned, so a card balance or overdraft opening must not show as +x with
 * a plug line. Synthetic data only.
 */
import { describe, expect, it } from "vitest";

import {
  buildCashArrivalTape,
  type CashArrivalLogbookRow,
} from "@/lib/captain/budget/budget-cash-tape-shared";

const WALLET = "wallet-synth";

function opening(
  partial: Partial<CashArrivalLogbookRow> = {},
): CashArrivalLogbookRow {
  return {
    id: "open",
    accountId: WALLET,
    date: "2030-03-01",
    createdAt: "2030-03-01T08:00:00.000Z",
    transactionType: "opening_balance",
    amountEur: 123.45,
    ...partial,
  };
}

describe("cash tape: signed opening (S3-1)", () => {
  it("a negative opening (unsigned amount_eur, negative quantity) shows −x and no plug", () => {
    const entries = buildCashArrivalTape({
      balance: -123.45,
      walletAccountIds: [WALLET],
      logbook: [opening({ quantity: -123.45 })],
      budget: [],
    });
    expect(entries.map((row) => [row.origin, row.signed, row.running])).toEqual(
      [["opening", -123.45, -123.45]],
    );
    expect(entries.some((row) => row.origin === "plug")).toBe(false);
  });

  it("a positive opening stays +x", () => {
    const entries = buildCashArrivalTape({
      balance: 123.45,
      walletAccountIds: [WALLET],
      logbook: [opening({ quantity: 123.45 })],
      budget: [],
    });
    expect(entries.map((row) => [row.origin, row.signed])).toEqual([
      ["opening", 123.45],
    ]);
  });

  it("negative opening plus a wallet Ausgabe adds up to the face", () => {
    const entries = buildCashArrivalTape({
      balance: -135.79,
      walletAccountIds: [WALLET],
      logbook: [opening({ quantity: -123.45 })],
      budget: [
        {
          id: "spend",
          accountId: WALLET,
          date: "2030-03-04",
          createdAt: "2030-03-04T10:00:00.000Z",
          flow: "expense",
          amount: 12.34,
          category: "Groceries",
        },
      ],
    });
    expect(entries.map((row) => [row.origin, row.signed, row.running])).toEqual(
      [
        ["spent", -12.34, -135.79],
        ["opening", -123.45, -123.45],
      ],
    );
  });

  it("legacy rows without quantity keep their stored value", () => {
    const entries = buildCashArrivalTape({
      balance: -50,
      walletAccountIds: [WALLET],
      logbook: [opening({ amountEur: -50 })],
      budget: [],
    });
    expect(entries.map((row) => [row.origin, row.signed])).toEqual([
      ["opening", -50],
    ]);
  });
});

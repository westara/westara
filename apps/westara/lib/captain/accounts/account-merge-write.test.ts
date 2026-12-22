import { describe, expect, it } from "vitest";

import { stageMissingKeepEurOpening } from "@/lib/captain/accounts/account-merge-write";

describe("stageMissingKeepEurOpening", () => {
  const drop = {
    id: "drop-open",
    accountId: "drop",
    symbol: "EUR",
    transactionType: "opening_balance",
    quantity: "40",
    amountEur: "40",
  };

  it("does not adopt a moved drop opening as the keep account's prior opening", () => {
    const staged = stageMissingKeepEurOpening({
      keepEur: null,
      dropEur: drop,
      movedIds: ["drop-open", "trade"],
      deletedRows: [],
    });
    expect(staged.openingBefore).toBeNull();
    expect(staged.deleteMovedId).toBe("drop-open");
    expect(staged.movedIds).toEqual(["trade"]);
    expect(staged.deletedRows).toEqual([drop]);
  });

  it("keeps the keep account opening when it already had one", () => {
    const keep = {
      id: "keep-open",
      quantity: "3",
      price: null,
      amountEur: "3",
      fxRate: "1",
      transactionDate: "2026-01-01",
      notes: null,
      name: "Opening",
    };
    const staged = stageMissingKeepEurOpening({
      keepEur: keep,
      dropEur: drop,
      movedIds: ["trade"],
      deletedRows: [drop],
    });
    expect(staged.openingBefore).toEqual({
      quantity: "3",
      price: null,
      amountEur: "3",
      fxRate: "1",
      transactionDate: "2026-01-01",
      notes: null,
      name: "Opening",
    });
    expect(staged.deleteMovedId).toBeNull();
    expect(staged.movedIds).toEqual(["trade"]);
    expect(staged.deletedRows).toEqual([drop]);
  });

  it("leaves a drop opening that was not moved for the statement path alone", () => {
    const staged = stageMissingKeepEurOpening({
      keepEur: null,
      dropEur: null,
      movedIds: ["trade"],
      deletedRows: [],
    });
    expect(staged.openingBefore).toBeNull();
    expect(staged.deleteMovedId).toBeNull();
    expect(staged.movedIds).toEqual(["trade"]);
    expect(staged.deletedRows).toEqual([]);
  });
});

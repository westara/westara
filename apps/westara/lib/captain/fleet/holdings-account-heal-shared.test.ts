import { describe, expect, it } from "vitest";

import {
  planCrossAccountSymbolConsolidation,
  selectLooseLogbookIdsToMove,
} from "@/lib/captain/fleet/holdings-account-heal-shared";

describe("planCrossAccountSymbolConsolidation", () => {
  it("moves trades onto the account that already holds the ticker", () => {
    const plan = planCrossAccountSymbolConsolidation({
      symbol: "MSTR",
      holdings: [{ accountId: "depot-a", quantity: 660 }],
      transactions: [
        { accountId: "depot-a", transactionType: "opening_balance" },
        { accountId: "depot-b", transactionType: "sell" },
      ],
    });

    expect(plan).toEqual({
      symbol: "MSTR",
      canonicalAccountId: "depot-a",
      moveFromAccountIds: ["depot-b"],
    });
  });

  it("skips when multiple open holdings exist on different accounts", () => {
    const plan = planCrossAccountSymbolConsolidation({
      symbol: "MSTR",
      holdings: [
        { accountId: "depot-a", quantity: 100 },
        { accountId: "depot-b", quantity: 200 },
      ],
      transactions: [
        { accountId: "depot-a", transactionType: "buy" },
        { accountId: "depot-b", transactionType: "sell" },
      ],
    });

    expect(plan).toBeNull();
  });

  it("does not move eToro/CSV fills onto another depot (same ticker is two positions)", () => {
    const plan = planCrossAccountSymbolConsolidation({
      symbol: "MSTR",
      holdings: [{ accountId: "vr-depot", quantity: 660 }],
      transactions: [
        { accountId: "vr-depot", transactionType: "buy" },
        {
          accountId: "etoro-depot",
          transactionType: "buy",
          externalRef: "etoro:pos:1000000001",
          importHash: "abc123",
        },
        {
          accountId: "etoro-depot",
          transactionType: "sell",
          externalRef: "etoro:pos:1000000001",
          importHash: "def456",
        },
      ],
    });

    expect(plan).toBeNull();
  });

  it("still moves identity-less rows when another depot has vendor fills", () => {
    const plan = planCrossAccountSymbolConsolidation({
      symbol: "MSTR",
      holdings: [{ accountId: "depot-a", quantity: 660 }],
      transactions: [
        { accountId: "depot-a", transactionType: "opening_balance" },
        { accountId: "depot-b", transactionType: "sell" },
        {
          accountId: "etoro-depot",
          transactionType: "buy",
          externalRef: "etoro:pos:1",
        },
      ],
    });

    expect(plan).toEqual({
      symbol: "MSTR",
      canonicalAccountId: "depot-a",
      moveFromAccountIds: ["depot-b"],
    });
  });

  it("does not merge closed vendor books when dest already has the same external_ref", () => {
    const plan = planCrossAccountSymbolConsolidation({
      symbol: "MSTR",
      holdings: [],
      transactions: [
        {
          accountId: "vr-depot",
          transactionType: "buy",
          externalRef: "etoro:pos:1000000001",
        },
        {
          accountId: "vr-depot",
          transactionType: "sell",
          externalRef: "etoro:pos:1000000001",
        },
        {
          accountId: "etoro-depot",
          transactionType: "buy",
          externalRef: "etoro:pos:1000000001",
        },
        {
          accountId: "etoro-depot",
          transactionType: "sell",
          externalRef: "etoro:pos:1000000001",
        },
      ],
    });

    expect(plan).toBeNull();
  });

  it("treats empty-string identity as vendor (unique indexes use IS NOT NULL)", () => {
    const plan = planCrossAccountSymbolConsolidation({
      symbol: "MSTR",
      holdings: [{ accountId: "depot-a", quantity: 10 }],
      transactions: [
        { accountId: "depot-a", transactionType: "buy" },
        {
          accountId: "depot-b",
          transactionType: "sell",
          externalRef: "",
        },
      ],
    });

    expect(plan).toBeNull();
  });
});

describe("selectLooseLogbookIdsToMove", () => {
  it("drops vendor-identified rows even when the planner listed their account", () => {
    expect(
      selectLooseLogbookIdsToMove({
        moveFromAccountIds: ["depot-b"],
        transactions: [
          {
            id: "loose",
            accountId: "depot-b",
            transactionType: "sell",
          },
          {
            id: "etoro",
            accountId: "depot-b",
            transactionType: "buy",
            externalRef: "etoro:pos:1",
          },
          {
            id: "other",
            accountId: "depot-a",
            transactionType: "buy",
          },
        ],
      }),
    ).toEqual(["loose"]);
  });

  it("does not reassign empty-string identity (unique index is IS NOT NULL)", () => {
    expect(
      selectLooseLogbookIdsToMove({
        moveFromAccountIds: ["depot-b"],
        transactions: [
          {
            id: "empty-ref",
            accountId: "depot-b",
            transactionType: "sell",
            externalRef: "",
          },
          {
            id: "empty-hash",
            accountId: "depot-b",
            transactionType: "buy",
            importHash: "",
          },
        ],
      }),
    ).toEqual([]);
  });
});

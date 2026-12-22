import { describe, expect, it } from "vitest";

import {
  type BudgetOutboxEntry,
  partitionBudgetOutboxEntriesForOwner,
} from "@/lib/captain/budget/budget-outbox-shared";

function entry(id: number, ownerUserId?: string): BudgetOutboxEntry {
  return {
    id,
    createdAt: id,
    ownerUserId,
    operation: { kind: "delete", id: `tx-${id}` },
  };
}

describe("partitionBudgetOutboxEntriesForOwner", () => {
  it("replays only entries stamped with the session user", () => {
    const { owned, foreign } = partitionBudgetOutboxEntriesForOwner(
      [entry(1, "user-a"), entry(2, "user-b"), entry(3, "user-a")],
      "user-a",
    );
    expect(owned.map((e) => e.id)).toEqual([1, 3]);
    expect(foreign.map((e) => e.id)).toEqual([2]);
  });

  it("treats legacy unowned entries as foreign", () => {
    const { owned, foreign } = partitionBudgetOutboxEntriesForOwner(
      [entry(1), entry(2, "user-a")],
      "user-a",
    );
    expect(owned.map((e) => e.id)).toEqual([2]);
    expect(foreign.map((e) => e.id)).toEqual([1]);
  });

  it("never matches an empty owner id against unowned entries", () => {
    const { owned } = partitionBudgetOutboxEntriesForOwner([entry(1)], "");
    expect(owned).toEqual([]);
  });
});

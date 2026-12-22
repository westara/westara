import { describe, expect, it } from "vitest";

import {
  budgetOutboxFlushShouldStop,
  extractLocalConflictFields,
} from "@/lib/captain/budget/budget-outbox-conflict-shared";

describe("budgetOutboxFlushShouldStop", () => {
  const conflicts = new Set([7]);

  it("stops an automatic flush on an unresolved conflict", () => {
    expect(budgetOutboxFlushShouldStop(7, conflicts)).toBe(true);
  });

  it("lets a keep-mine retry replay that entry", () => {
    expect(budgetOutboxFlushShouldStop(7, conflicts, 7)).toBe(false);
  });

  it("does not stop entries that are not in conflict", () => {
    expect(budgetOutboxFlushShouldStop(8, conflicts)).toBe(false);
    expect(budgetOutboxFlushShouldStop(undefined, conflicts)).toBe(false);
  });
});

describe("extractLocalConflictFields", () => {
  it("reads create payload fields", () => {
    expect(
      extractLocalConflictFields({
        kind: "create",
        tempId: "tmp_1",
        payload: {
          payee: "  REWE  ",
          amount: 42.5,
          category: "groceries",
          flow: "expense",
        },
      }),
    ).toEqual({
      localPayee: "REWE",
      localAmount: 42.5,
      localCategory: "groceries",
      localFlow: "expense",
    });
  });

  it("reads patch payload fields", () => {
    expect(
      extractLocalConflictFields({
        kind: "patch",
        id: "tx_1",
        payload: { payee: "Aldi", amount: 10 },
      }),
    ).toMatchObject({
      localPayee: "Aldi",
      localAmount: 10,
    });
  });

  it("returns empty for delete operations", () => {
    expect(extractLocalConflictFields({ kind: "delete", id: "tx_2" })).toEqual(
      {},
    );
  });
});

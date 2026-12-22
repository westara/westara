import { beforeEach, describe, expect, it, vi } from "vitest";

const patchMock = vi.fn();
const deleteLogbookMock = vi.fn();
const createLogbookMock = vi.fn();

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  patchBudgetTransactionClient: (...args: unknown[]) => patchMock(...args),
}));

vi.mock("@/lib/captain/logbook/logbook-api-client", () => ({
  deleteLogbookTransactionClient: (...args: unknown[]) =>
    deleteLogbookMock(...args),
  createLogbookTransactionClient: (...args: unknown[]) =>
    createLogbookMock(...args),
}));

import {
  reapplyBudgetRuleApplyChanges,
  restoreBudgetRuleApplyChanges,
} from "@/lib/captain/budget/budget-rules-undo-shared";

describe("budget rules apply undo helpers", () => {
  beforeEach(() => {
    patchMock.mockReset();
    patchMock.mockResolvedValue({});
    deleteLogbookMock.mockReset();
    deleteLogbookMock.mockResolvedValue({ ok: true });
    createLogbookMock.mockReset();
    createLogbookMock.mockResolvedValue({ ok: true, transaction: {} });
  });

  it("restores previous category/flow for each change", async () => {
    await restoreBudgetRuleApplyChanges([
      {
        transactionId: "t1",
        fromCategory: "Other",
        fromFlow: "expense",
        toCategory: "Groceries",
        toFlow: "expense",
      },
    ]);
    expect(patchMock).toHaveBeenCalledWith("t1", {
      category: "Other",
      flow: "expense",
    });
  });

  it("restores payee when the apply snapshot renamed it", async () => {
    await restoreBudgetRuleApplyChanges([
      {
        transactionId: "t1",
        fromCategory: "Other",
        fromFlow: "expense",
        toCategory: "Groceries",
        toFlow: "expense",
        fromPayee: "PAYPAL *REWE",
        toPayee: "Rewe",
      },
    ]);
    expect(patchMock).toHaveBeenCalledWith("t1", {
      category: "Other",
      flow: "expense",
      payee: "PAYPAL *REWE",
    });
  });

  it("removes the tin deposit when the apply is undone", async () => {
    await restoreBudgetRuleApplyChanges([
      {
        transactionId: "booking-1",
        fromCategory: "Other",
        fromFlow: "expense",
        toCategory: "Account transfer",
        toFlow: "expense",
        cashDeposit: {
          logbookTransactionId: "log-1",
          accountId: "tin",
          amount: 1000,
          date: "2026-09-11",
          name: "Bargeldautomat",
        },
      },
    ]);
    expect(deleteLogbookMock).toHaveBeenCalledWith("log-1");
  });

  it("reapplies target category/flow", async () => {
    await reapplyBudgetRuleApplyChanges([
      {
        transactionId: "t1",
        fromCategory: "Other",
        fromFlow: "expense",
        toCategory: "Groceries",
        toFlow: "expense",
      },
    ]);
    expect(patchMock).toHaveBeenCalledWith("t1", {
      category: "Groceries",
      flow: "expense",
    });
  });
});

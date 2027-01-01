import { beforeEach, describe, expect, it, vi } from "vitest";

const patchMock = vi.fn();
const syncDepositMock = vi.fn();

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  patchBudgetTransactionClient: (...args: unknown[]) => patchMock(...args),
}));

vi.mock("@/lib/captain/budget/budget-cash-wallet-client-shared", () => ({
  syncWithdrawalDepositClient: (...args: unknown[]) => syncDepositMock(...args),
}));

import {
  reapplyBudgetRuleApplyChanges,
  restoreBudgetRuleApplyChanges,
} from "@/lib/captain/budget/budget-rules-undo-shared";

describe("budget rules apply undo helpers", () => {
  beforeEach(() => {
    patchMock.mockReset();
    patchMock.mockResolvedValue({});
    syncDepositMock.mockReset();
    syncDepositMock.mockResolvedValue(undefined);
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

  const withdrawal = {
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
  } as const;

  it.each([
    ["undo", restoreBudgetRuleApplyChanges],
    ["redo", reapplyBudgetRuleApplyChanges],
  ])(
    "takes the wallet deposit along on %s, after the category",
    async (_name, run) => {
      await run([withdrawal]);
      expect(syncDepositMock).toHaveBeenCalledExactlyOnceWith("booking-1");
      expect(patchMock.mock.invocationCallOrder[0]).toBeLessThan(
        syncDepositMock.mock.invocationCallOrder[0] ?? 0,
      );
    },
  );

  it("changes the other bookings and then says that a deposit had to stay", async () => {
    syncDepositMock.mockRejectedValueOnce(new Error("spent already"));
    await expect(
      restoreBudgetRuleApplyChanges([
        withdrawal,
        { ...withdrawal, transactionId: "booking-2" },
      ]),
    ).rejects.toThrow("spent already");
    expect(patchMock).toHaveBeenCalledTimes(2);
    expect(syncDepositMock).toHaveBeenCalledTimes(2);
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

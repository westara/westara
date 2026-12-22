import { describe, expect, it } from "vitest";

import {
  canSubmitBudgetTransactionAccount,
  hasBudgetTransactionAccountId,
  resolveBudgetTransactionAccountForSave,
} from "@/lib/captain/budget/budget-transaction-account-shared";

describe("hasBudgetTransactionAccountId", () => {
  it("accepts a non-empty id", () => {
    expect(hasBudgetTransactionAccountId("acct-1")).toBe(true);
  });

  it("rejects missing or blank ids", () => {
    expect(hasBudgetTransactionAccountId(null)).toBe(false);
    expect(hasBudgetTransactionAccountId(undefined)).toBe(false);
    expect(hasBudgetTransactionAccountId("")).toBe(false);
    expect(hasBudgetTransactionAccountId("   ")).toBe(false);
  });
});

describe("canSubmitBudgetTransactionAccount", () => {
  it("waits for the picker options even when the row already has an account", () => {
    expect(
      canSubmitBudgetTransactionAccount({
        accountsLoaded: false,
        accountId: "acct-1",
      }),
    ).toBe(false);
    expect(
      canSubmitBudgetTransactionAccount({
        accountsLoaded: true,
        accountId: "acct-1",
      }),
    ).toBe(true);
  });

  it("lets edit save without an account once options have loaded", () => {
    expect(
      canSubmitBudgetTransactionAccount({
        accountsLoaded: true,
        accountId: "",
        mode: "edit",
      }),
    ).toBe(true);
    expect(
      canSubmitBudgetTransactionAccount({
        accountsLoaded: true,
        accountId: "",
        mode: "create",
      }),
    ).toBe(false);
  });
});

describe("resolveBudgetTransactionAccountForSave", () => {
  it("blocks create when no account is available", () => {
    expect(
      resolveBudgetTransactionAccountForSave({
        mode: "create",
        selectedId: "",
        existingId: null,
        fallbackId: null,
      }),
    ).toEqual({ accountId: null, missingRequired: true });
  });

  it("keeps the stored account on edit when the picker is blank", () => {
    expect(
      resolveBudgetTransactionAccountForSave({
        mode: "edit",
        selectedId: "",
        existingId: "acct-keep",
        fallbackId: "acct-other",
      }),
    ).toEqual({ accountId: "acct-keep", missingRequired: false });
  });

  it("does not attach sole cash on an unlinked edit", () => {
    expect(
      resolveBudgetTransactionAccountForSave({
        mode: "edit",
        selectedId: "",
        existingId: null,
        fallbackId: "acct-only",
      }),
    ).toEqual({ accountId: null, missingRequired: false });
  });
});

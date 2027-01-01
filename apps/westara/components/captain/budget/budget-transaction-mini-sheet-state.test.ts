import { describe, expect, it } from "vitest";

import {
  buildMiniSheetCreateInput,
  initialMiniSheetState,
  localTodayIso,
  miniSheetKontoMovable,
  untouchedMiniSheetCategory,
} from "@/components/captain/budget/budget-transaction-mini-sheet-state";
import { prepareBudgetBookingEditSave } from "@/lib/captain/budget/budget-booking-edit-shared";
import { budgetCategoryOptionsForFlow } from "@/lib/captain/budget/budget-categories-shared";
import { resolveBudgetTransactionAccountForSave } from "@/lib/captain/budget/budget-transaction-account-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

/** Synthetic bank-imported, contract-linked, split identity row. */
const ORIGINAL: BudgetTransactionRow = {
  id: "00000000-0000-4000-8000-0000000000d1",
  date: "2026-09-03",
  payee: "Testmarkt Nord",
  amount: 42.5,
  flow: "expense",
  category: "Groceries",
  notes: null,
  accountId: "acct-original-giro",
  statementId: "stmt-1",
  importHash: "hash-abc",
  importNote: "Kartenzahlung 03.09.",
  cleared: true,
  transferPairId: null,
  contractId: "contract-1",
  splitParentId: null,
  splitRole: "identity",
  splitLegCount: 2,
  createdAt: "2026-09-03T08:00:00.000Z",
  updatedAt: "2026-09-03T08:00:00.000Z",
};

describe("localTodayIso", () => {
  it("formats the local calendar day", () => {
    expect(localTodayIso(new Date(2026, 9, 8, 23, 30))).toBe("2026-10-08");
    expect(localTodayIso(new Date(2026, 0, 2, 0, 5))).toBe("2026-01-02");
  });
});

describe("Duplicate create payload", () => {
  it("carries only form fields: no import hash, statement, contract or split", () => {
    const state = initialMiniSheetState("edit", 2026, 9, ORIGINAL, "expense");
    const prepared = prepareBudgetBookingEditSave({
      payee: state.payee,
      bankMemo: state.bankMemo,
      importHash: null,
      notes: null,
      noteDraft: state.note,
    });
    const account = resolveBudgetTransactionAccountForSave({
      mode: "create",
      selectedId: "acct-cash",
      existingId: null,
      fallbackId: "acct-fallback",
    });
    const payload = buildMiniSheetCreateInput({
      date: ` ${localTodayIso(new Date(2026, 9, 8))} `,
      payee: prepared.payee,
      amount: 42.5,
      flow: state.flow,
      category: state.category,
      accountId: account.accountId as string,
      notePatch: prepared.notePatch,
    });

    expect(payload).toEqual({
      date: "2026-10-08",
      payee: "Testmarkt Nord",
      amount: 42.5,
      flow: "expense",
      category: "Groceries",
      accountId: "acct-cash",
    });
    for (const key of [
      "importHash",
      "importNote",
      "statementId",
      "contractId",
      "splitParentId",
      "splitRole",
      "cleared",
    ]) {
      expect(payload).not.toHaveProperty(key);
    }
  });

  it("keeps the visible note on the copy", () => {
    const payload = buildMiniSheetCreateInput({
      date: "2026-10-08",
      payee: "Testmarkt Nord",
      amount: 1,
      flow: "expense",
      category: "Groceries",
      accountId: "acct-cash",
      notePatch: { notes: "Wocheneinkauf" },
    });
    expect(payload.notes).toBe("Wocheneinkauf");
  });

  it("an empty account choice does not fall back to the original's account", () => {
    const resolved = resolveBudgetTransactionAccountForSave({
      mode: "create",
      selectedId: "",
      existingId: null,
      fallbackId: null,
    });
    expect(resolved).toEqual({ accountId: null, missingRequired: true });
  });
});

describe("miniSheetKontoMovable", () => {
  const open = { fieldsFrozen: false };
  const imported = {
    importHash: "bankcsv:acct-1:ref:SYNTH-1:-9.99",
    splitRole: null,
  };

  it("shows the Konto picker on an imported booking in edit", () => {
    expect(miniSheetKontoMovable("edit", false, open, imported)).toBe(true);
  });

  it("keeps it hidden on manual bookings, copies, create and split rows", () => {
    expect(
      miniSheetKontoMovable("edit", false, open, { importHash: null }),
    ).toBe(false);
    expect(
      miniSheetKontoMovable("edit", false, open, { importHash: "  " }),
    ).toBe(false);
    expect(miniSheetKontoMovable("edit", false, open, null)).toBe(false);
    expect(miniSheetKontoMovable("edit", true, open, imported)).toBe(false);
    expect(miniSheetKontoMovable("create", false, open, imported)).toBe(false);
    expect(
      miniSheetKontoMovable("edit", false, { fieldsFrozen: true }, imported),
    ).toBe(false);
    for (const splitRole of ["identity", "leg"]) {
      expect(
        miniSheetKontoMovable("edit", false, open, { ...imported, splitRole }),
      ).toBe(false);
    }
  });
});

describe("category of a new booking before one is picked", () => {
  const expense = budgetCategoryOptionsForFlow("expense");

  it("stays open instead of filing under the first category", () => {
    expect(initialMiniSheetState("create", 2026, 12, null, "expense")).toEqual(
      expect.objectContaining({ category: "Other" }),
    );
  });

  it("takes the shop's category from the payee", () => {
    expect(untouchedMiniSheetCategory("expense", "REWE", expense)).toBe(
      "Groceries",
    );
    expect(untouchedMiniSheetCategory("expense", "Rew", expense)).toBe("Other");
    expect(untouchedMiniSheetCategory("expense", "Netflix", expense)).toBe(
      "Subscriptions",
    );
  });

  it("stays open when the shop's category is hidden", () => {
    const offered = expense.filter((row) => row.value !== "Subscriptions");
    expect(untouchedMiniSheetCategory("expense", "Netflix", offered)).toBe(
      "Other",
    );
  });

  it("keeps the first source for income", () => {
    const income = budgetCategoryOptionsForFlow("income");
    expect(untouchedMiniSheetCategory("income", "REWE", income)).toBe(
      income[0]?.value,
    );
  });
});

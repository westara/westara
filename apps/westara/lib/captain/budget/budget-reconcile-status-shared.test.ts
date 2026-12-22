import { describe, expect, it } from "vitest";

import { budgetReconcileKeepBothKey } from "@/lib/captain/budget/budget-reconcile-keep-both-shared";
import {
  budgetReconcileStatusLine,
  resolveBudgetReconcileStatus,
  shouldOpenBudgetReconcileSheet,
} from "@/lib/captain/budget/budget-reconcile-status-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

function tx(
  partial: Partial<BudgetTransactionRow> & Pick<BudgetTransactionRow, "id">,
): BudgetTransactionRow {
  return {
    date: "2026-07-05",
    payee: "REWE",
    amount: 42.5,
    flow: "expense",
    category: "Groceries",
    notes: null,
    accountId: null,
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-07-05T10:00:00.000Z",
    updatedAt: "2026-07-05T10:00:00.000Z",
    ...partial,
  };
}

describe("budget-reconcile-status-shared", () => {
  it("reports all clear when imports are reconciled", () => {
    const status = resolveBudgetReconcileStatus([
      tx({ id: "m1", cleared: true, importHash: "bankcsv:1" }),
      tx({ id: "m2", payee: "Salary", flow: "income", amount: 3000 }),
    ]);
    expect(status).toEqual({ state: "all_clear" });
    expect(budgetReconcileStatusLine(status)).toMatch(/reconciled/i);
  });

  it("does not throw when an imported payee is hidden", () => {
    expect(
      resolveBudgetReconcileStatus([
        tx({ id: "i1", importHash: "bankcsv:1", payee: "" }),
        tx({ id: "i2", importHash: "bankcsv:2", payee: "" }),
      ]),
    ).toEqual({ state: "all_clear" });
  });

  it("shows nothing (all clear) for pure imports with no manual matches", () => {
    // This is the key behavior change: raw imports are not "noise" to review.
    const status = resolveBudgetReconcileStatus([
      tx({ id: "i1", importHash: "bankcsv:1" }),
      tx({ id: "i2", importHash: "bankcsv:2" }),
    ]);
    expect(status).toEqual({ state: "all_clear" });
  });

  it("flags needs_review only when there are actual duplicate pairs", () => {
    const manual = tx({ id: "m1", payee: "REWE", amount: 42.5 });
    const imported = tx({
      id: "i1",
      importHash: "bankcsv:1",
      payee: "REWE Markt",
      amount: 42.5,
    });

    const status = resolveBudgetReconcileStatus([manual, imported]);
    expect(status.state).toBe("needs_review");
    if (status.state === "needs_review") {
      expect(status.matchPairCount).toBe(1);
      // The line now talks about duplicates, not raw import count
      expect(budgetReconcileStatusLine(status)).toMatch(/possible duplicate/i);
    }
  });

  it("clears the whisper when the captain keeps both lookalikes", () => {
    const manual = tx({ id: "m1", payee: "REWE", amount: 42.5 });
    const imported = tx({
      id: "i1",
      importHash: "bankcsv:1",
      payee: "REWE Markt",
      amount: 42.5,
    });
    const keys = new Set([budgetReconcileKeepBothKey(imported.id, manual.id)]);
    expect(resolveBudgetReconcileStatus([manual, imported], keys)).toEqual({
      state: "all_clear",
    });
  });

  it("still counts remaining pairs after keep-both on one lookalike", () => {
    const keptManual = tx({ id: "m1", payee: "GROK", amount: 4 });
    const keptImported = tx({
      id: "i1",
      importHash: "bankais:1",
      payee: "GROK",
      amount: 4,
    });
    const otherManual = tx({
      id: "m2",
      payee: "REWE",
      amount: 42.5,
      date: "2026-07-06",
    });
    const otherImported = tx({
      id: "i2",
      importHash: "bankcsv:2",
      payee: "REWE Markt",
      amount: 42.5,
      date: "2026-07-06",
    });
    const keys = new Set([
      budgetReconcileKeepBothKey(keptImported.id, keptManual.id),
    ]);
    const status = resolveBudgetReconcileStatus(
      [keptManual, keptImported, otherManual, otherImported],
      keys,
    );
    expect(status.state).toBe("needs_review");
    if (status.state === "needs_review") {
      expect(status.matchPairCount).toBe(1);
    }
  });
  it("S3-16: the badge pairs same-last-4 duplicate accounts only with the account context, like the sheet", () => {
    const rows = [
      tx({
        id: "a",
        payee: "ABSCHLUSS PER",
        amount: 9.5,
        accountId: "acc-a",
        importHash: "bankais:finapi:tx-synth-abschluss-a",
      }),
      tx({
        id: "b",
        payee: "ABSCHLUSS PER",
        amount: 9.5,
        accountId: "acc-b",
        importHash: "bankais:finapi:tx-synth-abschluss-b",
      }),
    ];
    const sameLast4 = {
      accountIbanLast4ById: new Map<string, string | null>([
        ["acc-a", "6622"],
        ["acc-b", "6622"],
      ]),
    };
    const differentLast4 = {
      accountIbanLast4ById: new Map<string, string | null>([
        ["acc-a", "6622"],
        ["acc-b", "7104"],
      ]),
    };
    expect(resolveBudgetReconcileStatus(rows)).toEqual({ state: "all_clear" });
    expect(
      resolveBudgetReconcileStatus(rows, undefined, differentLast4),
    ).toEqual({ state: "all_clear" });
    expect(resolveBudgetReconcileStatus(rows, undefined, sameLast4).state).toBe(
      "needs_review",
    );
  });

  it("never auto-opens the reconcile sheet from URL when there are no matches", () => {
    expect(
      shouldOpenBudgetReconcileSheet({
        manualOpen: false,
        requestedByUrl: true,
        dismissed: false,
        status: { state: "all_clear" },
      }),
    ).toBe(false);

    expect(
      shouldOpenBudgetReconcileSheet({
        manualOpen: false,
        requestedByUrl: true,
        dismissed: false,
        status: { state: "needs_review", unclearedCount: 1, matchPairCount: 1 },
      }),
    ).toBe(true);

    expect(
      shouldOpenBudgetReconcileSheet({
        manualOpen: false,
        requestedByUrl: true,
        dismissed: true,
        status: { state: "needs_review", unclearedCount: 1, matchPairCount: 1 },
      }),
    ).toBe(false);

    expect(
      shouldOpenBudgetReconcileSheet({
        manualOpen: true,
        requestedByUrl: false,
        dismissed: true,
        status: { state: "all_clear" },
      }),
    ).toBe(true);
  });
});

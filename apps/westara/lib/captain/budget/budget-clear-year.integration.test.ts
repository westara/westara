import { afterAll, describe, expect, it } from "vitest";
import { createBudgetEntry, getBudgetRows } from "@/lib/captain/budget";
import { clearBudgetPlannedYear } from "@/lib/captain/budget/budget-clear-year";
import { BUDGET_TRANSACTION_ROLLUP_NOTES } from "@/lib/captain/budget/budget-rollup-shared";
import { budgetEntryCreateSchema } from "@/lib/validations";
import {
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("clearBudgetPlannedYear", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("zeros planned amounts and keeps actuals / other years", async () => {
    const captain = await registerEphemeralCaptain("budget-clear-year");
    userIds.push(captain.id);

    await createBudgetEntry(
      captain.id,
      budgetEntryCreateSchema.parse({
        year: 2026,
        month: 1,
        category: "Rent",
        flow: "expense",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 1200,
        actual: 0,
      }),
    );
    await createBudgetEntry(
      captain.id,
      budgetEntryCreateSchema.parse({
        year: 2026,
        month: 1,
        category: "Groceries",
        flow: "expense",
        entryKind: "variable",
        planned: 80,
        actual: 50,
        notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
      }),
    );
    await createBudgetEntry(
      captain.id,
      budgetEntryCreateSchema.parse({
        year: 2027,
        month: 1,
        category: "Rent",
        flow: "expense",
        entryKind: "fixed",
        recurrence: "monthly",
        planned: 10,
        actual: 0,
      }),
    );

    const cleared = await clearBudgetPlannedYear(captain.id, 2026);
    expect(cleared).toBe(2);

    const rows = await getBudgetRows(captain.id);
    const rent2026 = rows.find(
      (row) => row.year === 2026 && row.category === "Rent",
    );
    const groceries = rows.find(
      (row) => row.year === 2026 && row.category === "Groceries",
    );
    const rent2027 = rows.find(
      (row) => row.year === 2027 && row.category === "Rent",
    );

    expect(rent2026).toBeUndefined();
    expect(groceries?.planned).toBe(0);
    expect(groceries?.actual).toBe(50);
    expect(groceries?.notes).toBe(BUDGET_TRANSACTION_ROLLUP_NOTES);
    expect(rent2027?.planned).toBe(10);
  }, 30_000);
});

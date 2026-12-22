import { describe, expect, it } from "vitest";
import {
  BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES,
  BUDGET_TRANSACTION_ROLLUP_NOTES,
  budgetEntryActualForAggregation,
  changedBudgetRollupBucketKeys,
  collectBudgetRollupBuckets,
  countBudgetRollupActualChanges,
  isBudgetBankCsvLegacyEntry,
  isBudgetTransactionRollupEntry,
  isLegacyBucketMigrationImportHash,
  legacyMigrationPruneBucketKeys,
  sumBudgetPlannedAndActual,
} from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { buildMonthlyTrend } from "@/lib/captain/budget/budget-shared";

function entry(
  overrides: Partial<BudgetEntryRow> & Pick<BudgetEntryRow, "id" | "category">,
): BudgetEntryRow {
  return {
    year: 2025,
    month: 1,
    flow: "expense",
    entryKind: "variable",
    recurrence: "monthly",
    planned: 400,
    actual: 500,
    variance: 100,
    notes: null,
    ...overrides,
  };
}

describe("isLegacyBucketMigrationImportHash", () => {
  it("matches legacy-bucket migration hashes", () => {
    expect(
      isLegacyBucketMigrationImportHash(
        "legacy-bucket:2025:1:Groceries:expense",
      ),
    ).toBe(true);
    expect(isLegacyBucketMigrationImportHash("bankcsv:1")).toBe(false);
    expect(isLegacyBucketMigrationImportHash(null)).toBe(false);
  });
});

describe("isBudgetBankCsvLegacyEntry", () => {
  it("matches aggregate bank CSV entry notes", () => {
    expect(
      isBudgetBankCsvLegacyEntry({
        notes: BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES,
      }),
    ).toBe(true);
    expect(isBudgetBankCsvLegacyEntry({ notes: null })).toBe(false);
  });
});

describe("isBudgetTransactionRollupEntry", () => {
  it("matches auto-rollup rows", () => {
    expect(
      isBudgetTransactionRollupEntry({
        entryKind: "variable",
        recurrence: null,
        notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
      }),
    ).toBe(true);
  });

  it("rejects monthly legacy rows", () => {
    expect(
      isBudgetTransactionRollupEntry({
        entryKind: "variable",
        recurrence: "monthly",
        notes: null,
      }),
    ).toBe(false);
  });
});

describe("sumBudgetPlannedAndActual", () => {
  it("uses rollup actual only when rollup coexists with legacy row", () => {
    const rows = [
      entry({
        id: "legacy",
        category: "Groceries",
        recurrence: "monthly",
        actual: 500,
      }),
      entry({
        id: "rollup",
        category: "Groceries",
        recurrence: null,
        notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
        planned: 0,
        actual: 50,
        variance: 50,
      }),
    ];

    expect(sumBudgetPlannedAndActual(rows, "expense")).toEqual({
      planned: 400,
      actual: 50,
    });
  });

  it("excludes account transfers from planned and actual totals", () => {
    const rows = [
      entry({
        id: "groceries",
        category: "Groceries",
        planned: 400,
        actual: 120,
      }),
      entry({
        id: "transfer",
        category: "Account transfer",
        planned: 0,
        actual: 2500,
      }),
    ];

    expect(sumBudgetPlannedAndActual(rows, "expense")).toEqual({
      planned: 400,
      actual: 120,
    });
  });
});

describe("buildMonthlyTrend with rollup dedupe", () => {
  it("does not double-count legacy and rollup actuals", () => {
    const rows = [
      entry({
        id: "legacy",
        category: "Groceries",
        recurrence: "monthly",
        actual: 500,
      }),
      entry({
        id: "rollup",
        category: "Groceries",
        recurrence: null,
        notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
        planned: 0,
        actual: 50,
        variance: 50,
      }),
    ];

    expect(buildMonthlyTrend(rows, 2025)[0]?.actual).toBe(50);
  });
});

describe("collectBudgetRollupBuckets", () => {
  it("indexes buckets with rollup rows", () => {
    const rollup = entry({
      id: "rollup",
      category: "Groceries",
      recurrence: null,
      notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
    });
    const buckets = collectBudgetRollupBuckets([rollup]);
    expect(budgetEntryActualForAggregation(rollup, buckets)).toBe(
      rollup.actual,
    );
    expect(
      budgetEntryActualForAggregation(
        entry({ id: "legacy", category: "Groceries" }),
        buckets,
      ),
    ).toBe(0);
  });
});

describe("countBudgetRollupActualChanges", () => {
  const key = "2026:3:Groceries:expense";
  const other = "2026:3:Dining:expense";
  const current = {
    id: "rollup-1",
    actual: 32.5,
    notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
  };
  const count = (
    writes: [string, number][],
    rollups: [string, typeof current][],
    nonZero: { id: string; bucketKey: string }[] = [],
  ) =>
    countBudgetRollupActualChanges(
      new Map(writes.map(([k, actual]) => [k, { actual }])),
      new Map(rollups),
      nonZero,
    );

  it("is 0 when every bucket already holds its sum", () => {
    expect(count([[key, 32.5]], [[key, current]])).toBe(0);
    expect(count([], [[key, current]])).toBe(0);
    // Its own non-zero actual is the rollup itself, not a stray one.
    expect(
      count(
        [[key, 32.5]],
        [[key, current]],
        [{ id: "rollup-1", bucketKey: key }],
      ),
    ).toBe(0);
    // Float noise below a cent is the same amount.
    expect(count([[key, 32.499999]], [[key, current]])).toBe(0);
  });

  it("counts a new bucket, another amount and a missing marker", () => {
    expect(count([[key, 32.5]], [])).toBe(1);
    expect(count([[key, 40]], [[key, current]])).toBe(1);
    expect(count([[key, 0]], [[key, current]])).toBe(1);
    expect(
      count([[key, 32.5]], [[key, { ...current, notes: "planned by hand" }]]),
    ).toBe(1);
    expect(
      count(
        [
          [key, 40],
          [other, 5],
        ],
        [[key, current]],
      ),
    ).toBe(2);
  });

  it("counts a bucket where another entry still carries an actual", () => {
    expect(
      count(
        [[key, 32.5]],
        [[key, current]],
        [{ id: "legacy-1", bucketKey: key }],
      ),
    ).toBe(1);
    // A stray actual in a bucket the repair does not touch stays as it is.
    expect(
      count(
        [[key, 32.5]],
        [[key, current]],
        [{ id: "legacy-2", bucketKey: other }],
      ),
    ).toBe(0);
  });
});

describe("changedBudgetRollupBucketKeys", () => {
  const groceries = "2026:3:Groceries:expense";
  const dining = "2026:3:Dining:expense";
  const rent = "2026:3:Rent:expense";
  const rollup = (id: string, actual: number) => ({
    id,
    actual,
    notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
  });

  it("names only the buckets that move, so the rest are not rewritten", () => {
    const keys = changedBudgetRollupBucketKeys(
      new Map([
        [groceries, { actual: 32.5 }],
        [dining, { actual: 18 }],
        [rent, { actual: 900 }],
      ]),
      new Map([
        [groceries, rollup("r-1", 32.5)],
        [dining, rollup("r-2", 12)],
      ]),
      [{ id: "legacy-9", bucketKey: groceries }],
    );
    // Groceries: a stray actual to zero. Dining: new sum. Rent: no row yet.
    expect([...keys].sort()).toEqual([dining, groceries, rent].sort());
  });

  it("is empty when every bucket already holds its sum", () => {
    expect(
      changedBudgetRollupBucketKeys(
        new Map([
          [groceries, { actual: 32.5 }],
          [dining, { actual: 0 }],
        ]),
        new Map([
          [groceries, rollup("r-1", 32.5)],
          [dining, rollup("r-2", 0)],
        ]),
        [{ id: "r-1", bucketKey: groceries }],
      ).size,
    ).toBe(0);
  });
});

describe("legacyMigrationPruneBucketKeys", () => {
  const periodOf = (date: string) => {
    const match = /^(\d{4})-(\d{2})/.exec(date);
    return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
  };
  const migration = "legacy-bucket:abc";

  it("names a bucket only when a real booking sits next to a migration row", () => {
    const keys = legacyMigrationPruneBucketKeys(
      [
        // March groceries: migration + real booking -> prune.
        {
          date: "2026-03-01",
          category: "Groceries",
          flow: "expense",
          importHash: migration,
        },
        {
          date: "2026-03-20",
          category: "Groceries",
          flow: "expense",
          importHash: null,
        },
        // April groceries: migration only -> keep.
        {
          date: "2026-04-01",
          category: "Groceries",
          flow: "expense",
          importHash: migration,
        },
        // March dining: real bookings only -> nothing to prune.
        {
          date: "2026-03-05",
          category: "Dining",
          flow: "expense",
          importHash: "csv:1",
        },
        // Same month and category, other flow: a separate bucket.
        {
          date: "2026-03-07",
          category: "Groceries",
          flow: "income",
          importHash: null,
        },
        {
          date: "2026-03-01",
          category: "Dining",
          flow: "income",
          importHash: migration,
        },
      ],
      periodOf,
    );
    expect([...keys]).toEqual(["2026:3:Groceries:expense"]);
  });

  it("ignores rows without a readable date", () => {
    expect(
      legacyMigrationPruneBucketKeys(
        [
          {
            date: "",
            category: "Rent",
            flow: "expense",
            importHash: migration,
          },
          { date: "", category: "Rent", flow: "expense", importHash: null },
        ],
        periodOf,
      ).size,
    ).toBe(0);
  });
});

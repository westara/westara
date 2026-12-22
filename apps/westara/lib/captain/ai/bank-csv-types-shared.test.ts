import { describe, expect, it } from "vitest";

import {
  BANK_CSV_IMPORT_HASH_PREFIX,
  BUDGET_TRANSACTION_IMPORT_HASH_MAX,
  bankCsvImportKeyCandidates,
  bankCsvLegacyContentHash,
  budgetActualsContentKey,
  collectBankCsvReplacePlan,
  generateImportHash,
  isBankCsvImportHash,
  parseBankCsvImportRefFromHash,
} from "@/lib/captain/ai/bank-csv-types-shared";

describe("generateImportHash", () => {
  it("prefixes bankcsv and normalizes German dates", () => {
    const hash = generateImportHash({
      date: "15.03.2026",
      amount: 12.5,
      description: "  REWE  Market  ",
      flow: "expense",
    });
    expect(hash.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)).toBe(true);
    expect(hash).toContain("2026-03-15");
    expect(hash).toContain("-12.5");
    expect(hash).toContain("rewe market");
  });

  it("signs income positive and expense negative", () => {
    const income = generateImportHash({
      date: "2026-01-01",
      amount: 100,
      description: "Salary",
      flow: "income",
    });
    const expense = generateImportHash({
      date: "2026-01-01",
      amount: 100,
      description: "Salary",
      flow: "expense",
    });
    expect(income).toContain("|100|");
    expect(expense).toContain("|-100|");
    expect(income).not.toBe(expense);
  });

  it("is stable for equivalent whitespace", () => {
    const a = generateImportHash({
      date: "2026-01-02",
      amount: 5,
      description: "foo   bar",
      flow: "expense",
    });
    const b = generateImportHash({
      date: "2026-01-02",
      amount: 5,
      description: "foo bar",
      flow: "expense",
    });
    expect(a).toBe(b);
  });

  it("keeps a long CAMT purpose inside the persisted hash ceiling", () => {
    const hash = generateImportHash({
      date: "2026-09-01",
      amount: 99_999_999.99,
      description: "ü".repeat(240),
      flow: "expense",
    });
    expect(hash.length).toBeGreaterThan(128);
    expect(hash.length).toBeLessThanOrEqual(BUDGET_TRANSACTION_IMPORT_HASH_MAX);
    const aisContent = hash.replace(/^bankcsv:/, "bankais:content:");
    expect(aisContent.length).toBeLessThanOrEqual(
      BUDGET_TRANSACTION_IMPORT_HASH_MAX,
    );
  });

  it("shares a content key between AIS and CSV", () => {
    const key = budgetActualsContentKey({
      date: "15.03.2026",
      amount: 12.5,
      description: "  REWE  Market  ",
      flow: "expense",
    });
    expect(key).toBe("2026-03-15|-12.5|rewe market");
    expect(
      generateImportHash({
        date: "15.03.2026",
        amount: 12.5,
        description: "REWE Market",
        flow: "expense",
      }),
    ).toBe(`${BANK_CSV_IMPORT_HASH_PREFIX}${key}`);
  });
});

describe("isBankCsvImportHash", () => {
  it("detects importer-owned hashes only", () => {
    expect(isBankCsvImportHash("bankcsv:x")).toBe(true);
    expect(isBankCsvImportHash("manual:x")).toBe(false);
    expect(isBankCsvImportHash(null)).toBe(false);
  });
});

describe("collectBankCsvReplacePlan", () => {
  const months = new Set(["2026-08"]);

  it("drops only file-import orphans in the covered months", () => {
    const plan = collectBankCsvReplacePlan(
      [
        {
          id: "keep",
          importHash: "bankcsv:keep",
          date: "2026-08-01",
          category: "Groceries",
          flow: "expense",
        },
        {
          id: "drop",
          importHash: "bankcsv:old",
          date: "2026-08-05",
          category: "Groceries",
          flow: "expense",
        },
        {
          id: "ais",
          importHash: "bankais:finapi:tx-1",
          date: "2026-08-06",
          category: "Groceries",
          flow: "expense",
        },
        {
          id: "manual",
          importHash: null,
          date: "2026-08-07",
          category: "Groceries",
          flow: "expense",
        },
        {
          id: "other-month",
          importHash: "bankcsv:sep",
          date: "2026-09-01",
          category: "Groceries",
          flow: "expense",
        },
      ],
      new Set(["bankcsv:keep"]),
      months,
    );
    expect(plan.orphanIds).toEqual(["drop"]);
    expect(plan.rollupKeys).toEqual([
      { date: "2026-08-05", category: "Groceries", flow: "expense" },
    ]);
  });

  it("drops a split identity orphan and rollups its legs, not leftover category only", () => {
    const plan = collectBankCsvReplacePlan(
      [
        {
          id: "identity",
          importHash: "bankcsv:amazon",
          date: "2026-08-01",
          category: "Other",
          flow: "expense",
          splitRole: "identity",
        },
        {
          id: "leg-groc",
          importHash: null,
          date: "2026-08-01",
          category: "Groceries",
          flow: "expense",
          splitRole: "leg",
          splitParentId: "identity",
        },
        {
          id: "leg-home",
          importHash: null,
          date: "2026-08-01",
          category: "Home & Repairs",
          flow: "expense",
          splitRole: "leg",
          splitParentId: "identity",
        },
      ],
      new Set(["bankcsv:keep-other"]),
      months,
    );
    expect(plan.orphanIds).toEqual(["identity"]);
    expect(plan.rollupKeys).toEqual([
      { date: "2026-08-01", category: "Other", flow: "expense" },
      { date: "2026-08-01", category: "Groceries", flow: "expense" },
      { date: "2026-08-01", category: "Home & Repairs", flow: "expense" },
    ]);
  });

  it("never lists a split leg as a replace orphan", () => {
    const plan = collectBankCsvReplacePlan(
      [
        {
          id: "leg",
          importHash: "bankcsv:should-not-count",
          date: "2026-08-01",
          category: "Groceries",
          flow: "expense",
          splitRole: "leg",
          splitParentId: "identity",
        },
      ],
      new Set(["bankcsv:keep"]),
      months,
    );
    expect(plan.orphanIds).toEqual([]);
  });

  it("is a no-op when keep is empty", () => {
    expect(
      collectBankCsvReplacePlan(
        [
          {
            id: "drop",
            importHash: "bankcsv:old",
            date: "2026-08-01",
            category: "Groceries",
            flow: "expense",
          },
        ],
        new Set(),
        months,
      ),
    ).toEqual({ orphanIds: [], rollupKeys: [] });
  });
});

describe("parseBankCsvImportRefFromHash", () => {
  const base = {
    date: "2026-05-19",
    amount: 12.5,
    description: "shop",
    flow: "expense" as const,
  };
  const account = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  it("returns the full ref body, including colons, for unscoped and account-scoped keys", () => {
    const unscoped = bankCsvImportKeyCandidates({
      ...base,
      ref: "INV:001",
    }).primary;
    const scoped = bankCsvImportKeyCandidates({
      ...base,
      ref: "INV:001",
      accountKeyScope: account,
    }).primary;
    const e2e = bankCsvImportKeyCandidates({
      ...base,
      ref: "INV:001",
      refSource: "e2e",
      accountKeyScope: account,
    }).primary;
    const ntry = bankCsvImportKeyCandidates({
      ...base,
      ref: "INV:002",
      refSource: "ntry",
    }).primary;
    expect(parseBankCsvImportRefFromHash(unscoped)).toBe("INV:001");
    expect(parseBankCsvImportRefFromHash(scoped)).toBe("INV:001");
    expect(parseBankCsvImportRefFromHash(e2e)).toBe("INV:001");
    expect(parseBankCsvImportRefFromHash(ntry)).toBe("INV:002");
  });

  it("returns null for a legacy content hash", () => {
    expect(parseBankCsvImportRefFromHash(bankCsvLegacyContentHash(base))).toBe(
      null,
    );
  });
});

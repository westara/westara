import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  ParsedTransaction,
  ParsedWorkbook,
} from "@/lib/captain/core/types";

const insertSpy = vi.fn();
const updateSpy = vi.fn();
const deleteSpy = vi.fn();
let existingAccountRows: Array<{ id: string; name: string }> = [];

/** Thenable drizzle-ish chain: every builder call returns itself. */
function chain(result: unknown): unknown {
  const target = () => {};
  const proxy: unknown = new Proxy(target, {
    get(_t, prop) {
      if (prop === "then") {
        return (
          resolve: (value: unknown) => unknown,
          reject: (reason: unknown) => unknown,
        ) => Promise.resolve(result).then(resolve, reject);
      }
      return () => proxy;
    },
    apply() {
      return proxy;
    },
  });
  return proxy;
}

const fakeDb = {
  select: () => chain(existingAccountRows),
  insert: (...args: unknown[]) => {
    insertSpy(...args);
    return chain([{ id: "acc-new" }]);
  },
  update: (...args: unknown[]) => {
    updateSpy(...args);
    return chain([]);
  },
  delete: (...args: unknown[]) => {
    deleteSpy(...args);
    return chain([]);
  },
  execute: async () => ({ rows: [] }),
};

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: async () => ({
    filter: { kind: "all" },
    filterUserIds: ["user-synthetic"],
  }),
  assertLedgerWriteUserId: () => "user-synthetic",
  withHouseholdLedgerWrite: async (
    _scope: unknown,
    fn: (db: unknown) => Promise<unknown>,
  ) => fn(fakeDb),
}));
vi.mock("@/lib/entitlements/symbol-quota", () => ({
  assertSymbolQuotaForSymbols: async () => {},
}));
vi.mock("@/lib/captain/fx/fx-service", () => ({
  prefetchHistoricalFxRates: async () => async () => 1,
}));
vi.mock("@/lib/captain/audit/domain-mutation-audit", () => ({
  recordStaffDomainMutation: async () => {},
}));
vi.mock("@/lib/captain/import/import-symbol-refs", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/captain/import/import-symbol-refs")
  >()),
  loadImportSymbolRefsFromDb: async () => [],
}));

import { persistWorkbookImport } from "@/lib/captain/import/import-persist";
import { ImportUnmappedTransactionGroupsError } from "@/lib/captain/import/import-transaction-accounts-shared";

function tx(accountName: string, row: number): ParsedTransaction {
  return {
    accountName,
    symbol: "SYNA",
    transactionType: "buy",
    quantity: 1,
    price: 10,
    amount: 10,
    currency: "EUR",
    fxRate: 1,
    amountEur: 10,
    transactionDate: "2026-01-15",
    importHash: `synthetic-${row}`,
    row,
  };
}

function workbook(
  accountNames: string[],
  transactions: ParsedTransaction[],
): ParsedWorkbook {
  return {
    sheetNames: [],
    accounts: accountNames.map((name, index) => ({
      name,
      slug: name.toLowerCase().replace(/\s+/g, "-"),
      accountType: "bank_portfolio",
      nativeCurrency: "EUR",
      sortOrder: index,
    })),
    holdings: [],
    transactions,
    closedPositions: [],
    dividends: [],
    budgetEntries: [],
    aumSnapshots: [],
    momentumSignals: [],
    warnings: [],
    errors: [],
  };
}

async function persistError(
  parsed: ParsedWorkbook,
  mapping?: Record<string, string>,
): Promise<unknown> {
  try {
    await persistWorkbookImport("user-synthetic", parsed, undefined, {
      transactionAccountMapping: mapping,
    });
    return null;
  } catch (err) {
    return err;
  }
}

describe("persistWorkbookImport — unmapped transaction groups", () => {
  beforeEach(() => {
    insertSpy.mockClear();
    updateSpy.mockClear();
    deleteSpy.mockClear();
    existingAccountRows = [];
  });

  it("rejects with a typed error before any write", async () => {
    const err = await persistError(
      workbook(["Synthetic Depot A"], [tx("Synthetic Depot B", 2)]),
      {},
    );
    expect(err).toBeInstanceOf(ImportUnmappedTransactionGroupsError);
    const typed = err as ImportUnmappedTransactionGroupsError;
    expect(typed.code).toBe("IMPORT_UNMAPPED_TRANSACTION_GROUPS");
    expect(typed.keys).toEqual(["Synthetic Depot B"]);
    expect(typed.reason.key).toBe("linkTransactionGroups");
    expect(insertSpy).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it("rejects when only some groups are mapped", async () => {
    existingAccountRows = [{ id: "acc-mb", name: "Synthetic MB" }];
    const err = await persistError(
      workbook([], [tx("Group One", 2), tx("Group Two", 3)]),
      { "Group One": "acc-mb" },
    );
    expect(err).toBeInstanceOf(ImportUnmappedTransactionGroupsError);
    expect((err as ImportUnmappedTransactionGroupsError).keys).toEqual([
      "Group Two",
    ]);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("treats a mapping to a depot the captain does not own as unmapped", async () => {
    existingAccountRows = [{ id: "acc-mb", name: "Synthetic MB" }];
    const err = await persistError(workbook([], [tx("Group One", 2)]), {
      "Group One": "acc-someone-else",
    });
    expect(err).toBeInstanceOf(ImportUnmappedTransactionGroupsError);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("lets a fully mapped commit through to the writes", async () => {
    existingAccountRows = [{ id: "acc-mb", name: "Synthetic MB" }];
    const err = await persistError(workbook([], [tx("Group One", 2)]), {
      "Group One": "acc-mb",
    });
    expect(err).not.toBeInstanceOf(ImportUnmappedTransactionGroupsError);
    expect(insertSpy).toHaveBeenCalled();
  });

  it("accepts a group named like an account the workbook creates", async () => {
    const err = await persistError(
      workbook(["Synthetic Depot A"], [tx("Synthetic Depot A", 2)]),
    );
    expect(err).not.toBeInstanceOf(ImportUnmappedTransactionGroupsError);
    expect(insertSpy).toHaveBeenCalled();
  });
});

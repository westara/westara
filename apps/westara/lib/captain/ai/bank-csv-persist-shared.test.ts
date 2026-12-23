import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  bankCsvReplaceOrphanIds,
  countBankImportCreatedFlows,
  persistBankCsvToBudget,
  sumBankImportCreatedRows,
} from "@/lib/captain/ai/bank-csv-persist-shared";
import { generateImportHash } from "@/lib/captain/ai/bank-csv-types-shared";

const { bulkCreateBudgetTransactionsClient } = vi.hoisted(() => ({
  bulkCreateBudgetTransactionsClient: vi.fn(),
}));

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  bulkCreateBudgetTransactionsClient,
}));

const ACCOUNT_ID = "acct-giro";

const saveOptions = {
  mergeMode: "add" as const,
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: true,
};

function row(partial?: {
  date?: string;
  description?: string;
  hashDescription?: string;
  amount?: number;
  flow?: "expense" | "income";
  category?: string;
}) {
  return {
    id: "r1",
    date: partial?.date ?? "2026-08-01",
    amount: partial?.amount ?? 12,
    currency: "EUR",
    flow: partial?.flow ?? ("expense" as const),
    category: partial?.category ?? "Groceries",
    description: partial?.description ?? "REWE",
    hashDescription: partial?.hashDescription,
    flags: [] as [],
  };
}

describe("bankCsvReplaceOrphanIds", () => {
  const keep = new Set(["bankcsv:keep"]);

  it("collects only file-import hashes not in the keep set", () => {
    expect(
      bankCsvReplaceOrphanIds(
        [
          { id: "keep", importHash: "bankcsv:keep" },
          { id: "drop", importHash: "bankcsv:old" },
          { id: "manual", importHash: null },
          { id: "ais", importHash: "bankais:finapi:tx-1" },
        ],
        keep,
      ),
    ).toEqual(["drop"]);
  });

  it("does not wipe a month when keep is empty", () => {
    expect(
      bankCsvReplaceOrphanIds(
        [{ id: "drop", importHash: "bankcsv:old" }],
        new Set(),
      ),
    ).toEqual([]);
  });
});

describe("persistBankCsvToBudget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bulkCreateBudgetTransactionsClient.mockResolvedValue({
      rows: [{ id: "new-1" }],
      created: 1,
      skipped: 0,
      replaced: 0,
      statement: null,
      starterRulesCreated: 0,
    });
  });

  it("refuses to save Actuals lines without a cash account", async () => {
    await expect(
      persistBankCsvToBudget([row()], saveOptions, null, {
        importNote: "test",
        accountId: null,
      }),
    ).rejects.toThrow("ACCOUNT_REQUIRED");
    expect(bulkCreateBudgetTransactionsClient).not.toHaveBeenCalled();
  });

  it("asks the server to replace file-import lines in the same POST", async () => {
    bulkCreateBudgetTransactionsClient.mockResolvedValue({
      rows: [{ id: "new-1" }],
      created: 1,
      skipped: 0,
      replaced: 2,
      statement: null,
      starterRulesCreated: 0,
    });
    const result = await persistBankCsvToBudget(
      [row()],
      { ...saveOptions, mergeMode: "replace" },
      null,
      { importNote: "run", accountId: ACCOUNT_ID },
    );
    expect(result.replaced).toBe(2);
    expect(bulkCreateBudgetTransactionsClient).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ replaceFileImport: true }),
    );
  });

  it("does not request replace when create would not run", async () => {
    bulkCreateBudgetTransactionsClient.mockRejectedValue(new Error("network"));
    await expect(
      persistBankCsvToBudget(
        [row()],
        { ...saveOptions, mergeMode: "replace" },
        null,
        {
          importNote: "run",
          accountId: ACCOUNT_ID,
        },
      ),
    ).rejects.toThrow("network");
    expect(bulkCreateBudgetTransactionsClient).toHaveBeenCalledOnce();
  });

  it("counts created rows by flow so the parts sum to Hinzu", async () => {
    const createdRows = [
      ...Array.from({ length: 40 }, (_, index) => ({
        id: `e-${index}`,
        flow: "expense" as const,
      })),
      ...Array.from({ length: 5 }, (_, index) => ({
        id: `i-${index}`,
        flow: "income" as const,
      })),
    ];
    expect(countBankImportCreatedFlows(createdRows)).toEqual({
      expenseCount: 40,
      incomeCount: 5,
    });
    expect(40 + 5).toBe(createdRows.length);
    bulkCreateBudgetTransactionsClient.mockResolvedValue({
      rows: createdRows,
      created: 45,
      skipped: 105,
      replaced: 0,
      statement: null,
      starterRulesCreated: 0,
    });
    const sent = Array.from({ length: 45 }, (_, index) =>
      row({
        description: `SYNTH-${index}`,
        category: `Cat-${index % 31}`,
        flow: index < 40 ? "expense" : "income",
        date: "2023-08-18",
      }),
    );
    const result = await persistBankCsvToBudget(sent, saveOptions, null, {
      importNote: "SYNTH",
      accountId: ACCOUNT_ID,
    });
    expect(result.expenseLineCount + result.incomeLineCount).toBe(45);
    expect(result.expenseLineCount).toBe(40);
    expect(result.incomeLineCount).toBe(5);
  });

  it("counts unreadable date rows apart from rows already there", async () => {
    bulkCreateBudgetTransactionsClient.mockResolvedValue({
      rows: [{ id: "new-1" }],
      created: 1,
      skipped: 4,
      replaced: 0,
      statement: null,
      starterRulesCreated: 0,
    });
    const result = await persistBankCsvToBudget(
      [row(), row({ date: "not-a-date", description: "BAD" })],
      saveOptions,
      null,
      { importNote: "run", accountId: ACCOUNT_ID },
    );
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(4);
    expect(result.conversionFailed).toBe(1);
  });

  it("counts a fully unreadable file without calling it already there", async () => {
    const result = await persistBankCsvToBudget(
      [
        row({ date: "not-a-date", description: "BAD" }),
        row({ date: "still-bad", amount: 0, description: "ZERO" }),
      ],
      saveOptions,
      null,
      { importNote: "run", accountId: ACCOUNT_ID },
    );
    expect(bulkCreateBudgetTransactionsClient).not.toHaveBeenCalled();
    expect(result.created).toBe(0);
    expect(result.conversionFailed).toBe(2);
    expect(result.skipped).toBe(0);
  });

  it("add mode does not request replace", async () => {
    await persistBankCsvToBudget([row()], saveOptions, null, {
      importNote: "run",
      accountId: ACCOUNT_ID,
    });
    expect(bulkCreateBudgetTransactionsClient).toHaveBeenCalledOnce();
    expect(bulkCreateBudgetTransactionsClient).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ replaceFileImport: false }),
    );
  });

  it("hashes persist on hashDescription so title/memo split does not duplicate", async () => {
    await persistBankCsvToBudget(
      [
        row({
          description: "REWE Markt GmbH\nREWE SAGT DANKE",
          hashDescription: "REWE SAGT DANKE",
        }),
      ],
      saveOptions,
      null,
      { importNote: "run", accountId: ACCOUNT_ID },
    );
    const payload = bulkCreateBudgetTransactionsClient.mock
      .calls[0]?.[0] as Array<{
      payee: string;
      importHash: string | null;
    }>;
    expect(payload[0]?.payee.startsWith("REWE Markt GmbH")).toBe(true);
    expect(payload[0]?.importHash).toBe(
      generateImportHash({
        date: "2026-08-01",
        amount: 12,
        description: "REWE SAGT DANKE",
        flow: "expense",
      }),
    );
  });
});

describe("sumBankImportCreatedRows", () => {
  it("adds in cents, so ten times 0.10 is 1.00", () => {
    const rows = Array.from({ length: 10 }, () => ({
      flow: "expense",
      amount: "0.10",
      category: "Groceries",
    }));
    expect(
      sumBankImportCreatedRows([
        ...rows,
        { flow: "income", amount: 3270.005, category: "Salary" },
      ]),
    ).toEqual({
      expenseTotal: 1,
      incomeTotal: 3270.01,
      categorizedCount: 11,
    });
  });

  it("counts a row without a real category as not assigned", () => {
    expect(
      sumBankImportCreatedRows([
        { flow: "expense", amount: -5, category: "Other" },
        { flow: "expense", amount: 5, category: " " },
        { flow: "expense", amount: "x", category: "Groceries" },
      ]),
    ).toEqual({ expenseTotal: 10, incomeTotal: 0, categorizedCount: 1 });
  });
});

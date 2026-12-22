import { describe, expect, it } from "vitest";

import { generateImportHash } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  budgetReconcileAcceptSchema,
  budgetReconcileRestoreSchema,
  budgetTransactionBulkCreateSchema,
  budgetTransactionCreateSchema,
  budgetTransactionPatchSchema,
  budgetTransactionSplitSchema,
} from "@/lib/validations/captain";

const valid = {
  date: "2026-08-12",
  payee: "REWE",
  amount: 12.5,
  flow: "expense" as const,
  category: "Groceries",
  accountId: "00000000-0000-4000-8000-000000000001",
};

describe("bulk create slotMatchText (C-1 card window text, never stored)", () => {
  it("accepts and trims an optional bounded string on bulk lines only", () => {
    const body = budgetTransactionBulkCreateSchema.parse({
      transactions: [
        { ...valid, slotMatchText: "  MUSTER MAX\nSHOP Umsatz vom 1.1.2023 " },
        valid,
      ],
    });
    expect(body.transactions[0]?.slotMatchText).toBe(
      "MUSTER MAX\nSHOP Umsatz vom 1.1.2023",
    );
    expect(body.transactions[1]).not.toHaveProperty("slotMatchText");
    expect(
      budgetTransactionBulkCreateSchema.safeParse({
        transactions: [{ ...valid, slotMatchText: "x".repeat(501) }],
      }).success,
    ).toBe(false);
    expect(
      budgetTransactionBulkCreateSchema.safeParse({
        transactions: [{ ...valid, slotMatchText: 12 }],
      }).success,
    ).toBe(false);
  });

  it("single create still rejects it (strict)", () => {
    expect(
      budgetTransactionCreateSchema.safeParse({
        ...valid,
        slotMatchText: "MUSTER MAX",
      }).success,
    ).toBe(false);
  });
});

describe("budgetTransactionCreateSchema", () => {
  it("requires a Captain account id", () => {
    expect(budgetTransactionCreateSchema.safeParse(valid).success).toBe(true);
    const missing = budgetTransactionCreateSchema.safeParse({
      date: valid.date,
      payee: valid.payee,
      amount: valid.amount,
      flow: valid.flow,
      category: valid.category,
    });
    expect(missing.success).toBe(false);
    if (missing.success) return;
    expect(
      missing.error.issues.some((issue) => issue.path[0] === "accountId"),
    ).toBe(true);
  });

  it("rejects Ask protected placeholder categories on PATCH", () => {
    expect(
      budgetTransactionPatchSchema.safeParse({
        category: "Geschützte Kategorie 1",
      }).success,
    ).toBe(false);
    expect(
      budgetTransactionPatchSchema.safeParse({ category: "Groceries" }).success,
    ).toBe(true);
  });

  it("rejects Ask protected placeholder categories on CREATE", () => {
    expect(
      budgetTransactionCreateSchema.safeParse({
        ...valid,
        category: "Geschützte Kategorie 1",
      }).success,
    ).toBe(false);
  });

  it("rejects patching accountId back to null", () => {
    const parsed = budgetTransactionPatchSchema.safeParse({
      accountId: null,
    });
    expect(parsed.success).toBe(false);
  });

  it("accepts a split payload with remainder category", () => {
    expect(
      budgetTransactionSplitSchema.safeParse({
        parts: [{ amount: 40, category: "Groceries" }],
        remainderCategory: "Household",
      }).success,
    ).toBe(true);
    expect(
      budgetTransactionSplitSchema.safeParse({
        parts: [],
        remainderCategory: "Household",
      }).success,
    ).toBe(false);
  });

  it("rejects public PATCH of importHash", () => {
    const parsed = budgetTransactionPatchSchema.safeParse({
      importHash: "reconcile:drop:x",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects public PATCH of cleared and transferPairId", () => {
    expect(
      budgetTransactionPatchSchema.safeParse({ cleared: false }).success,
    ).toBe(false);
    expect(
      budgetTransactionPatchSchema.safeParse({
        transferPairId: valid.accountId,
      }).success,
    ).toBe(false);
  });

  it("accepts more than 100 duplicate pairs", () => {
    const pairs = Array.from({ length: 104 }, (_, i) => {
      const n = String(i + 1).padStart(12, "0");
      return {
        keepId: `00000000-0000-4000-8000-${n}`,
        dropId: `00000000-0000-4000-8001-${n}`,
      };
    });
    expect(budgetReconcileAcceptSchema.safeParse({ pairs }).success).toBe(true);
  });

  it("accepts keepId/dropId and shims importedId/manualId", () => {
    expect(
      budgetReconcileAcceptSchema.safeParse({
        pairs: [{ keepId: valid.accountId, dropId: valid.accountId }],
      }).success,
    ).toBe(true);
    const shimmed = budgetReconcileAcceptSchema.safeParse({
      pairs: [{ importedId: valid.accountId, manualId: valid.accountId }],
    });
    expect(shimmed.success).toBe(true);
    if (shimmed.success) {
      expect(shimmed.data.pairs[0]).toEqual({
        keepId: valid.accountId,
        dropId: valid.accountId,
      });
    }
  });

  it("accepts restore pair ids and rejects snapshot bodies", () => {
    const parsed = budgetReconcileRestoreSchema.safeParse({
      pairIds: [valid.accountId],
    });
    expect(parsed.success).toBe(true);
    expect(
      budgetReconcileRestoreSchema.safeParse({
        snapshots: [
          {
            id: valid.accountId,
            cleared: false,
            transferPairId: null,
            importHash: "bankais:x",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("accepts replaceFileImport on bulk create", () => {
    const parsed = budgetTransactionBulkCreateSchema.safeParse({
      transactions: [
        {
          date: valid.date,
          payee: valid.payee,
          amount: valid.amount,
          flow: valid.flow,
          category: valid.category,
          accountId: valid.accountId,
        },
      ],
      replaceFileImport: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.replaceFileImport).toBe(true);
    }
  });

  it("accepts a CAMT hash from a long purpose and a five-digit amount", () => {
    const importHash = generateImportHash({
      date: "2026-09-01",
      amount: 12345.67,
      description: `SVWZ+${"Miete Nebenkosten".repeat(12)}`,
      flow: "expense",
    });
    expect(importHash.length).toBeGreaterThan(128);
    const parsed = budgetTransactionBulkCreateSchema.safeParse({
      transactions: [
        {
          ...valid,
          amount: 12345.67,
          payee: "Vermieter",
          importHash,
        },
      ],
      statement: {
        opening: 1000,
        closing: 2000,
        currency: "EUR",
        source: "camt",
        integrityStatus: "balanced",
        integrityDelta: 0,
        signedTxSum: -12345.67,
        txCount: 1,
      },
    });
    expect(parsed.success).toBe(true);

    const aisContentHash = importHash.replace(/^bankcsv:/, "bankais:content:");
    expect(aisContentHash.length).toBeGreaterThan(importHash.length);
    expect(
      budgetTransactionCreateSchema.safeParse({
        ...valid,
        importHash: aisContentHash,
      }).success,
    ).toBe(true);
  });

  it("accepts bankPayee on a bank-import line, including null", () => {
    const parsed = budgetTransactionBulkCreateSchema.safeParse({
      transactions: [
        { ...valid, bankPayee: null },
        {
          ...valid,
          amount: 145.83,
          payee: "JET OLV",
          bankPayee: "PAYONE GmbH",
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.transactions[1]?.bankPayee).toBe("PAYONE GmbH");
    expect(
      budgetTransactionCreateSchema.safeParse({
        ...valid,
        bankPayee: "x".repeat(257),
      }).success,
    ).toBe(false);
  });

  it("requires an account id on every bulk-create line", () => {
    const parsed = budgetTransactionBulkCreateSchema.safeParse({
      transactions: [
        {
          date: valid.date,
          payee: valid.payee,
          amount: valid.amount,
          flow: valid.flow,
          category: valid.category,
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});

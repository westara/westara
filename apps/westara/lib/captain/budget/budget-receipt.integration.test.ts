import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { bookEnvelopeEnabled } from "@/lib/crypto/book-envelope-core";
import { withUserDb } from "@/lib/db";
import {
  budgetReceiptLines,
  budgetReceiptMatches,
} from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("Amazon receipt persist", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("commits line evidence without a CSV blob and round-trips GDPR export", async () => {
    const { commitAmazonReceiptEvidence } = await import(
      "@/lib/captain/budget/budget-receipt"
    );
    const { createBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-transactions"
    );
    const { exportCaptainData } = await import(
      "@/lib/captain/core/data-export"
    );

    const captain = await registerEphemeralCaptain("receipt-persist");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-receipt-${Date.now()}`,
    );
    const identity = await createBudgetTransaction(captain.id, {
      date: "2026-09-02",
      payee: "Amazon EU",
      amount: 40,
      flow: "expense",
      category: "Other",
      accountId,
    });

    const lines = [
      {
        orderId: "302-aaa",
        orderDate: "2026-09-01",
        asin: "B00FOOD",
        title: "Kaffee",
        quantity: 1,
        amount: 40,
        status: "Shipped",
        sourceHash: "amazonoh|302-aaa|B00FOOD|2026-09-01|4000",
      },
    ];
    await commitAmazonReceiptEvidence(captain.id, identity.id, lines);
    await commitAmazonReceiptEvidence(captain.id, identity.id, lines);

    const stored = await withUserDb(captain.id, async (db) => {
      const matches = await db
        .select()
        .from(budgetReceiptMatches)
        .where(eq(budgetReceiptMatches.identityId, identity.id));
      const receiptLines = await db
        .select()
        .from(budgetReceiptLines)
        .where(eq(budgetReceiptLines.userId, captain.id));
      return { matches, receiptLines };
    });
    expect(stored.matches).toHaveLength(1);
    expect(stored.receiptLines).toHaveLength(1);
    const storedTitle = stored.receiptLines[0]?.title ?? "";
    if (bookEnvelopeEnabled()) {
      expect(storedTitle).toMatch(/^enc:book:v1:/);
    } else {
      expect(storedTitle).toBe("Kaffee");
    }
    expect(stored.receiptLines[0]).not.toHaveProperty("csv");
    expect(JSON.stringify(stored)).not.toMatch(/Order ID,Order Date/);

    const dump = await exportCaptainData(captain.id);
    expect(dump.budgetReceiptMatches).toHaveLength(1);
    expect(dump.budgetReceiptLines).toHaveLength(1);
    expect(dump.budgetReceiptLines[0]?.title).toBe("Kaffee");
    expect(dump.budgetReceiptMatches[0]?.identityId).toBe(identity.id);
  });

  it("throws RECEIPT_NO_MATCH when no unique Amazon debit covers the file", async () => {
    const { isDomainErrorCode } = await import("@/lib/api/domain-error-shared");
    const { previewAmazonReceiptMatch } = await import(
      "@/lib/captain/budget/budget-receipt"
    );
    const { createBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-transactions"
    );

    const captain = await registerEphemeralCaptain("receipt-nomatch");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-receipt-nm-${Date.now()}`,
    );
    await createBudgetTransaction(captain.id, {
      date: "2026-09-02",
      payee: "Cafe Central",
      amount: 40,
      flow: "expense",
      category: "Restaurants",
      accountId,
    });
    await expect(
      previewAmazonReceiptMatch(captain.id, {
        csvText: `Order ID,Order Date,Total Owed,ASIN,Product Name,Quantity,Order Status
302-aaa,2026-09-01,40.00,B00FOOD,Kaffee,1,Shipped
`,
        year: 2026,
        month: 9,
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "RECEIPT_NO_MATCH"),
    );
  });
});

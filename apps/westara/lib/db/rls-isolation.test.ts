/**
 * Integration tests: tenant A data is invisible to tenant B under FORCE RLS.
 * Skips when DATABASE_URL is unset (local unit runs without Postgres).
 * Dynamic imports keep auth/session off the unit-test module graph.
 *
 * Covers holdings (baseline) + budget_transactions + logbook transactions +
 * household_billing (owner-scoped) + help_article_votes + receipt matches/lines.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

const testRunId = `rls-${Date.now()}`;
const password = "test-password-12";

type TestUser = { id: string; email: string };

describe.skipIf(!hasDb)("RLS tenant isolation", () => {
  let userA: TestUser;
  let userB: TestUser;
  let holdingId: string | undefined;
  let budgetTxId: string | undefined;
  let receiptMatchId: string | undefined;
  let receiptLineId: string | undefined;
  let logbookTxId: string | undefined;
  let householdIdA: string | undefined;

  beforeAll(async () => {
    if (!hasDb) return;
    const { registerCaptainAccount } = await import("@/lib/auth/credentials");
    const { withUserDb } = await import("@/lib/db");
    const {
      accounts,
      budgetReceiptLines,
      budgetReceiptMatches,
      budgetTransactions,
      holdings,
      transactions,
    } = await import("@/lib/db/domain-schema");

    userA = await registerCaptainAccount({
      email: `${testRunId}-a@example.com`,
      password,
      displayName: "Tenant A",
      allowEmailLocal: true,
    });
    userB = await registerCaptainAccount({
      email: `${testRunId}-b@example.com`,
      password,
      displayName: "Tenant B",
      allowEmailLocal: true,
    });

    const { ensureOwnedHousehold } = await import(
      "@/lib/entitlements/household"
    );
    const owned = await ensureOwnedHousehold(userA.id, "RLS Household A");
    householdIdA = owned.id;

    await withUserDb(userA.id, async (db) => {
      const [account] = await db
        .insert(accounts)
        .values({
          userId: userA.id,
          name: "RLS Test Broker",
          slug: `rls-test-${testRunId}`,
        })
        .returning({ id: accounts.id });

      const [holding] = await db
        .insert(holdings)
        .values({
          userId: userA.id,
          accountId: account.id,
          symbol: "RLSTST",
          assetClass: "bitcoin",
          quantity: "1",
          marketValue: "1000",
        })
        .returning({ id: holdings.id });
      holdingId = holding.id;

      const [budgetTx] = await db
        .insert(budgetTransactions)
        .values({
          userId: userA.id,
          date: "2026-08-01",
          payee: "RLS Budget Payee",
          amount: "42.00",
          flow: "expense",
          category: "groceries",
        })
        .returning({ id: budgetTransactions.id });
      budgetTxId = budgetTx.id;

      const [receiptMatch] = await db
        .insert(budgetReceiptMatches)
        .values({
          userId: userA.id,
          identityId: budgetTx.id,
          source: "amazon_order_history",
          sourceHash: `amazonoh:rls:${testRunId}`,
        })
        .returning({ id: budgetReceiptMatches.id });
      receiptMatchId = receiptMatch.id;

      const [receiptLine] = await db
        .insert(budgetReceiptLines)
        .values({
          matchId: receiptMatch.id,
          userId: userA.id,
          orderId: "302-rls",
          orderDate: "2026-08-01",
          asin: "B00RLS",
          title: "RLS Coffee",
          quantity: "1",
          amount: "42.00",
          status: "Shipped",
          sourceHash: `amazonoh|302-rls|B00RLS|2026-08-01|4200`,
        })
        .returning({ id: budgetReceiptLines.id });
      receiptLineId = receiptLine.id;

      const [logbookTx] = await db
        .insert(transactions)
        .values({
          userId: userA.id,
          accountId: account.id,
          symbol: "RLSTST",
          transactionType: "buy",
          quantity: "1",
          price: "100",
          amount: "100",
          amountEur: "100",
          transactionDate: "2026-08-01",
        })
        .returning({ id: transactions.id });
      logbookTxId = logbookTx.id;
    });
  }, 60_000);

  afterAll(async () => {
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of [userA?.id, userB?.id]) {
      if (id) {
        try {
          await deleteTestUser(id);
        } catch (err) {
          console.warn("RLS cleanup failed for user", id, err);
        }
      }
    }
  });

  it("user B cannot see user A holdings", async () => {
    const { getFleetRows } = await import("@/lib/captain/fleet");

    const rowsA = await getFleetRows(userA.id);
    expect(rowsA.some((row) => row.id === holdingId)).toBe(true);

    const rowsB = await getFleetRows(userB.id);
    expect(rowsB.some((row) => row.symbol === "RLSTST")).toBe(false);
  }, 30_000);

  it("user B cannot see user A budget_transactions", async () => {
    const budgetId = budgetTxId;
    if (budgetId == null) {
      throw new Error("budgetTxId not set by beforeAll");
    }
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");

    const rowsA = await withUserDb(userA.id, async (db) =>
      db
        .select({ id: budgetTransactions.id })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.id, budgetId)),
    );
    expect(rowsA.some((r) => r.id === budgetId)).toBe(true);

    const rowsB = await withUserDb(userB.id, async (db) =>
      db
        .select({ id: budgetTransactions.id })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.id, budgetId)),
    );
    expect(rowsB).toHaveLength(0);
  }, 30_000);

  it("user B cannot see user A budget receipt matches or lines", async () => {
    const matchId = receiptMatchId;
    const lineId = receiptLineId;
    if (matchId == null || lineId == null) {
      throw new Error("receipt ids not set by beforeAll");
    }
    const { withUserDb } = await import("@/lib/db");
    const { budgetReceiptLines, budgetReceiptMatches } = await import(
      "@/lib/db/domain-schema"
    );
    const { eq } = await import("drizzle-orm");

    const matchesA = await withUserDb(userA.id, async (db) =>
      db
        .select({ id: budgetReceiptMatches.id })
        .from(budgetReceiptMatches)
        .where(eq(budgetReceiptMatches.id, matchId)),
    );
    expect(matchesA.some((row) => row.id === matchId)).toBe(true);

    const matchesB = await withUserDb(userB.id, async (db) =>
      db
        .select({ id: budgetReceiptMatches.id })
        .from(budgetReceiptMatches)
        .where(eq(budgetReceiptMatches.id, matchId)),
    );
    expect(matchesB).toHaveLength(0);

    const linesB = await withUserDb(userB.id, async (db) =>
      db
        .select({ id: budgetReceiptLines.id })
        .from(budgetReceiptLines)
        .where(eq(budgetReceiptLines.id, lineId)),
    );
    expect(linesB).toHaveLength(0);
  }, 30_000);

  it("user B cannot see user A logbook transactions", async () => {
    const logbookId = logbookTxId;
    if (logbookId == null) {
      throw new Error("logbookTxId not set by beforeAll");
    }
    const { withUserDb } = await import("@/lib/db");
    const { transactions } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");

    const rowsA = await withUserDb(userA.id, async (db) =>
      db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.id, logbookId)),
    );
    expect(rowsA.some((r) => r.id === logbookId)).toBe(true);

    const rowsB = await withUserDb(userB.id, async (db) =>
      db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.id, logbookId)),
    );
    expect(rowsB).toHaveLength(0);
  }, 30_000);

  it("user B cannot see user A household_billing", async () => {
    const householdId = householdIdA;
    if (householdId == null) {
      throw new Error("householdIdA not set by beforeAll");
    }
    const { withUserDb } = await import("@/lib/db");
    const { householdBilling } = await import("@/lib/db/entitlements-schema");
    const { eq } = await import("drizzle-orm");

    const rowsA = await withUserDb(userA.id, async (db) =>
      db
        .select({ householdId: householdBilling.householdId })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, householdId)),
    );
    expect(rowsA.some((r) => r.householdId === householdId)).toBe(true);

    const rowsB = await withUserDb(userB.id, async (db) =>
      db
        .select({ householdId: householdBilling.householdId })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, householdId)),
    );
    expect(rowsB).toHaveLength(0);
  }, 30_000);

  it("user B cannot see or overwrite user A help_article_votes", async () => {
    const { withUserDb } = await import("@/lib/db");
    const { helpArticleVotes } = await import("@/lib/db/domain-schema");
    const { and, eq } = await import("drizzle-orm");
    const { upsertHelpArticleVote } = await import(
      "@/lib/captain/help/help-useful-service"
    );

    const itemId = `rls-help-${testRunId}`;
    await upsertHelpArticleVote({
      userId: userA.id,
      itemId,
      value: "yes",
    });

    const rowsA = await withUserDb(userA.id, async (db) =>
      db
        .select({
          userId: helpArticleVotes.userId,
          itemId: helpArticleVotes.itemId,
          value: helpArticleVotes.value,
        })
        .from(helpArticleVotes)
        .where(
          and(
            eq(helpArticleVotes.userId, userA.id),
            eq(helpArticleVotes.itemId, itemId),
          ),
        ),
    );
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]?.value).toBe("yes");

    const rowsB = await withUserDb(userB.id, async (db) =>
      db
        .select({
          userId: helpArticleVotes.userId,
          itemId: helpArticleVotes.itemId,
        })
        .from(helpArticleVotes)
        .where(eq(helpArticleVotes.itemId, itemId)),
    );
    expect(rowsB).toHaveLength(0);

    // B voting same item creates B's own row — does not mutate A's.
    await upsertHelpArticleVote({
      userId: userB.id,
      itemId,
      value: "no",
    });
    const afterA = await withUserDb(userA.id, async (db) =>
      db
        .select({ value: helpArticleVotes.value })
        .from(helpArticleVotes)
        .where(
          and(
            eq(helpArticleVotes.userId, userA.id),
            eq(helpArticleVotes.itemId, itemId),
          ),
        ),
    );
    expect(afterA).toEqual([{ value: "yes" }]);
  }, 30_000);
});

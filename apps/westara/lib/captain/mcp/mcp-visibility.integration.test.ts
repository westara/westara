/**
 * MCP booking reads match the app's Einnahmen & Ausgaben list.
 *
 * Fixture household (synthetic data only): one bank account with a kept
 * import and its cleared hashed twin, a split (identity + two legs), an
 * own-account transfer, a plain manual row, and a depot account booking.
 * Plus a pagination fixture: same-date rows from one insert that share one
 * microsecond `created_at`, and siblings inside the same millisecond.
 */

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  getBudgetTransactions,
  getBudgetTransactionsPage,
} from "@/lib/captain/budget/budget-transactions-read";
import {
  type McpToolContext,
  mcpGetBudgetSummary,
  mcpListTransactions,
} from "@/lib/captain/mcp/mcp-read-tools";
import { mcpSpendingByCategory } from "@/lib/captain/mcp/mcp-roadmap-tools";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  createEphemeralCaptainTracker,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

type Key = { date: string; amount: number; flow: string; category: string };

function key(row: Key): string {
  return `${row.date}|${row.amount.toFixed(2)}|${row.flow}|${row.category}`;
}

describe.skipIf(!hasDb)("MCP booking visibility = app list", () => {
  const tenants = createEphemeralCaptainTracker();
  let userId = "";
  let context: McpToolContext;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    const captain = await tenants.register("mcp-visibility");
    userId = captain.id;
    context = {
      userId,
      personFilter: { kind: "all" },
      includeArt9: false,
      locale: "en",
    };
    const giro = await createBankCashAccount(userId, `vitest-giro-${stamp}`, {
      name: "Vitest Giro",
    });
    const depot = await withUserDb(userId, async (db) => {
      const [row] = await db
        .insert(accounts)
        .values({
          userId,
          name: "Vitest Depot",
          slug: `vitest-depot-${stamp}`,
          accountType: "bank_portfolio",
        })
        .returning({ id: accounts.id });
      return row.id;
    });

    await withOwnerDb(async (db) => {
      const base = {
        userId,
        accountId: giro,
        flow: "expense",
      } as const;
      await db.insert(budgetTransactions).values([
        // Kept import and its cleared hashed twin (reconcile drop side).
        {
          ...base,
          date: "2026-06-10",
          payee: "Vitest Markt",
          amount: "12.34",
          category: "Groceries",
          importHash: `vitest-kept-${stamp}`,
        },
        {
          ...base,
          date: "2026-06-10",
          payee: "VITEST MARKT 0001",
          amount: "12.34",
          category: "Groceries",
          importHash: `vitest-twin-${stamp}`,
          cleared: true,
        },
        // Own-account transfer: listed, but not in any total.
        {
          ...base,
          date: "2026-06-12",
          payee: "Vitest Umbuchung",
          amount: "100.00",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        },
        // Manual uncleared row without hash: listed and counted.
        {
          ...base,
          date: "2026-06-14",
          payee: "Vitest Cafe",
          amount: "5.00",
          category: "Restaurants",
        },
        // Depot booking: never Actuals.
        {
          ...base,
          accountId: depot,
          date: "2026-06-13",
          payee: "Vitest Depot Kauf",
          amount: "77.00",
          category: "Groceries",
        },
      ]);
      const [identity] = await db
        .insert(budgetTransactions)
        .values({
          ...base,
          date: "2026-06-11",
          payee: "Vitest Grossmarkt",
          amount: "50.00",
          category: "Groceries",
          importHash: `vitest-split-${stamp}`,
          splitRole: "identity",
        })
        .returning({ id: budgetTransactions.id });
      await db.insert(budgetTransactions).values([
        {
          ...base,
          date: "2026-06-11",
          payee: "Vitest Grossmarkt",
          amount: "30.00",
          category: "Groceries",
          splitRole: "leg",
          splitParentId: identity.id,
        },
        {
          ...base,
          date: "2026-06-11",
          payee: "Vitest Grossmarkt",
          amount: "20.00",
          category: "Restaurants",
          splitRole: "leg",
          splitParentId: identity.id,
        },
      ]);

      // Pagination fixture, May 2026: 7 rows in one insert with one shared
      // microsecond timestamp, 3 more inside the same millisecond.
      const shared = sql`'2026-05-20T08:00:00.123456Z'::timestamptz`;
      await db.insert(budgetTransactions).values(
        Array.from({ length: 7 }, (_, index) => ({
          ...base,
          date: "2026-05-20",
          payee: `Vitest Batch ${index + 1}`,
          amount: (1.01 + index / 100).toFixed(2),
          category: "Groceries",
          createdAt: shared,
        })),
      );
      for (const [index, micros] of ["123999", "123400", "123001"].entries()) {
        await db.insert(budgetTransactions).values({
          ...base,
          date: "2026-05-20",
          payee: `Vitest Sibling ${index + 1}`,
          amount: (2.01 + index / 100).toFixed(2),
          category: "Groceries",
          createdAt: sql.raw(`'2026-05-20T08:00:00.${micros}Z'::timestamptz`),
        });
      }
    });
  });

  afterAll(async () => {
    await tenants.cleanup();
  });

  it("list_transactions returns exactly the app list", async () => {
    const app = await getBudgetTransactions(userId, { year: 2026, month: 6 });
    const mcp = await mcpListTransactions(context, {
      from: "2026-06-01",
      to: "2026-06-30",
      limit: 200,
    });
    const appKeys = app.map((row) => key(row)).sort();
    const mcpKeys = mcp.rows.map((row) => key(row)).sort();
    expect(mcpKeys).toEqual(appKeys);
    // kept, 2 legs, transfer, manual = 5. Twin, identity, depot hidden.
    expect(mcpKeys).toHaveLength(5);
    expect(mcp.rows.some((row) => row.payee.includes("0001"))).toBe(false);
    expect(mcp.rows.some((row) => row.amount === 50)).toBe(false);
    expect(mcp.rows.some((row) => row.amount === 77)).toBe(false);
    // Lists keep own-account transfers, like the app.
    expect(mcp.rows.some((row) => row.amount === 100)).toBe(true);
  });

  it("search_transactions does not surface the hidden twin", async () => {
    const page = await mcpListTransactions(context, {
      query: "vitest markt",
      from: "2026-06-01",
      to: "2026-06-30",
    });
    expect(page.rows.map((row) => row.amount)).toEqual([12.34]);
  });

  it("get_budget_summary actuals match the app and leave out transfers", async () => {
    const summary = await mcpGetBudgetSummary(context, {
      year: 2026,
      month: 6,
    });
    const actual = (category: string) =>
      summary.byCategory
        .filter((row) => row.category === category)
        .reduce((sum, row) => sum + row.actual, 0);
    expect(actual("Groceries")).toBeCloseTo(42.34, 2); // 12.34 + leg 30
    expect(actual("Restaurants")).toBeCloseTo(25, 2); // leg 20 + manual 5
    expect(actual(BUDGET_ACCOUNT_TRANSFER_CATEGORY)).toBe(0);
    expect(summary.totals.actual).toBeCloseTo(67.34, 2);
  });

  it("spending_by_category leaves out hidden rows and transfers", async () => {
    const spending = await mcpSpendingByCategory(context, {
      mode: "legacy",
      year: 2026,
      month: 6,
      group: "category",
    });
    const byKey = new Map(spending.buckets.map((b) => [b.key, b.amount]));
    expect(byKey.get("Groceries")).toBeCloseTo(42.34, 2);
    expect(byKey.get("Restaurants")).toBeCloseTo(25, 2);
    expect(byKey.has(BUDGET_ACCOUNT_TRANSFER_CATEGORY)).toBe(false);
    expect(spending.totalAmount).toBeCloseTo(67.34, 2);
  });

  it("list_transactions nextAfter walks µs-sharing rows on one date without gaps", async () => {
    const seen: number[] = [];
    let after: string | undefined;
    for (let guard = 0; guard < 20; guard++) {
      const page = await mcpListTransactions(context, {
        from: "2026-05-20",
        to: "2026-05-20",
        limit: 2,
        after,
      });
      seen.push(...page.rows.map((row) => row.amount));
      if (!page.truncated) break;
      expect(page.nextAfter).toBeTruthy();
      after = page.nextAfter;
    }
    expect(seen).toHaveLength(10);
    expect(new Set(seen).size).toBe(10);
  });

  it("app Year-All Mehr laden walks µs-sharing rows without gaps", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 20; guard++) {
      const page = await getBudgetTransactionsPage(userId, {
        year: 2026,
        month: 5,
        limit: 2,
        cursor,
      });
      seen.push(...page.rows.map((row) => row.id));
      if (!page.hasMore) break;
      cursor = page.nextCursor;
    }
    expect(seen).toHaveLength(10);
    expect(new Set(seen).size).toBe(10);
  });
});

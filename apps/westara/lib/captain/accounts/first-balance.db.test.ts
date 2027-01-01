/**
 * WS2 atomic first-balance DB integration tests against the isolated E2E DB:
 * 1. If the balance write fails mid-transaction, the entire transaction rolls
 *    back and zero account rows remain (no empty €0 account).
 * 2. Retrying with the same idempotencyKey after a lost response creates
 *    exactly one account with one opening-balance transaction.
 */
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));

import { createFirstBalanceAccount } from "@/lib/captain/accounts/first-balance";
import { CashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { accounts, holdings, transactions } from "@/lib/db/domain-schema";
import { assertE2eDatabaseSafe } from "@/lib/db/e2e-database-guard-shared";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("createFirstBalanceAccount (WS2 atomic DB)", () => {
  const createdUserIds: string[] = [];

  async function seedCaptain() {
    assertE2eDatabaseSafe(process.env);
    const id = randomUUID();
    const email = `ws2-atomic-${id.slice(0, 8)}@example.test`;
    await withServiceDb(async (db) => {
      await db.insert(users).values({
        id,
        email,
        name: "WS2 Test Captain",
        emailVerified: new Date(),
      });
      await db.insert(profiles).values({
        id,
        displayName: "WS2 Test Captain",
        baseCurrency: "EUR",
        timezone: "Europe/Berlin",
        onboardingCompletedAt: new Date(),
      });
    });
    await ensurePersonalHousehold(id, "WS2 Test Household");
    createdUserIds.push(id);
    return id;
  }

  afterEach(async () => {
    if (createdUserIds.length === 0) return;
    const ids = [...createdUserIds];
    createdUserIds.length = 0;
    await withServiceDb(async (db) => {
      for (const uid of ids) {
        await db.delete(holdings).where(eq(holdings.userId, uid));
        await db.delete(transactions).where(eq(transactions.userId, uid));
        await db.delete(accounts).where(eq(accounts.userId, uid));
        await db.execute(
          sql`DELETE FROM audit_log WHERE user_id = ${uid}::uuid`,
        );
        const hids = await db.execute(
          sql`SELECT household_id FROM household_members WHERE user_id = ${uid}::uuid`,
        );
        const rows =
          (hids as unknown as { rows?: { household_id: string }[] }).rows ?? [];
        for (const r of rows) {
          await db.execute(
            sql`DELETE FROM household_billing WHERE household_id = ${r.household_id}::uuid`,
          );
          await db.execute(
            sql`DELETE FROM household_members WHERE household_id = ${r.household_id}::uuid`,
          );
          await db.execute(
            sql`DELETE FROM households WHERE id = ${r.household_id}::uuid`,
          );
        }
        await db.delete(users).where(eq(users.id, uid));
      }
    });
  });

  it("rolls back the account insert when the balance write fails", async () => {
    const userId = await seedCaptain();
    const key = `rollback_${randomUUID().replace(/-/g, "")}`;

    await expect(
      createFirstBalanceAccount(
        userId,
        {
          name: "Checking account",
          balanceEur: 2500,
          asOfDate: "2026-12-26",
          idempotencyKey: key,
        },
        {
          locale: "en",
          applySnapshotInTx: async () => {
            throw new CashSnapshotError("fxRateMissing");
          },
        },
      ),
    ).rejects.toThrow(CashSnapshotError);

    const remainingAccounts = await withServiceDb((db) =>
      db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.userId, userId)),
    );
    expect(remainingAccounts).toHaveLength(0);
  });

  it("is idempotent on retry after a lost response (1 account, 1 opening balance)", async () => {
    const userId = await seedCaptain();
    const key = `retry_${randomUUID().replace(/-/g, "")}`;

    const first = await createFirstBalanceAccount(
      userId,
      {
        name: "Girokonto",
        balanceEur: 3450.75,
        asOfDate: "2026-12-26",
        idempotencyKey: key,
      },
      { locale: "de" },
    );
    expect(first.created).toBe(true);

    // Simulate client retry with the exact same idempotencyKey after a lost response.
    const second = await createFirstBalanceAccount(
      userId,
      {
        name: "Girokonto",
        balanceEur: 3450.75,
        asOfDate: "2026-12-26",
        idempotencyKey: key,
      },
      { locale: "de" },
    );
    expect(second.created).toBe(false);
    expect(second.account.id).toBe(first.account.id);

    const [accountRows, txRows] = await withServiceDb(async (db) => {
      const a = await db
        .select({ id: accounts.id, name: accounts.name })
        .from(accounts)
        .where(eq(accounts.userId, userId));
      const t = await db
        .select({
          id: transactions.id,
          quantity: transactions.quantity,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, first.account.id),
          ),
        );
      return [a, t] as const;
    });

    expect(accountRows).toHaveLength(1);
    expect(txRows).toHaveLength(1);
    expect(Number(txRows[0]?.quantity)).toBeCloseTo(3450.75, 2);
  });

  it("serializes concurrent retries with the same idempotencyKey without duplicate-slug errors", async () => {
    const userId = await seedCaptain();
    const key = `concurrent_${randomUUID().replace(/-/g, "")}`;
    const payload = {
      name: "Checking account",
      balanceEur: 1200,
      asOfDate: "2026-12-26",
      idempotencyKey: key,
    };

    const [a, b] = await Promise.all([
      createFirstBalanceAccount(userId, payload, { locale: "en" }),
      createFirstBalanceAccount(userId, payload, { locale: "en" }),
    ]);

    expect(a.account.id).toBe(b.account.id);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);

    const [accountRows, txRows] = await withServiceDb(async (db) => {
      const accs = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.userId, userId));
      const txs = await db
        .select({ id: transactions.id, quantity: transactions.quantity })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, a.account.id),
          ),
        );
      return [accs, txs] as const;
    });

    expect(accountRows).toHaveLength(1);
    expect(txRows).toHaveLength(1);
    expect(Number(txRows[0]?.quantity)).toBeCloseTo(1200, 2);
  });
});

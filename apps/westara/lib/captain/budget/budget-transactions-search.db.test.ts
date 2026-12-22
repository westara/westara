/**
 * Year-All search walks the sealed book. 1,200 owner bookings in 2026,
 * envelope on. "Typora" sits on 20 Jan and 17 Apr, behind more than 500
 * newer rows, so a 500-row page would miss both.
 *
 * Skips only when DATABASE_URL is unset.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getBudgetTransactionsPage } from "@/lib/captain/budget/budget-transactions";
import { encodeBudgetTransactionSearchCursor } from "@/lib/captain/budget/budget-transactions-search-cursor-shared";
import { getHouseholdBookDek } from "@/lib/captain/crypto/household-envelope";
import {
  bookEnvelopeEnabled,
  encryptBookField,
  isBookFieldCiphertext,
} from "@/lib/crypto/book-envelope-core";
import { withOwnerDb, withUserDb } from "@/lib/db";
import {
  accounts,
  budgetTransactions,
  householdMembers,
} from "@/lib/db/domain-schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import {
  createBankCashAccount,
  createEphemeralCaptainTracker,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const tenants = createEphemeralCaptainTracker();
const TIMEOUT_MS = 120_000;
const bookKey = Buffer.alloc(32, 11).toString("base64");
let previousBookKey: string | undefined;

type SeedRow = {
  userId: string;
  accountId: string;
  date: string;
  payee: string;
  amount: string;
  flow: "expense";
  category: string;
};

describe.skipIf(!hasDb)("Year-All budget search scan", () => {
  let ownerId = "";
  let ownerAccountId = "";

  beforeAll(async () => {
    previousBookKey = process.env.BOOK_SECRETS_KEY;
    process.env.BOOK_SECRETS_KEY = bookKey;

    const owner = await tenants.register("spend-search-owner");
    const partner = await tenants.register("spend-search-partner");
    const stranger = await tenants.register("spend-search-stranger");
    ownerId = owner.id;

    const household = await ensurePersonalHousehold(
      owner.id,
      "Vitest Spend Search",
    );
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: partner.id,
        role: "member",
      });
    });

    ownerAccountId = await createBankCashAccount(
      owner.id,
      `spend-search-owner-${owner.id.slice(0, 8)}`,
      { name: "Owner Giro" },
    );
    const partnerAccountId = await createBankCashAccount(
      partner.id,
      `spend-search-partner-${partner.id.slice(0, 8)}`,
      { name: "Partner Giro" },
    );
    const strangerAccountId = await createBankCashAccount(
      stranger.id,
      `spend-search-stranger-${stranger.id.slice(0, 8)}`,
      { name: "Stranger Giro" },
    );
    await withOwnerDb(async (db) => {
      await db
        .update(accounts)
        .set({ householdId: household.id })
        .where(eq(accounts.id, ownerAccountId));
      await db
        .update(accounts)
        .set({ householdId: household.id })
        .where(eq(accounts.id, partnerAccountId));
    });

    const dek = await getHouseholdBookDek(household.id);
    if (!dek) throw new Error("expected a household book key");
    const fillerPayee = encryptBookField("Filler booking", dek, household.id);
    const typoraPayee = encryptBookField("Typora", dek, household.id);
    const partnerPayee = encryptBookField("Typora Partner", dek, household.id);
    if (!fillerPayee || !typoraPayee || !partnerPayee) {
      throw new Error("expected sealed payees");
    }

    const ownerRows: SeedRow[] = [
      ...Array.from({ length: 600 }, () =>
        seed(owner.id, ownerAccountId, "2026-12-01", fillerPayee),
      ),
      ...Array.from({ length: 398 }, () =>
        seed(owner.id, ownerAccountId, "2026-05-02", fillerPayee),
      ),
      seed(owner.id, ownerAccountId, "2026-04-17", typoraPayee),
      ...Array.from({ length: 200 }, () =>
        seed(owner.id, ownerAccountId, "2026-02-02", fillerPayee),
      ),
      seed(owner.id, ownerAccountId, "2026-01-20", typoraPayee),
    ];
    expect(ownerRows).toHaveLength(1200);
    await insertRows(owner.id, ownerRows);
    await insertRows(partner.id, [
      seed(partner.id, partnerAccountId, "2026-03-15", partnerPayee),
    ]);
    await insertRows(stranger.id, [
      seed(stranger.id, strangerAccountId, "2026-06-15", "Typora Stranger"),
    ]);
  }, TIMEOUT_MS);

  afterAll(async () => {
    if (previousBookKey === undefined) delete process.env.BOOK_SECRETS_KEY;
    else process.env.BOOK_SECRETS_KEY = previousBookKey;
    await tenants.cleanup();
  }, TIMEOUT_MS);

  it(
    "returns both Typora rows from ciphertext and pages with a cursor",
    async () => {
      expect(bookEnvelopeEnabled()).toBe(true);
      const [stored] = await withUserDb(ownerId, async (db) =>
        db
          .select({ payee: budgetTransactions.payee })
          .from(budgetTransactions)
          .where(
            and(
              eq(budgetTransactions.userId, ownerId),
              eq(budgetTransactions.date, "2026-04-17"),
            ),
          )
          .limit(1),
      );
      expect(stored?.payee).toBeTruthy();
      expect(isBookFieldCiphertext(stored?.payee)).toBe(true);
      expect(stored?.payee.includes("Typora")).toBe(false);

      const started = performance.now();
      const page = await getBudgetTransactionsPage(
        ownerId,
        { year: 2026, search: "typora" },
        { kind: "me" },
      );
      console.info("budget.transactions.search.db", {
        scanMs: Math.round(performance.now() - started),
        matched: page.rows.length,
        hasMore: page.hasMore,
      });
      expect(page.hasMore).toBe(false);
      expect(page.rows.map((row) => row.payee)).toEqual(["Typora", "Typora"]);
      expect(page.rows.map((row) => row.date).sort()).toEqual([
        "2026-01-20",
        "2026-04-17",
      ]);

      const first = await getBudgetTransactionsPage(
        ownerId,
        { year: 2026, search: "typora", limit: 1 },
        { kind: "me" },
      );
      expect(first.rows.map((row) => row.date)).toEqual(["2026-04-17"]);
      expect(first.hasMore).toBe(true);
      expect(first.nextCursor).toBeTruthy();

      const second = await getBudgetTransactionsPage(
        ownerId,
        { year: 2026, search: "typora", limit: 1, cursor: first.nextCursor },
        { kind: "me" },
      );
      expect(second.rows.map((row) => row.date)).toEqual(["2026-01-20"]);
      expect(second.hasMore).toBe(false);

      let fillerCount = 0;
      let fillerCursor: string | null = null;
      for (let guard = 0; guard < 6; guard++) {
        const fillerPage = await getBudgetTransactionsPage(
          ownerId,
          {
            year: 2026,
            search: "filler",
            limit: 500,
            cursor: fillerCursor,
          },
          { kind: "me" },
        );
        fillerCount += fillerPage.rows.length;
        expect(
          fillerPage.rows.every((row) => row.payee === "Filler booking"),
        ).toBe(true);
        if (!fillerPage.hasMore) {
          fillerCursor = null;
          break;
        }
        fillerCursor = fillerPage.nextCursor;
        expect(fillerCursor).toBeTruthy();
      }
      expect(fillerCursor).toBeNull();
      expect(fillerCount).toBe(1198);
    },
    TIMEOUT_MS,
  );

  it(
    "hides a partner row on Me and a stranger row on All",
    async () => {
      const mine = await getBudgetTransactionsPage(
        ownerId,
        { year: 2026, search: "typora" },
        { kind: "me" },
      );
      expect(mine.rows).toHaveLength(2);
      expect(mine.rows.every((row) => row.payee === "Typora")).toBe(true);

      const all = await getBudgetTransactionsPage(
        ownerId,
        { year: 2026, search: "typora" },
        { kind: "all" },
      );
      const payees = all.rows.map((row) => row.payee).sort();
      expect(payees).toEqual(["Typora", "Typora", "Typora Partner"]);
    },
    TIMEOUT_MS,
  );

  it(
    "rejects a search cursor hashed for a different query",
    async () => {
      const cursor = encodeBudgetTransactionSearchCursor(
        {
          date: "2026-04-17",
          createdAt: "2026-04-17T00:00:00.000Z",
          id: "00000000-0000-4000-8000-000000000001",
        },
        "other",
      );
      await expect(
        getBudgetTransactionsPage(
          ownerId,
          { year: 2026, search: "typora", limit: 1, cursor },
          { kind: "me" },
        ),
      ).rejects.toMatchObject({ code: "SEARCH_CURSOR_MISMATCH" });
    },
    TIMEOUT_MS,
  );
});

function seed(
  userId: string,
  accountId: string,
  date: string,
  payee: string,
): SeedRow {
  return {
    userId,
    accountId,
    date,
    payee,
    amount: "1.00",
    flow: "expense",
    category: "Other",
  };
}

async function insertRows(userId: string, rows: SeedRow[]): Promise<void> {
  const size = 400;
  for (let index = 0; index < rows.length; index += size) {
    const slice = rows.slice(index, index + size);
    await withUserDb(userId, async (db) => {
      await db.insert(budgetTransactions).values(slice);
    });
  }
}

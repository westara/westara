/**
 * X-1: a cleared hashed twin (the drop side of a reconcile or twin-import
 * pair) must not move any cash or balance total. One check per reader that
 * used to sum every row:
 *  - Konten value (account-link-extras.ts),
 *  - booking-cash fleet net (booking-cash-fleet.ts),
 *  - manual Bargeld balance (cash-wallet-balance.ts),
 *  - cash balance history deltas (fleet/index.ts loadCashActualDeltas),
 *  - Bridge cash line (household-cash-history.ts).
 * Each test reads the total, inserts a cleared hashed twin of a visible
 * booking, reads again and asserts before == after. A cleared manual row
 * without hash is a Bargeld flag and keeps counting (control).
 *
 * Synthetic data only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAccountLinkExtras } from "@/lib/captain/accounts/account-link-extras";
import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { loadHouseholdCashFlowDays } from "@/lib/captain/bridge/household-cash-history";
import { loadBookingCashFleet } from "@/lib/captain/fleet/booking-cash-fleet";
import { loadCashActualDeltas } from "@/lib/captain/fleet/index";
import { withOwnerDb, withUserDb } from "@/lib/db";
import {
  accounts,
  budgetTransactions,
  transactions,
} from "@/lib/db/domain-schema";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import {
  createBankCashAccount,
  createEphemeralCaptainTracker,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const TODAY = "2026-12-04";
const DAY = "2026-11-20";

describe.skipIf(!hasDb)(
  "X-1: cleared hashed twins stay out of cash totals",
  () => {
    const tenants = createEphemeralCaptainTracker();
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let userId = "";
    let seq = 0;

    async function seedAccount(nativeCurrency = "EUR"): Promise<string> {
      seq += 1;
      const accountId = await createBankCashAccount(
        userId,
        `vitest-x1-${seq}-${stamp}`,
        { name: `Vitest X1 ${seq}`, nativeCurrency },
      );
      await withOwnerDb((db) =>
        db.insert(budgetTransactions).values([
          {
            userId,
            accountId,
            flow: "income",
            date: DAY,
            payee: "Vitest Gehalt",
            amount: "100.00",
            category: "Salary",
          },
          {
            userId,
            accountId,
            flow: "expense",
            date: DAY,
            payee: "Vitest Grok",
            amount: "4.38",
            category: "Software",
            importHash: `vitest-x1-kept-${seq}-${stamp}`,
          },
        ]),
      );
      return accountId;
    }

    async function addRow(
      accountId: string,
      row: { importHash: string | null; cleared: boolean },
    ): Promise<void> {
      await withOwnerDb((db) =>
        db.insert(budgetTransactions).values({
          userId,
          accountId,
          flow: "expense",
          date: DAY,
          payee: "VITEST GROK 0001",
          amount: "4.38",
          category: "Software",
          importHash: row.importHash,
          cleared: row.cleared,
        }),
      );
    }

    const addTwin = (accountId: string) =>
      addRow(accountId, {
        importHash: `vitest-x1-twin-${seq}-${stamp}-${Math.random()}`,
        cleared: true,
      });

    beforeAll(async () => {
      const captain = await tenants.register("x1-cleared-twin");
      userId = captain.id;
    });

    afterAll(async () => {
      await tenants.cleanup();
    });

    it("Konten value (account-link-extras) ignores the twin", async () => {
      const accountId = await seedAccount();
      const read = () =>
        withUserDb(userId, (db) =>
          loadAccountLinkExtras(db, [userId], [accountId]),
        ).then((map) => map.get(accountId)?.actualsNet);
      const before = await read();
      expect(before).toBeCloseTo(95.62, 2);
      await addTwin(accountId);
      expect(await read()).toBe(before);
    });

    it("Konten value (account-link-extras) counts a split booking once on a non-linked credit_card", async () => {
      seq += 1;
      const accountId = await withUserDb(userId, async (db) => {
        const [row] = await db
          .insert(accounts)
          .values({
            userId,
            name: `Vitest X1 CC ${seq}`,
            slug: `vitest-x1-cc-${seq}-${stamp}`,
            accountType: "credit_card",
            nativeCurrency: "EUR",
          })
          .returning({ id: accounts.id });
        return row.id;
      });
      await withOwnerDb(async (db) => {
        const [identity] = await db
          .insert(budgetTransactions)
          .values({
            userId,
            accountId,
            flow: "expense",
            date: DAY,
            payee: "Vitest Split",
            amount: "30.00",
            category: "Shopping",
            splitRole: "identity",
          })
          .returning({ id: budgetTransactions.id });
        await db.insert(budgetTransactions).values(
          ["10.00", "20.00"].map((amount, i) => ({
            userId,
            accountId,
            flow: "expense" as const,
            date: DAY,
            payee: "Vitest Split",
            amount,
            category: i === 0 ? "Shopping" : "Food",
            splitRole: "leg",
            splitParentId: identity.id,
          })),
        );
      });
      const extras = await withUserDb(userId, (db) =>
        loadAccountLinkExtras(db, [userId], [accountId]),
      ).then((map) => map.get(accountId));
      expect(extras?.actualsNet).toBeCloseTo(-30, 2);
    });

    it("booking-cash fleet net ignores the twin", async () => {
      // Non-EUR: not a manual Bargeld account, so the row shows this reader's
      // own booking net, not loadCashWalletBalances.
      const accountId = await seedAccount("USD");
      const read = () =>
        withUserDb(userId, (db) =>
          loadBookingCashFleet(db, [userId], new Set()),
        ).then(({ rows }) =>
          JSON.stringify(rows.filter((row) => row.accountId === accountId)),
        );
      const before = await read();
      expect(before).not.toBe("[]");
      await addTwin(accountId);
      expect(await read()).toBe(before);
    });

    it("manual Bargeld balance (cash-wallet-balance) ignores the twin, keeps a cleared manual row", async () => {
      const accountId = await seedAccount();
      const read = () =>
        withUserDb(userId, (db) =>
          loadCashWalletBalances(db, [userId], [accountId]),
        ).then((map) => map.get(accountId));
      const before = await read();
      expect(before).toBeCloseTo(95.62, 2);
      await addTwin(accountId);
      expect(await read()).toBe(before);
      // Control: cleared without hash is a bookkeeping flag and still counts.
      await addRow(accountId, { importHash: null, cleared: true });
      expect(await read()).toBeCloseTo(91.24, 2);
    });

    it("cash balance history deltas (fleet loadCashActualDeltas) ignore the twin", async () => {
      const accountId = await seedAccount();
      const scope = await resolveHouseholdLedgerScope(userId, { kind: "all" });
      const read = async () => {
        const deltas = await loadCashActualDeltas(scope, accountId);
        return JSON.stringify(
          deltas
            .map((d) => [d.date, d.signed])
            .sort((a, b) => String(a).localeCompare(String(b))),
        );
      };
      const before = await read();
      expect(JSON.parse(before)).toHaveLength(2);
      await addTwin(accountId);
      expect(await read()).toBe(before);
    });

    it("Bridge cash line (household-cash-history) ignores the twin", async () => {
      const accountId = await seedAccount();
      // Only an account with a balance is on that line.
      await withOwnerDb((db) =>
        db.insert(transactions).values({
          userId,
          accountId,
          transactionType: "opening_balance",
          symbol: "EUR",
          quantity: "100",
          price: "1",
          amount: "100",
          currency: "EUR",
          amountEur: "100",
          transactionDate: "2026-11-01",
        }),
      );
      const read = () =>
        loadHouseholdCashFlowDays(userId, { kind: "all" }, TODAY).then((days) =>
          JSON.stringify(days),
        );
      const before = await read();
      expect(JSON.parse(before).length).toBeGreaterThan(0);
      await addTwin(accountId);
      expect(await read()).toBe(before);
    });
  },
);

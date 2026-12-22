/**
 * Bargeld card ATM candidates (loadCashOverview): a cleared hashed twin of an
 * ATM slip (the drop side of a reconcile or twin-import pair) must not show
 * as a second open withdrawal. The kept slip and an ordinary unmatched slip
 * stay open, unchanged.
 *
 * Synthetic data only.
 */

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

import { withOwnerDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  createEphemeralCaptainTracker,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)(
  "Bargeld ATM candidates skip cleared hashed twins",
  () => {
    const tenants = createEphemeralCaptainTracker();
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let seq = 0;

    afterAll(async () => {
      await tenants.cleanup();
    });

    async function seed(label: string) {
      seq += 1;
      const captain = await tenants.register(`cash-twin-${label}`);
      const userId = captain.id;
      const bankId = await createBankCashAccount(
        userId,
        `vitest-atm-bank-${seq}-${stamp}`,
        { name: "Vitest Hausbank" },
      );
      const walletId = await createBankCashAccount(
        userId,
        `vitest-atm-wallet-${seq}-${stamp}`,
        { name: "Vitest Portemonnaie", isPortemonnaie: true },
      );
      return { userId, bankId, walletId };
    }

    async function addSlip(
      s: { userId: string; bankId: string },
      row: { amount: string; importHash: string | null; cleared: boolean },
    ): Promise<string> {
      const [inserted] = await withOwnerDb((db) =>
        db
          .insert(budgetTransactions)
          .values({
            userId: s.userId,
            accountId: s.bankId,
            flow: "expense",
            date: new Date().toISOString().slice(0, 10),
            payee: "Sparkasse",
            bankPayee: "Bargeldauszahlung GA 12345678",
            amount: row.amount,
            category: "Miscellaneous",
            importHash: row.importHash,
            cleared: row.cleared,
          })
          .returning({ id: budgetTransactions.id }),
      );
      return inserted?.id ?? "";
    }

    async function openIds(userId: string): Promise<string[]> {
      const { loadCashOverview } = await import(
        "@/lib/captain/budget/budget-cash-wallet"
      );
      const overview = await loadCashOverview(userId, { kind: "me" });
      return overview.open.map((row) => row.budgetTransactionId).sort();
    }

    it("a cleared hashed twin of an ATM slip is not a second open withdrawal", async () => {
      const s = await seed("twin");
      const keptId = await addSlip(s, {
        amount: "100.00",
        importHash: `vitest-atm-kept-${seq}-${stamp}`,
        cleared: false,
      });
      expect(await openIds(s.userId)).toEqual([keptId]);
      await addSlip(s, {
        amount: "100.00",
        importHash: `vitest-atm-twin-${seq}-${stamp}`,
        cleared: true,
      });
      expect(await openIds(s.userId)).toEqual([keptId]);
    });

    it("unmatched non-twin slips stay open next to the twin", async () => {
      const s = await seed("plain");
      const manualId = await addSlip(s, {
        amount: "50.00",
        importHash: null,
        cleared: false,
      });
      // Cleared without hash is a Bargeld flag, not a twin: it stays a candidate.
      const flaggedId = await addSlip(s, {
        amount: "20.00",
        importHash: null,
        cleared: true,
      });
      const before = await openIds(s.userId);
      expect(before).toEqual([manualId, flaggedId].sort());
      await addSlip(s, {
        amount: "50.00",
        importHash: `vitest-atm-twin-${seq}-${stamp}`,
        cleared: true,
      });
      expect(await openIds(s.userId)).toEqual(before);
    });
  },
);

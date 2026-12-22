import { eq } from "drizzle-orm";

import { registerCaptainAccount } from "@/lib/auth/credentials";
import { teardownOwnedHouseholdsForUserDelete } from "@/lib/billing/archive-household-billing";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { accounts, auditLog, emailConsent } from "@/lib/db/domain-schema";

/** Meets production password policy for ephemeral Vitest captains. */
export const VITEST_TEST_PASSWORD = "test-password-12";

export type EphemeralCaptain = {
  id: string;
  email: string;
  name: string | null;
};

/**
 * Registers an isolated captain (`vitest-{label}-{ts}-{rand}@example.com`).
 *
 * Prefer {@link createEphemeralCaptainTracker} in suites that create **more than
 * one** captain — a single `let userId` is easily overwritten and leaves
 * households in Ops "Recent households".
 *
 * Always delete with `deleteTestUser` (or tracker.cleanup) in `afterAll`.
 */
export async function registerEphemeralCaptain(
  label: string,
): Promise<EphemeralCaptain> {
  const runId = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return registerCaptainAccount({
    email: `vitest-${runId}@example.com`,
    password: VITEST_TEST_PASSWORD,
    displayName: `Vitest ${label}`,
    allowEmailLocal: true,
  });
}

export async function createBtcWalletAccount(
  userId: string,
  slug: string,
): Promise<string> {
  return withUserDb(userId, async (db) => {
    const [account] = await db
      .insert(accounts)
      .values({
        userId,
        name: "Vitest BTC Wallet",
        slug,
        accountType: "btc_wallet",
      })
      .returning({ id: accounts.id });
    return account.id;
  });
}

/** Bank cash pot — optional multi-fiat native currency (default EUR). */
export async function createBankCashAccount(
  userId: string,
  slug: string,
  options?: {
    nativeCurrency?: string;
    name?: string;
    isPortemonnaie?: boolean;
  },
): Promise<string> {
  const nativeCurrency = options?.nativeCurrency?.trim().toUpperCase() || "EUR";
  return withUserDb(userId, async (db) => {
    const [account] = await db
      .insert(accounts)
      .values({
        userId,
        name: options?.name ?? `Vitest Cash ${nativeCurrency}`,
        slug,
        accountType: "bank_cash",
        nativeCurrency,
        ...(options?.isPortemonnaie ? { isPortemonnaie: true } : {}),
      })
      .returning({ id: accounts.id });
    return account.id;
  });
}

/** Cascades tenant-owned rows (profiles, accounts, transactions, holdings, …). */
export async function deleteTestUser(userId: string): Promise<void> {
  await withOwnerDb(async (db) => {
    await teardownOwnedHouseholdsForUserDelete(db, userId, { archive: false });
    // audit_log.user_id → profiles.id has no ON DELETE CASCADE (ops events from logbook writes).
    await db.delete(emailConsent).where(eq(emailConsent.userId, userId));
    await db.delete(auditLog).where(eq(auditLog.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  });
}

/**
 * Tracks every ephemeral captain created in a describe and deletes **all** of them.
 * Use this whenever a suite registers more than one captain (or might, across its).
 *
 * @example
 * ```ts
 * const tenants = createEphemeralCaptainTracker();
 * afterAll(() => tenants.cleanup());
 * const captain = await tenants.register("ledger-btc");
 * ```
 */
export function createEphemeralCaptainTracker(): {
  register: (label: string) => Promise<EphemeralCaptain>;
  /** Record an already-created user (e.g. provisionTestCaptain). */
  track: (userId: string) => void;
  cleanup: () => Promise<void>;
  /** Snapshot of tracked ids (for assertions). */
  ids: () => readonly string[];
} {
  const userIds: string[] = [];

  return {
    track(userId: string) {
      if (!userIds.includes(userId)) userIds.push(userId);
    },
    async register(label: string) {
      const captain = await registerEphemeralCaptain(label);
      userIds.push(captain.id);
      return captain;
    },
    async cleanup() {
      const failures: Array<{ userId: string; error: unknown }> = [];
      // Reverse: invitees / dependents first when suites share households.
      for (const userId of [...userIds].reverse()) {
        try {
          await deleteTestUser(userId);
        } catch (error) {
          failures.push({ userId, error });
          console.warn(
            "[vitest] deleteTestUser failed — fixture may remain in DB",
            userId,
            error,
          );
        }
      }
      userIds.length = 0;
      if (failures.length > 0) {
        throw new Error(
          `Failed to delete ${failures.length} ephemeral captain(s): ${failures
            .map((f) => f.userId)
            .join(", ")}. Run: pnpm db:clear-fixture-tenants -- --execute`,
        );
      }
    },
    ids: () => userIds,
  };
}

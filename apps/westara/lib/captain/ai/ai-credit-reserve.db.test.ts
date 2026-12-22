/**
 * Parallel AI reserves at the monthly limit must not all pass.
 * Exercises `pg_advisory_xact_lock` on the real quota scope.
 *
 * Skips when DATABASE_URL is unset. Synthetic captains only.
 */
import { eq } from "drizzle-orm";
import pg from "pg";
import { afterAll, describe, expect, it, vi } from "vitest";

import {
  getAiMonthlyCreditsUsage,
  getAiMonthlyUsageStatus,
  getHouseholdAiMonthlyCreditsUsage,
  reserveAiTaskBudget,
} from "@/lib/captain/ai/ai-assistant";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { EntitlementError } from "@/lib/entitlements/access";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { createEphemeralCaptainTracker } from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
/**
 * Owner pool max is 3. N can be larger: the reserve holds one connection and
 * must not check out a second one while that transaction is open.
 */
const PARALLEL_RESERVES = 4;

function rejectionChain(reason: unknown): string {
  const parts: string[] = [];
  let current: unknown = reason;
  const seen = new Set<unknown>();
  for (
    let depth = 0;
    depth < 8 &&
    current != null &&
    typeof current === "object" &&
    !seen.has(current);
    depth += 1
  ) {
    seen.add(current);
    const code =
      "code" in current
        ? String((current as { code?: unknown }).code ?? "")
        : "";
    const name = current instanceof Error ? current.constructor.name : "object";
    const message =
      current instanceof Error
        ? current.message.split("\n")[0].slice(0, 160)
        : "";
    parts.push(`${name}:${code || "-"}:${message}`);
    current =
      "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return parts.join(" || ") || String(reason);
}

function expectMonthlyLimitRejection(
  reason: unknown,
  scope: "user" | "household",
): void {
  const detail = rejectionChain(reason);
  expect(reason, detail).toBeInstanceOf(EntitlementError);
  expect(detail).not.toMatch(
    /Failed query:|not queryable|timeout exceeded when trying to connect/,
  );
  const error = reason as EntitlementError;
  expect(error.code).toBe("AI_MONTHLY_LIMIT_REACHED");
  expect(error.scope).toBe(scope);
}

async function setCompedPlan(
  householdId: string,
  planId: "saas_pro" | "saas_family",
): Promise<void> {
  await withOwnerDb(async (db) => {
    await db
      .update(householdBilling)
      .set({
        planId,
        billingMode: "comped",
        subscriptionStatus: "comped",
        compedUntil: null,
        compedNote: "vitest ai credit reserve",
        updatedAt: new Date(),
      })
      .where(eq(householdBilling.householdId, householdId));
  });
}

async function seedChatCredits(userId: string, count: number): Promise<void> {
  const metadata = {
    provider: "xai",
    model: "grok-4.3",
    task: "chat",
    billedCredits: 1,
  };
  await withUserDb(userId, async (db) => {
    await db.insert(auditLog).values(
      Array.from({ length: count }, () => ({
        userId,
        action: "ai_chat",
        entityType: "ai_conversations",
        metadata,
      })),
    );
  });
}

describe.skipIf(!hasDb || !isSaaS())(
  "AI credit reserve races on Postgres",
  () => {
    const tenants = createEphemeralCaptainTracker();

    afterAll(() => tenants.cleanup());

    it("Solo: exactly one of N parallel chats passes at 199/200, and release frees the credit", async () => {
      const captain = await tenants.register("ai-reserve-solo");
      const household = await ensurePersonalHousehold(
        captain.id,
        "Vitest AI reserve Solo",
      );
      await setCompedPlan(household.id, "saas_pro");
      await seedChatCredits(captain.id, 199);

      const before = await getAiMonthlyUsageStatus(captain.id);
      expect(before).toMatchObject({ scope: "user", used: 199, limit: 200 });

      const results = await Promise.allSettled(
        Array.from({ length: PARALLEL_RESERVES }, () =>
          reserveAiTaskBudget(captain.id, "chat"),
        ),
      );
      const won = results.flatMap((result) =>
        result.status === "fulfilled" ? [result] : [],
      );
      const lost = results.flatMap((result) =>
        result.status === "rejected" ? [result] : [],
      );
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(PARALLEL_RESERVES - 1);
      for (const result of lost) {
        expectMonthlyLimitRejection(result.reason, "user");
      }
      expect(await getAiMonthlyCreditsUsage(captain.id)).toBe(200);

      const reservation = won[0]?.value;
      expect(reservation).toBeDefined();
      await reservation?.release();
      expect(await getAiMonthlyCreditsUsage(captain.id)).toBe(199);

      const again = await reserveAiTaskBudget(captain.id, "chat");
      expect(await getAiMonthlyCreditsUsage(captain.id)).toBe(200);
      await again.release();
      expect(await getAiMonthlyCreditsUsage(captain.id)).toBe(199);
    }, 60_000);

    it("Family: exactly one of N parallel chats passes at 299/300, and release frees the pool credit", async () => {
      const captain = await tenants.register("ai-reserve-family");
      const household = await ensurePersonalHousehold(
        captain.id,
        "Vitest AI reserve Family",
      );
      await setCompedPlan(household.id, "saas_family");
      await seedChatCredits(captain.id, 299);

      const before = await getAiMonthlyUsageStatus(captain.id);
      expect(before).toMatchObject({
        scope: "household",
        used: 299,
        limit: 300,
      });

      const results = await Promise.allSettled(
        Array.from({ length: PARALLEL_RESERVES }, () =>
          reserveAiTaskBudget(captain.id, "chat"),
        ),
      );
      const won = results.flatMap((result) =>
        result.status === "fulfilled" ? [result] : [],
      );
      const lost = results.flatMap((result) =>
        result.status === "rejected" ? [result] : [],
      );
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(PARALLEL_RESERVES - 1);
      for (const result of lost) {
        expectMonthlyLimitRejection(result.reason, "household");
      }
      expect(await getHouseholdAiMonthlyCreditsUsage(household.id)).toBe(300);

      const reservation = won[0]?.value;
      expect(reservation).toBeDefined();
      await reservation?.release();
      expect(await getHouseholdAiMonthlyCreditsUsage(household.id)).toBe(299);

      const again = await reserveAiTaskBudget(captain.id, "chat");
      expect(await getHouseholdAiMonthlyCreditsUsage(household.id)).toBe(300);
      await again.release();
      expect(await getHouseholdAiMonthlyCreditsUsage(household.id)).toBe(299);
    }, 60_000);

    it("Solo: failing ROLLBACK after the monthly-limit rejection still returns AI_MONTHLY_LIMIT_REACHED (#213)", async () => {
      const captain = await tenants.register("ai-reserve-rollback-fail");
      const household = await ensurePersonalHousehold(
        captain.id,
        "Vitest AI reserve rollback failure",
      );
      await setCompedPlan(household.id, "saas_pro");
      await seedChatCredits(captain.id, 200);

      const before = await getAiMonthlyUsageStatus(captain.id);
      expect(before).toMatchObject({ scope: "user", used: 200, limit: 200 });

      // One-shot: only the first ROLLBACK on a pg client fails. All other
      // statements pass through to the real `query`.
      const originalQuery = pg.Client.prototype.query as unknown as (
        ...args: unknown[]
      ) => unknown;
      let injected = 0;
      const spy = vi
        .spyOn(pg.Client.prototype, "query")
        .mockImplementation(function (this: pg.Client, ...args: unknown[]) {
          const first = args[0];
          const text =
            typeof first === "string"
              ? first
              : (first as { text?: unknown } | null)?.text;
          if (text === "ROLLBACK" && injected === 0) {
            injected += 1;
            return Promise.reject(
              new Error("vitest injected ROLLBACK failure"),
            );
          }
          return originalQuery.apply(this, args);
        } as never);

      let reason: unknown;
      try {
        reason = await reserveAiTaskBudget(captain.id, "chat").then(
          () => undefined,
          (error: unknown) => error,
        );
      } finally {
        spy.mockRestore();
      }

      expect(injected, "ROLLBACK failure was not injected").toBe(1);
      expect(reason, "reserve unexpectedly resolved").toBeDefined();
      expectMonthlyLimitRejection(reason, "user");
      expect((reason as Error).message).not.toMatch(/injected ROLLBACK/);

      // The failed client was released with the error; the pool still works.
      expect(await getAiMonthlyCreditsUsage(captain.id)).toBe(200);
    }, 60_000);
  },
);

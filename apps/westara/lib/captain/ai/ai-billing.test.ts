import { beforeEach, describe, expect, it, vi } from "vitest";

import { EntitlementError } from "@/lib/entitlements/access";
import { canConsumeSnapshotQuota } from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";

/** In-memory `audit_log` (ai_chat rows) shared by the fake DB. */
const auditRows: {
  id: number;
  userId: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}[] = [];
const checkedCosts: number[] = [];
const locks: string[] = [];
let nextAuditId = 1;
/** SaaS monthly pool by default. Sovereign cases flip this before reserve. */
let saasMode = true;
/**
 * In-memory stand-in for `pg_advisory_xact_lock`: held until the service
 * transaction that acquired it finishes. Parallel reserves on one scope queue.
 */
const lockTails = new Map<string, Promise<void>>();

function advisoryLockIdentity(query: unknown): string | null {
  const chunks =
    query && typeof query === "object" && "queryChunks" in query
      ? (query as { queryChunks?: unknown }).queryChunks
      : query;
  const text = JSON.stringify(chunks);
  const match = text.match(/ai-credits:[^"\\]+/);
  if (match) return match[0];
  if (text.includes("pg_advisory_xact_lock")) return "pg_advisory_xact_lock";
  return null;
}

function acquireAdvisoryLock(key: string): Promise<() => void> {
  const prev = lockTails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  lockTails.set(
    key,
    prev.then(() => gate),
  );
  return prev.then(() => release);
}

function fakeDb(holdLock?: (query: unknown) => Promise<void>) {
  const select = () => {
    const chain = {
      from: () => chain,
      innerJoin: () => chain,
      where: () =>
        Promise.resolve(
          auditRows.map((row) => ({
            id: row.id,
            metadata: row.metadata,
            createdAt: row.createdAt,
          })),
        ),
    };
    return chain;
  };
  return {
    select,
    execute: async (query: { queryChunks?: unknown[] }) => {
      locks.push(JSON.stringify(query?.queryChunks ?? query));
      await holdLock?.(query);
      return [];
    },
    insert: () => ({
      values: (row: { userId: string; metadata: Record<string, unknown> }) => {
        const stored = {
          id: nextAuditId++,
          userId: row.userId,
          metadata: row.metadata,
          createdAt: new Date(),
        };
        auditRows.push(stored);
        const inserted = Promise.resolve(undefined);
        return Object.assign(inserted, {
          returning: async () => [{ id: stored.id }],
        });
      },
    }),
    update: () => ({
      set: (patch: { metadata: Record<string, unknown> }) => ({
        where: async (condition: unknown) => {
          // Match production updates that target auditLog.id (+ userId).
          const nums: number[] = [];
          const walk = (value: unknown, depth = 0) => {
            if (value == null || depth > 12) return;
            if (typeof value === "number") {
              nums.push(value);
              return;
            }
            if (typeof value !== "object") return;
            if (Array.isArray(value)) {
              for (const item of value) walk(item, depth + 1);
              return;
            }
            for (const [key, item] of Object.entries(value as object)) {
              if (key === "table" || key === "config" || key === "entityKind") {
                continue;
              }
              walk(item, depth + 1);
            }
          };
          const texts: string[] = [];
          const walkText = (value: unknown, depth = 0) => {
            if (value == null || depth > 8) return;
            if (typeof value === "string") {
              texts.push(value);
              return;
            }
            if (typeof value !== "object") return;
            if (Array.isArray(value)) {
              for (const item of value) walkText(item, depth + 1);
              return;
            }
            for (const [key, item] of Object.entries(value as object)) {
              if (key === "table" || key === "config" || key === "entityKind") {
                continue;
              }
              walkText(item, depth + 1);
            }
          };
          walk(condition);
          walkText(condition);
          const id = nums.find((n) => auditRows.some((row) => row.id === n));
          const row =
            id != null
              ? auditRows.find((r) => r.id === id)
              : auditRows.findLast((r) => r.metadata.reservation);
          const pendingOnly = texts.some((text) => text.includes("pending"));
          if (pendingOnly && row?.metadata.reservation !== "pending") return;
          if (row) row.metadata = patch.metadata;
        },
      }),
    }),
  };
}

vi.mock("@/lib/db", () => ({
  withUserDb: async (_userId: string, fn: (db: unknown) => unknown) =>
    fn(fakeDb()),
  withServiceDb: async (fn: (db: unknown) => unknown) => fn(fakeDb()),
  withServiceDbTransaction: async (fn: (db: unknown) => unknown) => {
    const releases: Array<() => void> = [];
    const db = fakeDb(async (query) => {
      const key = advisoryLockIdentity(query);
      if (!key) return;
      releases.push(await acquireAdvisoryLock(key));
    });
    try {
      return await fn(db);
    } finally {
      for (const release of releases.splice(0).reverse()) release();
    }
  },
}));

vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => saasMode,
  isSovereign: () => !saasMode,
}));

vi.mock("@/lib/entitlements/enforce", async () => {
  const { getPlanDefinition: plan } = await import(
    "@/lib/entitlements/plans-shared"
  );
  const { canConsumeSnapshotQuota: canConsume } = await import(
    "@/lib/entitlements/catalog-shared"
  );
  const family = plan("saas_family");
  const snapshot = {
    planId: "saas_family" as const,
    billingMode: "subscription" as const,
    features: { ...family.features },
    quotas: { ...family.quotas },
    supporterTier: "none" as const,
    source: "plan" as const,
  };
  return {
    assertPrimaryHouseholdFeature: vi.fn(async () => {}),
    resolveDataScopeHouseholdEntitlements: vi.fn(async () => ({
      household: { id: "hh-1" },
      snapshot,
    })),
    // Mirrors the real gate: Family pool, inclusive used + cost <= limit.
    assertPrimaryHouseholdAiMonthlyBudget: vi.fn(
      async (
        _userId: string,
        cost: number,
        loadUsage: (scope: "household", hh: string) => Promise<number>,
      ) => {
        checkedCosts.push(cost);
        const used = await loadUsage("household", "hh-1");
        if (!canConsume(snapshot, "max_ai_messages_month", used, cost)) {
          throw new Error("AI_MONTHLY_LIMIT_REACHED");
        }
      },
    ),
  };
});

import {
  assertAiTaskBudget,
  getHouseholdAiMonthlyCreditsUsage,
  recordAiChatUsage,
  reserveAiTaskBudget,
} from "@/lib/captain/ai/ai-assistant";
import { AI_USAGE_TASKS } from "@/lib/captain/ai/ai-usage-shared";
import { buildAiUsageRecord } from "@/lib/captain/ai/ai-usage-telemetry";
import { XAI_DAILY_MESSAGE_LIMIT } from "@/lib/captain/integrations/xai-integration-shared";

const MODELS = ["grok-4.3", "grok-4-heavy", "grok-4.5", "grok-4.6", "grok-4.7"];

beforeEach(() => {
  auditRows.length = 0;
  checkedCosts.length = 0;
  locks.length = 0;
  lockTails.clear();
  saasMode = true;
  nextAuditId = 1;
});

describe("checked amount === charged amount (ai-assistant)", () => {
  it("for every AI task and model, the recorder bills what the check used", async () => {
    for (const task of AI_USAGE_TASKS) {
      for (const model of MODELS) {
        auditRows.length = 0;
        checkedCosts.length = 0;
        const checked = await assertAiTaskBudget("u1", task);
        await recordAiChatUsage(
          "u1",
          buildAiUsageRecord({ task, model, startedAt: Date.now() }),
        );
        expect(checkedCosts, `${task}/${model}`).toEqual([checked]);
        expect(auditRows).toHaveLength(1);
        expect(auditRows[0]?.metadata.billedCredits, `${task}/${model}`).toBe(
          checked,
        );
        expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(checked);
      }
    }
  });

  it("chat on any model charges exactly 1", async () => {
    for (const model of MODELS) {
      auditRows.length = 0;
      await recordAiChatUsage("u1", { task: "chat", model });
      expect(auditRows[0]?.metadata.householdId, model).toBe("hh-1");
      expect(await getHouseholdAiMonthlyCreditsUsage("hh-1"), model).toBe(1);
    }
  });

  it("at 299/300 a 1-credit chat passes and lands on 300; a 5-credit analysis is refused", async () => {
    for (let i = 0; i < 299; i++) {
      await recordAiChatUsage("u1", { task: "chat", model: "grok-4.3" });
    }
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(299);

    await expect(
      assertAiTaskBudget("u1", "stock_intelligence"),
    ).rejects.toThrow("AI_MONTHLY_LIMIT_REACHED");

    await expect(assertAiTaskBudget("u2", "chat")).resolves.toBe(1);
    // Heavy model: the old estimate would have charged 5 → 304.
    await recordAiChatUsage("u2", { task: "chat", model: "grok-4-heavy" });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(300);

    await expect(assertAiTaskBudget("u1", "chat")).rejects.toThrow(
      "AI_MONTHLY_LIMIT_REACHED",
    );
  });
});

describe("reserveAiTaskBudget (charge up front, under a scope lock)", () => {
  it("locks the Family pool, inserts the billed row before the model call, stamps the household", async () => {
    const reservation = await reserveAiTaskBudget("u1", "insights");
    expect(locks.some((l) => l.includes("ai-credits:household:hh-1"))).toBe(
      true,
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.metadata).toMatchObject({
      billedCredits: reservation.checkedCredits,
      householdId: "hh-1",
      reservation: "pending",
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(
      reservation.checkedCredits,
    );
  });

  it("the reserved credits block a parallel action at the limit", async () => {
    for (let i = 0; i < 299; i++) {
      await recordAiChatUsage("u1", { task: "chat", model: "grok-4.3" });
    }
    await reserveAiTaskBudget("u1", "chat");
    await expect(reserveAiTaskBudget("u2", "chat")).rejects.toMatchObject({
      name: "EntitlementError",
      code: "AI_MONTHLY_LIMIT_REACHED",
    });
  });

  it("exactly one of N overlapping reserves wins at 299/300", async () => {
    for (let i = 0; i < 299; i++) {
      await recordAiChatUsage("u1", { task: "chat", model: "grok-4.3" });
    }
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, (_, index) =>
        reserveAiTaskBudget(`u${index + 1}`, "chat"),
      ),
    );
    const won = results.flatMap((result) =>
      result.status === "fulfilled" ? [result] : [],
    );
    const lost = results.flatMap((result) =>
      result.status === "rejected" ? [result] : [],
    );
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(3);
    for (const result of lost) {
      expect(result.reason).toBeInstanceOf(EntitlementError);
      expect(result.reason).toMatchObject({
        code: "AI_MONTHLY_LIMIT_REACHED",
        scope: "household",
      });
    }
    expect(
      locks.some((lock) => lock.includes("ai-credits:household:hh-1")),
    ).toBe(true);
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(300);
    expect(
      auditRows.filter((row) => row.metadata.reservation === "pending"),
    ).toHaveLength(1);

    const reservation = won[0]?.value;
    expect(reservation).toBeDefined();
    await reservation?.release();
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(299);
    await expect(reserveAiTaskBudget("u1", "chat")).resolves.toMatchObject({
      checkedCredits: 1,
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(300);
  });

  it("settling keeps one billed row; extra calls bill 0", async () => {
    const reservation = await reserveAiTaskBudget("u1", "stock_intelligence");
    await reservation.recordUsage(
      buildAiUsageRecord({
        task: "stock_intelligence",
        model: "grok-4-heavy",
        startedAt: Date.now(),
      }),
    );
    await reservation.recordUsage(
      buildAiUsageRecord({
        task: "stock_intelligence",
        model: "grok-4-heavy",
        startedAt: Date.now(),
      }),
    );
    await reservation.release();
    expect(auditRows.map((r) => r.metadata.billedCredits)).toEqual([
      reservation.checkedCredits,
      0,
    ]);
    expect(auditRows[0]?.metadata).toMatchObject({
      reservation: "settled",
      householdId: "hh-1",
      model: "grok-4-heavy",
    });
  });

  it("release refunds an unsettled reservation to 0 credits", async () => {
    const reservation = await reserveAiTaskBudget("u1", "chat");
    await reservation.release();
    expect(auditRows[0]?.metadata).toMatchObject({
      billedCredits: 0,
      reservation: "released",
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(0);
  });

  it("two same-user actions below quota get distinct pending rows", async () => {
    const first = await reserveAiTaskBudget("u1", "chat");
    const second = await reserveAiTaskBudget("u1", "chat");
    expect(first).not.toBe(second);
    expect(
      auditRows.filter((row) => row.metadata.reservation === "pending"),
    ).toHaveLength(2);
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(2);
    const keys = auditRows.map((row) => row.metadata.idempotencyKey);
    expect(new Set(keys).size).toBe(2);
  });

  it("reuses the pending row when the same operation key is reserved again", async () => {
    const first = await reserveAiTaskBudget("u1", "chat", "op-1");
    const second = await reserveAiTaskBudget("u1", "chat", "op-1");
    expect(
      auditRows.filter((row) => row.metadata.reservation === "pending"),
    ).toHaveLength(1);
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(
      first.checkedCredits,
    );
    await second.release();
    expect(auditRows[0]?.metadata).toMatchObject({
      reservation: "released",
      billedCredits: 0,
      idempotencyKey: "op-1",
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(0);
  });

  it("a second handle cannot release a row the first handle settled", async () => {
    const a = await reserveAiTaskBudget("u1", "chat", "op-1");
    const b = await reserveAiTaskBudget("u1", "chat", "op-1");
    await a.recordUsage(
      buildAiUsageRecord({
        task: "chat",
        model: "grok-4.3",
        startedAt: Date.now(),
      }),
    );
    await b.release();
    expect(auditRows[0]?.metadata).toMatchObject({
      reservation: "settled",
      billedCredits: a.checkedCredits,
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(
      a.checkedCredits,
    );
  });

  it("does not reuse a pending key from before the quota window", async () => {
    auditRows.push({
      id: nextAuditId++,
      userId: "u1",
      createdAt: new Date("2020-01-01T00:00:00.000Z"),
      metadata: {
        idempotencyKey: "op-old",
        reservation: "pending",
        billedCredits: 1,
        task: "chat",
        householdId: "hh-1",
      },
    });
    for (let i = 0; i < 300; i++) {
      await recordAiChatUsage("u1", { task: "chat", model: "grok-4.3" });
    }
    await expect(
      reserveAiTaskBudget("u1", "chat", "op-old"),
    ).rejects.toMatchObject({
      code: "AI_MONTHLY_LIMIT_REACHED",
    });
  });

  it("different operation keys still get two pending rows", async () => {
    const first = await reserveAiTaskBudget("u1", "chat", "op-a");
    const second = await reserveAiTaskBudget("u1", "chat", "op-b");
    expect(first).not.toBe(second);
    expect(auditRows).toHaveLength(2);
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(
      first.checkedCredits + second.checkedCredits,
    );
    await second.release();
    expect(auditRows[0]?.metadata).toMatchObject({
      reservation: "pending",
      idempotencyKey: "op-a",
    });
    expect(auditRows[1]?.metadata).toMatchObject({
      reservation: "released",
      billedCredits: 0,
      idempotencyKey: "op-b",
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(
      first.checkedCredits,
    );
  });

  it("a blank operation key still opens a new pending row", async () => {
    await reserveAiTaskBudget("u1", "chat", "  ");
    await reserveAiTaskBudget("u1", "chat", "  ");
    expect(auditRows).toHaveLength(2);
    const keys = auditRows.map((row) => row.metadata.idempotencyKey);
    expect(new Set(keys).size).toBe(2);
  });

  it("settle A then release B does not refund A's charge", async () => {
    const a = await reserveAiTaskBudget("u1", "chat");
    const b = await reserveAiTaskBudget("u1", "chat");
    await a.recordUsage(
      buildAiUsageRecord({
        task: "chat",
        model: "grok-4.3",
        startedAt: Date.now(),
      }),
    );
    await b.release();
    expect(auditRows).toHaveLength(2);
    expect(auditRows[0]?.metadata).toMatchObject({
      reservation: "settled",
      billedCredits: a.checkedCredits,
    });
    expect(auditRows[1]?.metadata).toMatchObject({
      reservation: "released",
      billedCredits: 0,
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(
      a.checkedCredits,
    );
  });

  it("release A then settle B keeps only B's charge", async () => {
    const a = await reserveAiTaskBudget("u1", "chat");
    const b = await reserveAiTaskBudget("u1", "chat");
    await a.release();
    await b.recordUsage(
      buildAiUsageRecord({
        task: "chat",
        model: "grok-4.3",
        startedAt: Date.now(),
      }),
    );
    expect(auditRows[0]?.metadata).toMatchObject({
      reservation: "released",
      billedCredits: 0,
    });
    expect(auditRows[1]?.metadata).toMatchObject({
      reservation: "settled",
      billedCredits: b.checkedCredits,
    });
    expect(await getHouseholdAiMonthlyCreditsUsage("hh-1")).toBe(
      b.checkedCredits,
    );
  });
});

describe("reserveAiTaskBudget sovereign daily lock", () => {
  it("exactly one of N overlapping reserves wins at the daily limit", async () => {
    saasMode = false;
    const used = XAI_DAILY_MESSAGE_LIMIT - 1;
    for (let i = 0; i < used; i++) {
      await recordAiChatUsage("u1", { task: "chat", model: "grok-4.3" });
    }
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => reserveAiTaskBudget("u1", "chat")),
    );
    const won = results.flatMap((result) =>
      result.status === "fulfilled" ? [result] : [],
    );
    const lost = results.flatMap((result) =>
      result.status === "rejected" ? [result] : [],
    );
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(3);
    for (const result of lost) {
      expect(result.reason).toMatchObject({
        message: expect.stringContaining(
          `Daily AI limit reached (${XAI_DAILY_MESSAGE_LIMIT} credits)`,
        ),
      });
    }
    expect(locks.some((lock) => lock.includes("ai-credits:user:u1"))).toBe(
      true,
    );
    const reservation = won[0]?.value;
    expect(reservation).toBeDefined();
    await reservation?.release();
    await expect(reserveAiTaskBudget("u1", "chat")).resolves.toMatchObject({
      checkedCredits: 1,
    });
  });
});

describe("sanity: family pool is 300", () => {
  it("uses the plan quota", () => {
    const family = getPlanDefinition("saas_family");
    expect(family.quotas.max_ai_messages_month).toBe(300);
    const snap = {
      planId: "saas_family" as const,
      billingMode: "subscription" as const,
      features: { ...family.features },
      quotas: { ...family.quotas },
      supporterTier: "none" as const,
      source: "plan" as const,
    };
    expect(canConsumeSnapshotQuota(snap, "max_ai_messages_month", 299, 1)).toBe(
      true,
    );
    expect(canConsumeSnapshotQuota(snap, "max_ai_messages_month", 299, 5)).toBe(
      false,
    );
  });
});

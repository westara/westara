/**
 * Production SQL for the anonymous MCP discovery limiter purge.
 * Skips when DATABASE_URL is unset.
 */
import { randomBytes } from "node:crypto";

import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { purgeMcpDiscoveryLimiterRows } from "@/lib/captain/mcp/mcp-discovery-limiter-retention";
import {
  MCP_DISCOVERY_LIMITER_ACTION,
  MCP_DISCOVERY_LIMITER_KEY_PREFIX,
  MCP_DISCOVERY_PURGE_BATCH,
  mcpDiscoveryLimiterCutoff,
} from "@/lib/captain/mcp/mcp-discovery-limiter-retention-shared";
import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { createEphemeralCaptainTracker } from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-06-15T12:00:00.000Z");
const BULK_ROWS = MCP_DISCOVERY_PURGE_BATCH * 2 + 300;

const trackedIds: number[] = [];

async function presentIds(ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await withOwnerDb((db) =>
    db
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(inArray(auditLog.id, ids)),
  );
  return rows.map((row) => row.id).sort((a, b) => a - b);
}

async function deleteTracked(): Promise<void> {
  if (trackedIds.length === 0) return;
  const ids = trackedIds.splice(0, trackedIds.length);
  await withOwnerDb((db) =>
    db.delete(auditLog).where(inArray(auditLog.id, ids)),
  );
}

describe.skipIf(!hasDb)("mcp discovery limiter purge SQL", () => {
  const tenants = createEphemeralCaptainTracker();
  const uniq = randomBytes(8).toString("hex");

  afterEach(async () => {
    vi.unstubAllEnvs();
    await deleteTracked();
  });

  afterAll(async () => {
    await deleteTracked();
    await tenants.cleanup();
  });

  it("deletes only anonymous discovery rows strictly older than the cutoff", async () => {
    const cutoff = mcpDiscoveryLimiterCutoff(NOW);
    const captain = await tenants.register("mcp-limiter-purge");
    const old = new Date(NOW.getTime() - 30 * DAY_MS);
    const justOld = new Date(cutoff.getTime() - 1000);
    const rows = [
      {
        key: "old-1s",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `${MCP_DISCOVERY_LIMITER_KEY_PREFIX}${uniq}:old-1s`,
        createdAt: justOld,
        userId: null,
        keep: false,
      },
      {
        key: "old-30d",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `${MCP_DISCOVERY_LIMITER_KEY_PREFIX}${uniq}:old-30d`,
        createdAt: old,
        userId: null,
        keep: false,
      },
      {
        key: "exact",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `${MCP_DISCOVERY_LIMITER_KEY_PREFIX}${uniq}:exact`,
        createdAt: cutoff,
        userId: null,
        keep: true,
      },
      {
        key: "six",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `${MCP_DISCOVERY_LIMITER_KEY_PREFIX}${uniq}:six`,
        createdAt: new Date(NOW.getTime() - 6 * DAY_MS),
        userId: null,
        keep: true,
      },
      {
        key: "lookalike",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `mcpXdiscoveryXip:${uniq}`,
        createdAt: old,
        userId: null,
        keep: true,
      },
      {
        key: "no-colon",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: "mcp_discovery_ip",
        createdAt: old,
        userId: null,
        keep: true,
      },
      {
        key: "login",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `login:${uniq}`,
        createdAt: old,
        userId: null,
        keep: true,
      },
      {
        key: "magic",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `magic_link_ip:${uniq}`,
        createdAt: old,
        userId: null,
        keep: true,
      },
      {
        key: "other-action",
        action: "ops.something_test",
        entityType: `${MCP_DISCOVERY_LIMITER_KEY_PREFIX}${uniq}`,
        createdAt: old,
        userId: null,
        keep: true,
      },
      {
        key: "owned",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: `${MCP_DISCOVERY_LIMITER_KEY_PREFIX}${uniq}:owned`,
        createdAt: old,
        userId: captain.id,
        keep: true,
      },
      {
        key: "null-key",
        action: MCP_DISCOVERY_LIMITER_ACTION,
        entityType: null,
        createdAt: old,
        userId: null,
        keep: true,
      },
    ] as const;

    const inserted = await withOwnerDb((db) =>
      db
        .insert(auditLog)
        .values(
          rows.map((row) => ({
            userId: row.userId,
            action: row.action,
            entityType: row.entityType,
            createdAt: row.createdAt,
          })),
        )
        .returning({ id: auditLog.id }),
    );
    const ids = inserted.map((row) => row.id);
    trackedIds.push(...ids);
    expect(inserted).toHaveLength(rows.length);
    const byKey = new Map(
      rows.map((row, index) => [row.key, inserted[index]?.id]),
    );

    const first = await purgeMcpDiscoveryLimiterRows(NOW);
    const still = new Set(await presentIds(ids));
    for (const row of rows) {
      const id = byKey.get(row.key);
      expect(id).toEqual(expect.any(Number));
      expect(still.has(id as number)).toBe(row.keep);
    }
    expect(first.deleted).toBeGreaterThanOrEqual(
      rows.filter((row) => !row.keep).length,
    );
    expect(first.capped).toBe(false);

    const second = await purgeMcpDiscoveryLimiterRows(NOW);
    expect(second).toEqual({ deleted: 0, capped: false });
    expect(new Set(await presentIds(ids))).toEqual(still);
  });

  it("deletes a full multi-batch set and a second run deletes nothing", async () => {
    const old = new Date(NOW.getTime() - 30 * DAY_MS);
    const bulkPrefix = `${MCP_DISCOVERY_LIMITER_KEY_PREFIX}${uniq}:bulk:`;
    const ids = await withOwnerDb(async (db) => {
      await db.execute(sql`
        INSERT INTO audit_log (action, entity_type, created_at)
        SELECT ${MCP_DISCOVERY_LIMITER_ACTION},
               ${bulkPrefix} || gs.n::text,
               ${old}
        FROM generate_series(1, ${BULK_ROWS}) AS gs(n)
      `);
      const found = await db
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(sql`starts_with(${auditLog.entityType}, ${bulkPrefix})`);
      return found.map((row) => row.id);
    });
    trackedIds.push(...ids);
    expect(ids).toHaveLength(BULK_ROWS);

    const first = await purgeMcpDiscoveryLimiterRows(NOW);
    expect(first.capped).toBe(false);
    expect(first.deleted).toBeGreaterThanOrEqual(BULK_ROWS);
    expect(await presentIds(ids)).toEqual([]);

    const second = await purgeMcpDiscoveryLimiterRows(NOW);
    expect(second).toEqual({ deleted: 0, capped: false });
  }, 60_000);

  it("purges a row written by consumeAuthRateLimit once it is eight days old", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "");
    const ip = `203.0.113.${(randomBytes(1)[0] % 250) + 1}`;
    const { consumeAuthRateLimit, entityKey } = await import(
      "@/lib/auth/throttle"
    );
    // The stored key is the throttle's own keyed hash, under the purge prefix.
    const key = entityKey("mcp_discovery_ip", ip);
    expect(key.startsWith(MCP_DISCOVERY_LIMITER_KEY_PREFIX)).toBe(true);
    await consumeAuthRateLimit("mcp_discovery_ip", ip);

    const seeded = await withOwnerDb((db) =>
      db
        .select({
          id: auditLog.id,
          action: auditLog.action,
          entityType: auditLog.entityType,
        })
        .from(auditLog)
        .where(eq(auditLog.entityType, key)),
    );
    trackedIds.push(...seeded.map((row) => row.id));
    expect(seeded).toHaveLength(1);
    expect(seeded[0]?.action).toBe(MCP_DISCOVERY_LIMITER_ACTION);
    expect(
      seeded[0]?.entityType?.startsWith(MCP_DISCOVERY_LIMITER_KEY_PREFIX),
    ).toBe(true);
    const id = seeded[0]?.id;
    expect(id).toEqual(expect.any(Number));

    await withOwnerDb((db) =>
      db
        .update(auditLog)
        .set({ createdAt: new Date(NOW.getTime() - 8 * DAY_MS) })
        .where(eq(auditLog.id, id as number)),
    );

    const result = await purgeMcpDiscoveryLimiterRows(NOW);
    expect(result.capped).toBe(false);
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(await presentIds([id as number])).toEqual([]);
  });
});

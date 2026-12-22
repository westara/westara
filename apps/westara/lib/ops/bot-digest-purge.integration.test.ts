/**
 * Integration: the 24 h bot-digest purge deletes only old ops.bot_digest_read
 * rows; an old non-digest null-user audit row survives.
 * Skips when DATABASE_URL is unset (CI Postgres only, never prod).
 */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const runId = `bdp-${Date.now()}`;

describe.skipIf(!hasDb)("purgeBotDigestAudit (DB)", () => {
  afterAll(async () => {
    if (!hasDb) return;
    const { like } = await import("drizzle-orm");
    const { withOwnerDb } = await import("@/lib/db");
    const { auditLog } = await import("@/lib/db/domain-schema");
    await withOwnerDb((db) =>
      db.delete(auditLog).where(like(auditLog.entityType, `%${runId}%`)),
    );
  });

  it("keeps other actions and fresh digest rows", async () => {
    const { like } = await import("drizzle-orm");
    const { withOwnerDb } = await import("@/lib/db");
    const { auditLog } = await import("@/lib/db/domain-schema");
    const { purgeBotDigestAudit } = await import("@/lib/ops/bot-digest");
    const now = new Date();
    const old = new Date(now.getTime() - 48 * 3_600_000);
    await withOwnerDb((db) =>
      db.insert(auditLog).values([
        {
          userId: null,
          action: "cron.test_other",
          entityType: `other:${runId}`,
          createdAt: old,
        },
        {
          userId: null,
          action: "ops.bot_digest_read",
          entityType: `bot_digest:${runId}-old`,
          metadata: { outcome: "ok" },
          createdAt: old,
        },
        {
          userId: null,
          action: "ops.bot_digest_read",
          entityType: `bot_digest:${runId}-fresh`,
          metadata: { outcome: "ok" },
          createdAt: now,
        },
      ]),
    );
    await purgeBotDigestAudit(now);
    const rows = await withOwnerDb((db) =>
      db
        .select({ entityType: auditLog.entityType })
        .from(auditLog)
        .where(like(auditLog.entityType, `%${runId}%`)),
    );
    expect(rows.map((r) => r.entityType).sort()).toEqual([
      `bot_digest:${runId}-fresh`,
      `other:${runId}`,
    ]);
  });
});

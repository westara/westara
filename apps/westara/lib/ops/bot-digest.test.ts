import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

const captured: { where?: unknown } = {};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withServiceDb: vi.fn(),
  withOwnerDb: (fn: (db: unknown) => unknown) =>
    fn({
      delete: () => ({
        where: (cond: unknown) => {
          captured.where = cond;
          return Promise.resolve();
        },
      }),
    }),
}));
vi.mock("@/lib/ops/activation-stats", () => ({}));
vi.mock("@/lib/ops/ops-cockpit", () => ({}));
vi.mock("@/lib/ops/platform-health", () => ({}));

import { purgeBotDigestAudit } from "@/lib/ops/bot-digest";

describe("purgeBotDigestAudit (L-61 M5)", () => {
  it("deletes only digest rows older than 24 h (3 WHERE conditions)", async () => {
    const now = new Date("2026-10-15T18:00:00.000Z");
    await purgeBotDigestAudit(now);
    const q = new PgDialect().sqlToQuery(captured.where as never);
    expect(q.sql).toContain('"audit_log"."action" = $1');
    expect(q.sql).toContain('"audit_log"."entity_type" like $2');
    expect(q.sql).toContain('"audit_log"."created_at" < $3');
    expect(q.sql).not.toContain("user_id");
    expect(q.params[0]).toBe("ops.bot_digest_read");
    expect(q.params[1]).toBe("bot_digest:%");
    expect(String(q.params[2])).toContain("2026-10-14T18:00:00");
  });
});

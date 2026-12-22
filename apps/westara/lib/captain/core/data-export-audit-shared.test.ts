import { describe, expect, it } from "vitest";

import {
  type ExportedAuditRow,
  isAuditRowExcludedFromExport,
  toExportedAuditRows,
} from "@/lib/captain/core/data-export-audit-shared";

const ACTOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function row(overrides: Partial<ExportedAuditRow>): ExportedAuditRow {
  return {
    id: 1,
    userId: ACTOR,
    action: "data.account_updated",
    entityType: "account",
    entityId: OTHER,
    metadata: {},
    createdAt: new Date("2026-04-01T00:00:00.000Z"),
    ...overrides,
  };
}

describe("toExportedAuditRows", () => {
  it("drops rate-limit rows and cron runs", () => {
    expect(
      isAuditRowExcludedFromExport({
        action: "data_export",
        entityType: "rate_limit",
      }),
    ).toBe(true);
    expect(
      isAuditRowExcludedFromExport({
        action: "cron.price_refresh",
        entityType: null,
      }),
    ).toBe(true);

    const kept = toExportedAuditRows(
      [
        row({ id: 1, action: "data_export", entityType: "rate_limit" }),
        row({ id: 2, action: "cron.bank_ais_sync", entityType: "platform" }),
        row({ id: 3, action: "data.holding_created", entityId: OTHER }),
      ],
      ACTOR,
    );
    expect(kept.map((entry) => entry.id)).toEqual([3]);
    expect(kept[0]?.entityId).toBe(OTHER);
  });

  it("keeps the actor's own operator action and pseudonymises the target", () => {
    const [exported] = toExportedAuditRows(
      [
        row({
          id: 9,
          action: "ops.tenant_view",
          entityType: "household",
          entityId: OTHER,
          metadata: {
            entitySlug: "other-household",
            slug: "spring-offer",
            feedbackId: OTHER_2,
            actorUserId: ACTOR,
            email: "other@example.com",
            note: `wrote ${OTHER} at other@example.com from 203.0.113.8`,
            ip: "203.0.113.9",
            clientIp: "2001:db8::1",
            surfaces: ["pricing"],
          },
        }),
      ],
      ACTOR,
    );

    expect(exported?.userId).toBe(ACTOR);
    expect(exported?.action).toBe("ops.tenant_view");
    expect(exported?.entityId).toBe("other-1");
    const metadata = exported?.metadata as Record<string, unknown>;
    expect(metadata).not.toHaveProperty("entitySlug");
    expect(metadata).not.toHaveProperty("slug");
    expect(metadata).not.toHaveProperty("email");
    expect(metadata).not.toHaveProperty("ip");
    expect(metadata).not.toHaveProperty("clientIp");
    expect(metadata.feedbackId).toBe("other-2");
    expect(metadata.actorUserId).toBe(ACTOR);
    expect(metadata.surfaces).toEqual(["pricing"]);
    expect(metadata.note).toBe("wrote other-1 at [redacted] from ");

    const packed = JSON.stringify(exported);
    expect(packed).not.toContain(OTHER);
    expect(packed).not.toContain(OTHER_2);
    expect(packed).not.toContain("other-household");
    expect(packed).not.toContain("spring-offer");
    expect(packed).not.toContain("other@example.com");
    expect(packed).not.toContain("203.0.113");
    expect(packed).not.toContain("2001:db8");
  });

  it("reuses one alias for the same target across operator rows", () => {
    const exported = toExportedAuditRows(
      [
        row({
          id: 1,
          action: "ops.tenant_view",
          entityId: OTHER,
          metadata: { householdId: OTHER },
        }),
        row({
          id: 2,
          action: "ops.tenant_delete",
          entityId: OTHER,
          metadata: {},
        }),
      ],
      ACTOR,
    );
    expect(exported[0]?.entityId).toBe("other-1");
    expect(exported[1]?.entityId).toBe("other-1");
    expect(
      (exported[0]?.metadata as { householdId: string } | undefined)
        ?.householdId,
    ).toBe("other-1");
  });
});

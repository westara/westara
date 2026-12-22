import { describe, expect, it } from "vitest";

import {
  buildOpsAuditApiQuery,
  buildOpsAuditListPath,
  OPS_AUDIT_DEFAULT_FILTERS,
  parseOpsAuditDetailId,
  parseOpsAuditFiltersFromSearchParams,
  serializeOpsAuditFiltersToSearchParams,
} from "@/lib/ops/ops-audit-filters-shared";

describe("ops audit filter URL sync", () => {
  it("defaults empty params to blank filters", () => {
    expect(parseOpsAuditFiltersFromSearchParams(new URLSearchParams())).toEqual(
      OPS_AUDIT_DEFAULT_FILTERS,
    );
  });

  it("parses and serializes filters", () => {
    const original = {
      ...OPS_AUDIT_DEFAULT_FILTERS,
      actionCategory: "staff",
      actorEmail: "ops@westara.io",
      from: "2026-07-01",
    };
    const params = serializeOpsAuditFiltersToSearchParams(original);
    expect(parseOpsAuditFiltersFromSearchParams(params)).toEqual(original);
  });

  it("omits empty defaults from path", () => {
    expect(buildOpsAuditListPath(OPS_AUDIT_DEFAULT_FILTERS)).toBe("/ops/audit");
  });

  it("includes detail id and category", () => {
    const path = buildOpsAuditListPath(
      { ...OPS_AUDIT_DEFAULT_FILTERS, actionCategory: "mfa" },
      { id: 42 },
    );
    expect(path).toContain("actionCategory=mfa");
    expect(path).toContain("id=42");
  });

  it("parses detail id", () => {
    expect(parseOpsAuditDetailId(new URLSearchParams("id=12"))).toBe(12);
    expect(parseOpsAuditDetailId(new URLSearchParams("id=nope"))).toBe(null);
    expect(parseOpsAuditDetailId(new URLSearchParams())).toBe(null);
  });

  it("buildOpsAuditApiQuery always includes limit", () => {
    expect(buildOpsAuditApiQuery(OPS_AUDIT_DEFAULT_FILTERS, "100")).toBe(
      "?limit=100",
    );
    expect(
      buildOpsAuditApiQuery(
        { ...OPS_AUDIT_DEFAULT_FILTERS, action: "ops.audit_view" },
        "50",
      ),
    ).toContain("action=ops.audit_view");
  });

  it("strips invalid category, entityId, and dates", () => {
    const filters = parseOpsAuditFiltersFromSearchParams(
      new URLSearchParams(
        "actionCategory=nope&entityId=not-a-uuid&from=13-01-2026&to=2026-07-01",
      ),
    );
    expect(filters.actionCategory).toBe("");
    expect(filters.entityId).toBe("");
    expect(filters.from).toBe("");
    expect(filters.to).toBe("2026-07-01");
  });

  it("keeps valid uuid entityId", () => {
    const id = "550e8400-e29b-41d4-a716-446655440000";
    const filters = parseOpsAuditFiltersFromSearchParams(
      new URLSearchParams(`entityId=${id}&actionCategory=staff`),
    );
    expect(filters.entityId).toBe(id);
    expect(filters.actionCategory).toBe("staff");
  });
});

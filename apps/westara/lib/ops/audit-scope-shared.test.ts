import { describe, expect, it } from "vitest";

import {
  allowedAuditActionsForRoles,
  auditLogScopeSqlForRoles,
  roleMayViewAuditAction,
} from "@/lib/ops/audit-scope-shared";

describe("audit scope", () => {
  it("platform role sees all ops actions", () => {
    expect(allowedAuditActionsForRoles(["platform"])).toBe("all");
    expect(roleMayViewAuditAction(["platform"], "ops.comped_grant")).toBe(true);
    expect(roleMayViewAuditAction(["platform"], "cron.price_refresh")).toBe(
      true,
    );
    expect(roleMayViewAuditAction(["platform"], "data.budget_tx.create")).toBe(
      true,
    );
    expect(roleMayViewAuditAction(["platform"], "logbook.create")).toBe(false);
  });

  it("support role sees tenant actions only", () => {
    expect(roleMayViewAuditAction(["support"], "ops.tenant_view")).toBe(true);
    expect(roleMayViewAuditAction(["support"], "ops.feedback_deleted")).toBe(
      true,
    );
    expect(roleMayViewAuditAction(["support"], "ops.contact_deleted")).toBe(
      true,
    );
    expect(
      roleMayViewAuditAction(["support"], "ops.tenant_payments_view"),
    ).toBe(true);
    expect(roleMayViewAuditAction(["support"], "ops.comped_grant")).toBe(false);
    expect(roleMayViewAuditAction(["support"], "data.budget_tx.create")).toBe(
      false,
    );
  });

  it("billing role sees comped actions", () => {
    expect(roleMayViewAuditAction(["billing"], "ops.comped_grant")).toBe(true);
    expect(roleMayViewAuditAction(["billing"], "ops.ai_usage_view")).toBe(
      false,
    );
    expect(roleMayViewAuditAction(["billing"], "ops.feedback_deleted")).toBe(
      true,
    );
    expect(roleMayViewAuditAction(["billing"], "cron.price_refresh")).toBe(
      false,
    );
  });

  it("scopes audit log SQL by role", () => {
    expect(auditLogScopeSqlForRoles(["platform"])).toBe(
      "ops_and_cron_and_data",
    );
    expect(auditLogScopeSqlForRoles(["support"])).toBe("ops_only");
  });
});

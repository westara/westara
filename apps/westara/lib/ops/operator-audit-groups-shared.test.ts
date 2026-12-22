import { describe, expect, it } from "vitest";

import {
  auditActionPrefixForCategory,
  countAuditEntriesByCategory,
  groupedOperatorAuditActions,
  isMfaAuditAction,
  isStaffAuditAction,
  PLATFORM_AUDIT_ACTIONS,
} from "@/lib/ops/operator-audit-groups-shared";

describe("operator audit groups", () => {
  it("maps categories to action prefixes", () => {
    expect(auditActionPrefixForCategory("staff")).toBe("ops.staff_");
    expect(auditActionPrefixForCategory("mfa")).toBe("ops.mfa_");
    expect(auditActionPrefixForCategory("cron")).toBe("cron.");
  });

  it("detects staff and mfa actions", () => {
    expect(isStaffAuditAction("ops.staff_role_granted")).toBe(true);
    expect(isMfaAuditAction("ops.mfa_recovery_code_used")).toBe(true);
    expect(isStaffAuditAction("ops.tenant_search")).toBe(false);
  });

  it("counts categories in entries", () => {
    const counts = countAuditEntriesByCategory([
      { action: "ops.staff_role_granted" },
      { action: "ops.mfa_enabled" },
      { action: "ops.mfa_recovery_codes_generated" },
      { action: "ops.tenant_search" },
      { action: "ops.audit_export" },
      { action: "data.budget_tx.create" },
      { action: "logbook.create" },
    ]);
    expect(counts.staff).toBe(1);
    expect(counts.mfa).toBe(2);
    expect(counts.tenant).toBe(1);
    expect(counts.platform).toBe(1);
    expect(counts.data).toBe(1);
  });

  it("keeps payment views under Tenant, not Billing admin", () => {
    const groups = groupedOperatorAuditActions();
    const tenant = groups.find((group) => group.label === "Tenant");
    const billing = groups.find((group) => group.label === "Billing admin");
    expect(tenant?.actions).toContain("ops.tenant_payments_view");
    expect(billing?.actions).not.toContain("ops.tenant_payments_view");
    expect(billing?.actions).toContain("ops.notes_draft_sent");
    expect(billing?.actions).toContain("ops.notes_opt_in_view");
    expect(tenant?.actions).toContain("ops.tenant_sessions_revealed");
    expect(tenant?.actions).toContain("ops.tenant_sessions_revoked");
    expect(billing?.label).toBe("Billing admin");
  });

  it("includes audit view/export in platform actions", () => {
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.audit_view");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.audit_export");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.banking_view");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.etoro_connect_view");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.connect_view");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.mail_view");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.feedback_reply_sent");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.feedback_marked_answered");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.feedback_deleted");
    expect(PLATFORM_AUDIT_ACTIONS).toContain("ops.contact_deleted");
  });
});

import { isDataAuditAction } from "@/lib/captain/audit/domain-mutation-audit-shared";
import {
  BILLING_VISIBLE_AUDIT_ACTIONS,
  type OperatorAuditActionName,
  SUPPORT_VISIBLE_AUDIT_ACTIONS,
} from "@/lib/ops/operator-audit-shared";
import type { StaffRole } from "@/lib/ops/staff-roles-shared";

/** Which ops.* audit actions a staff role may view. */
export function allowedAuditActionsForRoles(
  roles: Iterable<StaffRole>,
): readonly string[] | "all" {
  const set = new Set(roles);
  if (set.has("super_admin") || set.has("platform")) {
    return "all";
  }
  if (set.has("billing")) {
    return BILLING_VISIBLE_AUDIT_ACTIONS;
  }
  if (set.has("support")) {
    return SUPPORT_VISIBLE_AUDIT_ACTIONS;
  }
  return [];
}

export function roleMayViewAuditAction(
  roles: Iterable<StaffRole>,
  action: string,
): boolean {
  const allowed = allowedAuditActionsForRoles(roles);
  if (allowed === "all") {
    return (
      action.startsWith("ops.") ||
      action.startsWith("cron.") ||
      isDataAuditAction(action)
    );
  }
  return (allowed as readonly string[]).includes(
    action as OperatorAuditActionName,
  );
}

/**
 * SQL scope for the operator audit list.
 * - ops_and_cron_and_data: platform / super_admin (includes staff dogfood data.*)
 * - ops_only: support / billing role-scoped lists
 */
export function auditLogScopeSqlForRoles(
  roles: Iterable<StaffRole>,
): "ops_only" | "ops_and_cron_and_data" | "none" {
  const allowed = allowedAuditActionsForRoles(roles);
  if (allowed === "all") return "ops_and_cron_and_data";
  if ((allowed as readonly string[]).length === 0) return "none";
  return "ops_only";
}

import {
  DOMAIN_MUTATION_ACTIONS,
  isDataAuditAction,
} from "@/lib/captain/audit/domain-mutation-audit-shared";
import {
  OPERATOR_AUDIT_ACTIONS,
  type OperatorAuditActionName,
} from "@/lib/ops/operator-audit-shared";

export const STAFF_AUDIT_ACTIONS = [
  "ops.staff_role_granted",
  "ops.staff_role_revoked",
  "ops.staff_role_updated",
] as const satisfies readonly OperatorAuditActionName[];

export const PLATFORM_AUDIT_ACTIONS = [
  "ops.platform_view",
  "ops.cockpit_view",
  "ops.bot_digest_read",
  "ops.onboarding_settings_update",
  "ops.platform_runtime_settings_update",
  "ops.stripe_mode_switch",
  "ops.budget_taxonomy_view",
  "ops.budget_taxonomy_update",
  "ops.import_brands_view",
  "ops.ai_usage_view",
  "ops.ai_integration_view",
  "ops.ai_integration_update",
  "ops.ai_billing_view",
  "ops.ai_feedback_view",
  "ops.market_data_integration_view",
  "ops.market_data_provider_probe",
  "ops.xbt_reference_probe",
  "ops.xbt_indexer_probe",
  "ops.market_data_purge_e2e_stubs",
  "ops.btc_watch_view",
  "ops.etoro_connect_view",
  "ops.banking_view",
  "ops.connect_view",
  "ops.mcp_integration_view",
  "ops.mcp_revoke",
  "ops.mcp_redirect_uris",
  "ops.sentry_view",
  "ops.merchant_logos_view",
  "ops.merchant_logos_update",
  "ops.neon_view",
  "ops.neon_compute_update",
  "ops.legal_view",
  "ops.legal_operator_update",
  "ops.mail_view",
  "ops.auth_view",
  "ops.infra_health_view",
  "ops.infra_health_probe",
  "ops.xai_zdr_probe",
  "ops.feedback_list",
  "ops.support_list",
  "ops.support_view",
  "ops.support_triage",
  "ops.support_reply_sent",
  "ops.support_note",
  "ops.feedback_view",
  "ops.feedback_status_updated",
  "ops.feedback_reply_sent",
  "ops.feedback_marked_answered",
  "ops.feedback_alert_pref_updated",
  "ops.feedback_deleted",
  "ops.contract_requests_list",
  "ops.contract_request_updated",
  "ops.contract_request_executed",
  "ops.contact_list",
  "ops.contact_view",
  "ops.contact_status_updated",
  "ops.contact_reply_sent",
  "ops.contact_deleted",
  "ops.audit_view",
  "ops.audit_export",
] as const satisfies readonly OperatorAuditActionName[];

export const MFA_AUDIT_ACTIONS = [
  "ops.mfa_enabled",
  "ops.mfa_disabled",
  "ops.mfa_setup_completed",
  "ops.mfa_recovery_codes_generated",
  "ops.mfa_recovery_code_used",
] as const satisfies readonly OperatorAuditActionName[];

/** Staff-gated product mutation trails (ops audit → Data). */
export const DATA_AUDIT_DROPDOWN_ACTIONS = [
  ...DOMAIN_MUTATION_ACTIONS,
] as const;

export type OpsAuditActionCategory =
  | "all"
  | "staff"
  | "mfa"
  | "tenant"
  | "billing"
  | "platform"
  | "data"
  | "cron";

export const OPS_AUDIT_CATEGORY_LABELS: Record<
  Exclude<OpsAuditActionCategory, "all">,
  string
> = {
  staff: "Staff",
  mfa: "MFA",
  tenant: "Tenant",
  billing: "Billing admin",
  platform: "Platform",
  data: "Data",
  cron: "Cron",
};

/** SQL-like prefix used server-side for category filters. */
export function auditActionPrefixForCategory(
  category: Exclude<OpsAuditActionCategory, "all">,
): string {
  switch (category) {
    case "staff":
      return "ops.staff_";
    case "mfa":
      return "ops.mfa_";
    case "tenant":
      return "ops.tenant_";
    case "billing":
      // Special-cased in the viewer (ops.comped_* + ops.gtm_*).
      return "ops.comped_";
    case "platform":
      return "ops.platform_";
    case "data":
      return "data.";
    case "cron":
      return "cron.";
  }
}

export function isStaffAuditAction(action: string): boolean {
  return (STAFF_AUDIT_ACTIONS as readonly string[]).includes(action);
}

export function isMfaAuditAction(action: string): boolean {
  return (MFA_AUDIT_ACTIONS as readonly string[]).includes(action);
}

export function countAuditEntriesByCategory(
  entries: readonly { action: string }[],
): Record<Exclude<OpsAuditActionCategory, "all">, number> {
  const counts = {
    staff: 0,
    mfa: 0,
    tenant: 0,
    billing: 0,
    platform: 0,
    data: 0,
    cron: 0,
  };

  for (const entry of entries) {
    if (isStaffAuditAction(entry.action)) counts.staff += 1;
    else if (isMfaAuditAction(entry.action)) counts.mfa += 1;
    else if (entry.action.startsWith("ops.tenant_")) counts.tenant += 1;
    else if (
      entry.action.startsWith("ops.comped_") ||
      entry.action.startsWith("ops.gtm_") ||
      entry.action.startsWith("ops.notes_")
    ) {
      counts.billing += 1;
    } else if (isDataAuditAction(entry.action)) {
      counts.data += 1;
    } else if (
      (PLATFORM_AUDIT_ACTIONS as readonly string[]).includes(entry.action)
    ) {
      counts.platform += 1;
    } else if (entry.action.startsWith("cron.")) counts.cron += 1;
  }

  return counts;
}

/** Grouped options for the audit action dropdown. */
export function groupedOperatorAuditActions(): {
  label: string;
  actions: readonly string[];
}[] {
  const used = new Set<string>([...STAFF_AUDIT_ACTIONS, ...MFA_AUDIT_ACTIONS]);

  const tenant = OPERATOR_AUDIT_ACTIONS.filter(
    (a) => a.startsWith("ops.tenant_") && !used.has(a),
  );
  for (const a of tenant) used.add(a);

  const billing = OPERATOR_AUDIT_ACTIONS.filter(
    (a) =>
      (a.startsWith("ops.comped_") ||
        a.startsWith("ops.gtm_") ||
        a.startsWith("ops.notes_")) &&
      !used.has(a),
  );
  for (const a of billing) used.add(a);

  const platform = OPERATOR_AUDIT_ACTIONS.filter(
    (a) =>
      (PLATFORM_AUDIT_ACTIONS as readonly string[]).includes(a) && !used.has(a),
  );
  for (const a of platform) used.add(a);

  const other = OPERATOR_AUDIT_ACTIONS.filter((a) => !used.has(a));

  return [
    { label: "Staff", actions: STAFF_AUDIT_ACTIONS },
    { label: "MFA", actions: MFA_AUDIT_ACTIONS },
    { label: "Tenant", actions: tenant },
    { label: "Billing admin", actions: billing },
    { label: "Platform & audit", actions: platform },
    { label: "Data (staff dogfood)", actions: DATA_AUDIT_DROPDOWN_ACTIONS },
    { label: "Other", actions: other },
  ].filter((group) => group.actions.length > 0);
}

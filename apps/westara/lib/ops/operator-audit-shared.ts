/** Client-safe operator audit types and helpers. */

export const OPERATOR_AUDIT_ACTIONS = [
  "ops.tenant_search",
  "ops.tenant_view",
  "ops.tenant_sessions_revealed",
  "ops.tenant_sessions_revoked",
  "ops.tenant_payments_view",
  "ops.tenant_timeline_view",
  "ops.tenant_archive_view",
  "ops.tenant_delete",
  "ops.tenant_onboarding_reopen",
  "ops.tenant_onboarding_preference_reset",
  "ops.tenant_ai_auto_updated",
  "ops.tenant_demo_created",
  "ops.tenant_demo_reset",
  "ops.tenant_demo_password_set",
  "ops.portemonnaie_qa_seeded",
  "ops.portemonnaie_qa_seed_undone",
  "ops.marketplace_qa_seeded",
  "ops.marketplace_qa_seed_undone",
  "ops.comped_search",
  "ops.comped_grant",
  "ops.comped_revoke",
  "ops.comped_test_captain_provisioned",
  "ops.gtm_view",
  "ops.gtm_offer_created",
  "ops.gtm_offer_updated",
  "ops.gtm_offer_status",
  "ops.gtm_campaign_created",
  "ops.gtm_campaign_updated",
  "ops.gtm_campaign_status",
  "ops.notes_draft_sent",
  "ops.notes_opt_in_view",
  "ops.ai_usage_view",
  "ops.ai_integration_view",
  "ops.mcp_integration_view",
  "ops.mcp_revoke",
  "ops.mcp_redirect_uris",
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
  "ops.sentry_view",
  "ops.merchant_logos_view",
  "ops.merchant_logos_update",
  "ops.neon_view",
  "ops.neon_compute_update",
  "ops.platform_view",
  "ops.legal_view",
  "ops.legal_operator_update",
  "ops.mail_view",
  "ops.auth_view",
  "ops.infra_health_view",
  "ops.infra_health_probe",
  "ops.xai_zdr_probe",
  "ops.cockpit_view",
  "ops.bot_digest_read",
  "ops.onboarding_settings_update",
  "ops.platform_runtime_settings_update",
  "ops.stripe_mode_switch",
  "ops.budget_taxonomy_view",
  "ops.budget_taxonomy_update",
  "ops.import_brands_view",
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
  "ops.staff_role_granted",
  "ops.staff_role_revoked",
  "ops.staff_role_updated",
  "ops.mfa_enabled",
  "ops.mfa_disabled",
  "ops.mfa_setup_completed",
  "ops.mfa_recovery_codes_generated",
  "ops.mfa_recovery_code_used",
] as const;

export const CRON_AUDIT_ACTIONS = [
  "cron.price_refresh",
  "cron.alerts_check",
  "cron.momentum_compute",
  "cron.momentum_backfill",
  "cron.fleet_reconcile",
  "cron.bank_ais_sync",
  "cron.watchlist_pulse",
  "cron.btc_watch_sync",
  "cron.etoro_connect_sync",
  "cron.alert_sent",
] as const;

export type OperatorAuditActionName = (typeof OPERATOR_AUDIT_ACTIONS)[number];

/** Support staff — tenant lookup only. */
export const SUPPORT_VISIBLE_AUDIT_ACTIONS: readonly OperatorAuditActionName[] =
  [
    "ops.tenant_search",
    "ops.tenant_view",
    "ops.tenant_sessions_revealed",
    "ops.tenant_sessions_revoked",
    "ops.tenant_payments_view",
    "ops.tenant_timeline_view",
    "ops.tenant_archive_view",
    "ops.tenant_delete",
    "ops.tenant_onboarding_reopen",
    "ops.tenant_onboarding_preference_reset",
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
    "ops.ai_feedback_view",
    "ops.contract_requests_list",
    "ops.contract_request_updated",
    "ops.contract_request_executed",
    "ops.contact_list",
    "ops.contact_view",
    "ops.contact_status_updated",
    "ops.contact_reply_sent",
    "ops.contact_deleted",
    "ops.audit_view",
  ];

/** Billing staff — tenant + comped + GTM operations. */
export const BILLING_VISIBLE_AUDIT_ACTIONS: readonly OperatorAuditActionName[] =
  [
    ...SUPPORT_VISIBLE_AUDIT_ACTIONS,
    "ops.comped_search",
    "ops.comped_grant",
    "ops.comped_revoke",
    "ops.comped_test_captain_provisioned",
    "ops.gtm_view",
    "ops.gtm_offer_created",
    "ops.gtm_offer_updated",
    "ops.gtm_offer_status",
    "ops.gtm_campaign_created",
    "ops.gtm_campaign_updated",
    "ops.gtm_campaign_status",
    "ops.notes_draft_sent",
    "ops.notes_opt_in_view",
  ];

export type OpsAuditLogRow = {
  id: number;
  createdAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadataSummary: string;
  metadata: Record<string, unknown>;
};

export function isOperatorAuditAction(
  action: string,
): action is OperatorAuditActionName {
  return (OPERATOR_AUDIT_ACTIONS as readonly string[]).includes(action);
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * `audit_log.entity_id` is uuid. Platform slugs like `legal_operator`
 * must not be written there — keep them in metadata instead.
 */
export function resolveOperatorAuditEntityId(
  entityId: string | null | undefined,
): string | null {
  const trimmed = entityId?.trim();
  if (!trimmed) return null;
  return UUID_RE.test(trimmed) ? trimmed : null;
}

export function summarizeAuditMetadata(metadata: unknown): {
  summary: string;
  record: Record<string, unknown>;
} {
  if (!metadata || typeof metadata !== "object") {
    return { summary: "—", record: {} };
  }

  const record = metadata as Record<string, unknown>;
  const parts: string[] = [];

  if (typeof record.queryLength === "number") {
    parts.push(`query len ${record.queryLength}`);
  }
  if (typeof record.resultCount === "number") {
    parts.push(`${record.resultCount} results`);
  }
  if (typeof record.overrideCount === "number") {
    parts.push(`${record.overrideCount} overrides`);
  }
  if (typeof record.archivedResultCount === "number") {
    parts.push(`${record.archivedResultCount} archived`);
  }
  if (typeof record.archiveReason === "string") {
    parts.push(record.archiveReason.replaceAll("_", " "));
  }
  if (typeof record.plan === "string") {
    parts.push(`plan ${record.plan}`);
  }
  if (record.created === true) {
    parts.push("new account");
  } else if (record.created === false) {
    parts.push("existing account");
  }
  if (typeof record.windowDays === "number") {
    parts.push(`${record.windowDays}d window`);
  }
  if (typeof record.hasQuery === "boolean") {
    parts.push(record.hasQuery ? "with query" : "list all");
  }
  if (typeof record.note === "string" && record.note.trim()) {
    parts.push(`note: ${record.note.trim().slice(0, 80)}`);
  }
  if (record.ok === false) {
    parts.push("failed");
  }
  if (typeof record.durationMs === "number") {
    parts.push(`${record.durationMs}ms`);
  }
  if (typeof record.error === "string" && record.error.trim()) {
    parts.push(record.error.trim().slice(0, 80));
  }
  if (typeof record.role === "string") {
    parts.push(`role ${record.role}`);
  }
  if (typeof record.revokedAt === "string") {
    parts.push(`revoked ${record.revokedAt.slice(0, 10)}`);
  }
  if (record.householdDeleted === true) {
    parts.push("household deleted");
  }
  if (record.ownerAccountDeleted === true) {
    parts.push("owner account deleted");
  }
  if (record.includePayments === true) {
    parts.push("payments");
  }
  if (record.archived === true) {
    parts.push("archived");
  }
  if (record.orphanOwner === true) {
    parts.push("account-only wipe");
  }
  if (typeof record.previousAiAutoDisabled === "boolean") {
    parts.push(record.previousAiAutoDisabled ? "was off" : "was on");
  }
  if (typeof record.aiAutoDisabled === "boolean") {
    parts.push(record.aiAutoDisabled ? "automatic AI off" : "automatic AI on");
  }
  if (
    typeof record.reason === "string" &&
    record.reason.trim() &&
    typeof record.aiAutoDisabled === "boolean"
  ) {
    parts.push(record.reason.trim().slice(0, 80));
  }
  if (typeof record.ownerEmail === "string" && record.ownerEmail.trim()) {
    parts.push(record.ownerEmail.trim().slice(0, 80));
  }
  if (record.reactivated === true) {
    parts.push("reactivated");
  }
  if (typeof record.codeCount === "number") {
    parts.push(`${record.codeCount} codes`);
  }
  if (Array.isArray(record.previousRoles) && record.previousRoles.length > 0) {
    parts.push(`was ${(record.previousRoles as string[]).join(", ")}`);
  }
  // Staff dogfood data.* trails (non-monetary only)
  if (typeof record.category === "string" && record.category.trim()) {
    parts.push(record.category.trim().slice(0, 48));
  }
  if (typeof record.date === "string" && record.date.trim()) {
    parts.push(record.date.trim().slice(0, 10));
  }
  if (typeof record.year === "number" && typeof record.month === "number") {
    parts.push(`${record.year}-${String(record.month).padStart(2, "0")}`);
  }
  if (typeof record.flow === "string" && record.flow.trim()) {
    parts.push(record.flow.trim());
  }
  if (typeof record.entryKind === "string" && record.entryKind.trim()) {
    parts.push(record.entryKind.trim());
  }
  if (typeof record.accountType === "string" && record.accountType.trim()) {
    parts.push(record.accountType.trim());
  }
  if (typeof record.createdCount === "number") {
    parts.push(`${record.createdCount} created`);
  }
  if (typeof record.updatedCount === "number") {
    parts.push(`${record.updatedCount} updated`);
  }
  if (typeof record.deletedCount === "number") {
    parts.push(`${record.deletedCount} deleted`);
  }
  if (typeof record.affected === "number") {
    parts.push(`${record.affected} affected`);
  }
  if (typeof record.matched === "number") {
    parts.push(`${record.matched} matched`);
  }
  if (typeof record.sentCount === "number") {
    parts.push(`${record.sentCount} sent`);
  }
  if (typeof record.skippedCount === "number") {
    parts.push(`${record.skippedCount} skipped`);
  }
  if (typeof record.failedCount === "number" && record.failedCount > 0) {
    parts.push(`${record.failedCount} failed`);
  }
  if (typeof record.recipientCount === "number") {
    parts.push(`${record.recipientCount} recipients`);
  }
  if (typeof record.subject === "string" && record.subject.trim()) {
    parts.push(record.subject.trim().slice(0, 60));
  }
  if (typeof record.source === "string" && record.source.trim()) {
    parts.push(record.source.trim().slice(0, 40));
  }
  if (record.rollupPreserved === true) {
    parts.push("rollup preserved");
  }
  // Payment infra probe (ops.infra_health_probe) — require anyProbed key to avoid false matches
  if (
    typeof record.anyProbed === "boolean" &&
    typeof record.status === "string" &&
    (record.status === "ok" ||
      record.status === "warn" ||
      record.status === "error") &&
    Array.isArray(record.targets)
  ) {
    parts.push(`infra ${record.status}`);
    const targetRows = record.targets as {
      id?: string;
      status?: string;
    }[];
    const active = targetRows.filter((t) => t.status && t.status !== "skipped");
    if (active.length > 0) {
      parts.push(
        active
          .map((t) => `${t.id ?? "?"}:${t.status}`)
          .slice(0, 6)
          .join(" "),
      );
    } else {
      parts.push("no targets probed");
    }
  }

  return {
    summary: parts.length > 0 ? parts.join(" · ") : "—",
    record,
  };
}

export function sanitizeSupportSignalMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  if (trimmed.length > 160) return `${trimmed.slice(0, 157)}…`;
  if (/stack|trace|at\s+\w+\./i.test(trimmed)) return null;
  return trimmed;
}

import "server-only";

import { type CaptainDb, withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";
import { redactOpsAuditMetadata } from "@/lib/observability/pii-redact-shared";
import { resolveOperatorAuditEntityId } from "@/lib/ops/operator-audit-shared";

export type OperatorAuditAction =
  | "ops.tenant_search"
  | "ops.tenant_view"
  | "ops.tenant_sessions_revealed"
  | "ops.tenant_sessions_revoked"
  | "ops.tenant_payments_view"
  | "ops.tenant_timeline_view"
  | "ops.tenant_archive_view"
  | "ops.tenant_delete"
  | "ops.tenant_onboarding_reopen"
  | "ops.tenant_onboarding_preference_reset"
  | "ops.tenant_ai_auto_updated"
  | "ops.tenant_demo_created"
  | "ops.tenant_demo_reset"
  | "ops.tenant_demo_password_set"
  | "ops.portemonnaie_qa_seeded"
  | "ops.portemonnaie_qa_seed_undone"
  | "ops.marketplace_qa_seeded"
  | "ops.marketplace_qa_seed_undone"
  | "ops.mcp_integration_view"
  | "ops.mcp_revoke"
  | "ops.mcp_redirect_uris"
  | "ops.comped_search"
  | "ops.comped_grant"
  | "ops.comped_revoke"
  | "ops.comped_test_captain_provisioned"
  | "ops.gtm_view"
  | "ops.gtm_offer_created"
  | "ops.gtm_offer_updated"
  | "ops.gtm_offer_status"
  | "ops.gtm_campaign_created"
  | "ops.gtm_campaign_updated"
  | "ops.gtm_campaign_status"
  | "ops.notes_draft_sent"
  | "ops.notes_opt_in_view"
  | "ops.ai_usage_view"
  | "ops.ai_integration_view"
  | "ops.ai_integration_update"
  | "ops.ai_billing_view"
  | "ops.ai_feedback_view"
  | "ops.market_data_integration_view"
  | "ops.market_data_provider_probe"
  | "ops.xbt_reference_probe"
  | "ops.xbt_indexer_probe"
  | "ops.market_data_purge_e2e_stubs"
  | "ops.btc_watch_view"
  | "ops.etoro_connect_view"
  | "ops.banking_view"
  | "ops.connect_view"
  | "ops.sentry_view"
  | "ops.bot_digest_read"
  | "ops.merchant_logos_view"
  | "ops.merchant_logos_update"
  | "ops.neon_view"
  | "ops.neon_compute_update"
  | "ops.platform_view"
  | "ops.legal_view"
  | "ops.legal_operator_update"
  | "ops.mail_view"
  | "ops.auth_view"
  | "ops.infra_health_view"
  | "ops.infra_health_probe"
  | "ops.xai_zdr_probe"
  | "ops.cockpit_view"
  | "ops.onboarding_settings_update"
  | "ops.platform_runtime_settings_update"
  | "ops.stripe_mode_switch"
  | "ops.budget_taxonomy_view"
  | "ops.budget_taxonomy_update"
  | "ops.import_brands_view"
  | "ops.feedback_list"
  | "ops.support_list"
  | "ops.support_view"
  | "ops.support_triage"
  | "ops.support_reply_sent"
  | "ops.support_note"
  | "ops.feedback_view"
  | "ops.feedback_status_updated"
  | "ops.feedback_reply_sent"
  | "ops.feedback_marked_answered"
  | "ops.feedback_alert_pref_updated"
  | "ops.feedback_deleted"
  | "ops.contract_requests_list"
  | "ops.contract_request_updated"
  | "ops.contract_request_executed"
  | "ops.contact_list"
  | "ops.contact_view"
  | "ops.contact_status_updated"
  | "ops.contact_reply_sent"
  | "ops.contact_deleted"
  | "ops.audit_view"
  | "ops.audit_export"
  | "ops.staff_role_granted"
  | "ops.staff_role_revoked"
  | "ops.staff_role_updated"
  | "ops.mfa_enabled"
  | "ops.mfa_disabled"
  | "ops.mfa_setup_completed"
  | "ops.mfa_recovery_codes_generated"
  | "ops.mfa_recovery_code_used";

/** Target dimension for operator audit rows (null when action is not entity-scoped). */
export type OperatorAuditEntityType = "household" | "user" | "platform";

export type OperatorAuditWrite = {
  actorUserId: string;
  action: OperatorAuditAction;
  entityType?: OperatorAuditEntityType;
  entityId?: string;
  metadata?: Record<string, unknown>;
};

/**
 * Insert one operator audit row on the caller's connection.
 * Pass a transaction when the audit must commit or roll back with another write.
 */
export async function insertOperatorAudit(
  db: CaptainDb,
  input: OperatorAuditWrite,
): Promise<void> {
  const { actorUserId, action, entityType, entityId, metadata } = input;

  logger.info(action, {
    actorUserId,
    entityType,
    entityId,
    ...metadata,
  });

  const resolvedEntityId = resolveOperatorAuditEntityId(entityId);
  // The audit log is a copy of what the operator saw. Free text can carry an
  // IBAN or a card number, so it is redacted before it is stored.
  const nextMetadata = redactOpsAuditMetadata(
    entityId && !resolvedEntityId
      ? { ...(metadata ?? {}), entitySlug: entityId }
      : (metadata ?? {}),
  );

  await db.insert(auditLog).values({
    userId: actorUserId,
    action,
    entityType: entityType ?? null,
    entityId: resolvedEntityId,
    metadata: nextMetadata,
  });
}

/** Records privileged operator actions — actor in userId, target in entity fields. */
export async function recordOperatorAudit(
  input: OperatorAuditWrite,
): Promise<void> {
  await withOwnerDb((db) => insertOperatorAudit(db, input));
}

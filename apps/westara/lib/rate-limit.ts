import "server-only";

import { and, eq, gte } from "drizzle-orm";

import { withUserDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";

export type RateLimitConfig = {
  max: number;
  windowMs: number;
};

export const RATE_LIMITS = {
  price_refresh: { max: 2, windowMs: 60_000 },
  pricing_test: { max: 6, windowMs: 60_000 },
  grok_test: { max: 6, windowMs: 60_000 },
  analyze_csv: { max: 10, windowMs: 60 * 60_000 },
  receipt_preview: { max: 10, windowMs: 60 * 60_000 },
  momentum_scan: { max: 3, windowMs: 5 * 60_000 },
  momentum_history_refresh: { max: 2, windowMs: 15 * 60_000 },
  import_workbook: { max: 5, windowMs: 60 * 60_000 },
  data_export: { max: 3, windowMs: 60 * 60_000 },
  /** Profile danger: wipe budget or portfolio data. */
  data_clear: { max: 5, windowMs: 60 * 60_000 },
  /** Datenexport ZIP preview. No writes. */
  data_export_restore_preview: { max: 10, windowMs: 60 * 60_000 },
  /** Datenexport ZIP restore into an empty household. */
  data_export_restore: { max: 3, windowMs: 60 * 60_000 },
  /** Profile danger: permanent account self-delete. */
  account_delete: { max: 3, windowMs: 60 * 60_000 },
  password_change: { max: 5, windowMs: 60 * 60_000 },
  email_change: { max: 3, windowMs: 60 * 60_000 },
  /** Profile photo upload / remove (data URL write). */
  avatar_update: { max: 20, windowMs: 60 * 60_000 },
  momentum_compute: { max: 2, windowMs: 15 * 60_000 },
  feedback_submit: { max: 10, windowMs: 60 * 60_000 },
  /** In-app "Hilfe & Kontakt" ticket (`/settings/kontakt`). */
  support_ticket_submit: { max: 5, windowMs: 60 * 60_000 },
  /** Help & Learn guide thumbs (Ja / Eher nicht) — high volume, low urgency. */
  help_useful_vote: { max: 60, windowMs: 60 * 60_000 },
  /** Help guide ask. Question plus public guides. No chat credit. */
  help_guide_ask: { max: 20, windowMs: 60 * 60_000 },
  /** Ops live provider probe (hits external quote APIs). */
  ops_market_data_probe: { max: 4, windowMs: 60_000 },
  /** Ops XBT* reference probe. The vendor fetch itself is cached for a minute. */
  ops_xbt_reference_probe: { max: 4, windowMs: 60_000 },
  /** Ops Bitcoin XBT indexer check. Walks the public host list once. */
  ops_xbt_indexer_probe: { max: 4, windowMs: 60_000 },
  /** Ops live payment infra probe (BTCPay / StartTunnel / Electrs). */
  ops_infra_health_probe: { max: 4, windowMs: 60_000 },
  /** Ops xAI ZDR response-header probe (platform inference key). */
  ops_xai_zdr_probe: { max: 4, windowMs: 60_000 },
  /** Ops Neon compute resize / suspend (restarts endpoint). */
  ops_neon_compute_update: { max: 6, windowMs: 60 * 60_000 },
  /** Ops branded feedback reply via Resend. */
  ops_feedback_reply: { max: 20, windowMs: 60 * 60_000 },
  /** Ops branded reply to a website contact inquiry. */
  ops_contact_reply: { max: 20, windowMs: 60 * 60_000 },
  /** Ops reply to a Hilfe & Kontakt ticket via Resend. */
  ops_support_reply: { max: 20, windowMs: 60 * 60_000 },
  /** Ops WhatsApp confirmation template for feedback alerts. */
  ops_feedback_alert_confirm: { max: 8, windowMs: 60 * 60_000 },
  /** Ops product-notes draft send to confirmed captains. */
  ops_notes_draft_send: { max: 8, windowMs: 60 * 60_000 },
  /** Ops permanent tenant / owner wipe (super_admin). */
  ops_tenant_delete: { max: 5, windowMs: 60_000 },
  /** Ops reopen onboarding gate for smoke test / support. */
  ops_tenant_onboarding_reopen: { max: 20, windowMs: 60_000 },
  /** Ops re-open multi-step preference wizard for smoke / support. */
  ops_tenant_onboarding_preference_reset: { max: 20, windowMs: 60_000 },
  /** Ops Art. 21 automatic-AI objection on one household (super_admin). */
  ops_tenant_ai_auto: { max: 20, windowMs: 60_000 },
  /** Ops create/reset of demo tenants only (super_admin). */
  ops_demo_tenants: { max: 10, windowMs: 60 * 60_000 },
  /** Bitcoin watch-only: connect or preview (incl. key parse + first sync). */
  btc_watch_connect: { max: 20, windowMs: 60 * 60_000 },
  /** Bitcoin watch-only: connect/preview with custom Esplora URL (stricter). */
  btc_watch_custom_connect: { max: 10, windowMs: 60 * 60_000 },
  /** Bitcoin watch-only: manual Sync now. */
  btc_watch_manual_sync: { max: 20, windowMs: 60 * 60_000 },
  /** eToro Read-key connect / preview. */
  etoro_connect_connect: { max: 20, windowMs: 60 * 60_000 },
  /** eToro Read-key manual Sync. */
  etoro_connect_manual_sync: { max: 20, windowMs: 60 * 60_000 },
  /** WealthAPI broker-rail Connect-Webview session. */
  wealthapi_connect_session: { max: 20, windowMs: 60 * 60_000 },
  /** WealthAPI broker-rail manual Holen. */
  wealthapi_connect_manual_sync: { max: 20, windowMs: 60 * 60_000 },
  /** IBKR Flex connect / preview. */
  ibkr_connect_connect: { max: 20, windowMs: 60 * 60_000 },
  /** IBKR Flex manual Holen. */
  ibkr_connect_manual_sync: { max: 20, windowMs: 60 * 60_000 },
  /** Recommend Westara: regenerate or turn the share link off or on. */
  referral_code_change: { max: 8, windowMs: 60 * 60_000 },
  /** What's new thumbs and optional comment. One row per bullet. */
  whats_new_vote: { max: 60, windowMs: 60 * 60_000 },
  /** What's new sheet dismiss. Once per release. */
  whats_new_dismiss: { max: 30, windowMs: 60 * 60_000 },
  /**
   * Holding marks (`/api/logos`). One fleet paint is one GET per mark.
   * 180 per hour covers a large book and stops a tight Logo.dev loop.
   */
  holding_logo: { max: 180, windowMs: 60 * 60_000 },
} as const satisfies Record<string, RateLimitConfig>;

export type RateLimitAction = keyof typeof RATE_LIMITS;

export class RateLimitExceededError extends Error {
  readonly max: number;
  readonly windowMs: number;

  constructor(max: number, windowMs: number) {
    const minutes = Math.max(1, Math.ceil(windowMs / 60_000));
    super(`Rate limit reached (${max} per ${minutes} min). Try again shortly.`);
    this.name = "RateLimitExceededError";
    this.max = max;
    this.windowMs = windowMs;
  }
}

export function isRateLimitExceededError(
  err: unknown,
): err is RateLimitExceededError {
  return err instanceof RateLimitExceededError;
}

function isRateLimitSkipped(): boolean {
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  );
}

/**
 * Atomically checks the rolling window and records the action in one transaction.
 */
export async function consumeUserRateLimit(
  userId: string,
  action: RateLimitAction,
  metadata?: Record<string, unknown>,
): Promise<void> {
  if (isRateLimitSkipped()) return;

  const { max, windowMs } = RATE_LIMITS[action];
  const since = new Date(Date.now() - windowMs);

  await withUserDb(userId, async (db) =>
    db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.userId, userId),
            eq(auditLog.action, action),
            gte(auditLog.createdAt, since),
          ),
        );

      if (rows.length >= max) {
        throw new RateLimitExceededError(max, windowMs);
      }

      await tx.insert(auditLog).values({
        userId,
        action,
        entityType: "rate_limit",
        metadata: metadata ?? {},
      });
    }),
  );
}

/** @deprecated Use consumeUserRateLimit — kept for gradual migration */
export const assertUserRateLimit = consumeUserRateLimit;

/** @deprecated Use consumeUserRateLimit — recording is now atomic */
export async function recordRateLimitAction(
  userId: string,
  action: RateLimitAction,
  metadata?: Record<string, unknown>,
): Promise<void> {
  await consumeUserRateLimit(userId, action, metadata);
}

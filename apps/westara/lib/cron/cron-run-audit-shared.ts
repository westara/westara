/** Client-safe cron run audit helpers — action names and display formatting. */

import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export const CRON_PATH_TO_ACTION = {
  "/api/prices/refresh": "cron.price_refresh",
  "/api/alerts/check": "cron.alerts_check",
  "/api/momentum/compute": "cron.momentum_compute",
  "/api/momentum/backfill": "cron.momentum_backfill",
  "/api/fleet/reconcile": "cron.fleet_reconcile",
  "/api/bank-ais/cron-sync": "cron.bank_ais_sync",
  "/api/bank-ais/cron-disconnect": "cron.bank_ais_disconnect",
  "/api/watchlist/pulse-cron": "cron.watchlist_pulse",
  "/api/btc-watch/sync-cron": "cron.btc_watch_sync",
  "/api/etoro-connect/sync-cron": "cron.etoro_connect_sync",
  "/api/wealthapi-connect/sync-cron": "cron.wealthapi_connect_sync",
  "/api/ibkr-connect/sync-cron": "cron.ibkr_connect_sync",
  "/api/billing/btcpay/lifecycle-cron": "cron.btcpay_lifecycle",
  "/api/billing/signup-trial/expire-cron": "cron.signup_trial_expire",
  "/api/referral/settle-cron": "cron.referral_reward_settle",
  "/api/auth/sessions-cleanup-cron": "cron.sessions_cleanup",
  "/api/feedback/purge-cron": "cron.feedback_purge",
  "/api/ops/support/waiting-close-cron": "cron.support_waiting_close",
  "/api/ops/support/purge-cron": "cron.support_purge",
  "/api/comms/notes-consent-purge-cron": "cron.notes_consent_purge",
  "/api/auth/signup-attribution-purge-cron": "cron.signup_attribution_purge",
  "/api/analytics/posthog-deletion-retry-cron": "cron.posthog_deletion_retry",
} as const;

export type CronRunAuditAction =
  (typeof CRON_PATH_TO_ACTION)[keyof typeof CRON_PATH_TO_ACTION];

export function cronActionForPath(cronPath: string): CronRunAuditAction | null {
  return (
    CRON_PATH_TO_ACTION[cronPath as keyof typeof CRON_PATH_TO_ACTION] ?? null
  );
}

const SQLSTATE = /^[0-9A-Z]{5}$/;

/** First Postgres SQLSTATE on the error or its cause chain. */
function sqlState(error: unknown): string {
  let current: unknown = error;
  const seen = new Set<unknown>();
  for (
    let depth = 0;
    depth < 6 &&
    current != null &&
    typeof current === "object" &&
    !seen.has(current);
    depth++
  ) {
    seen.add(current);
    if ("code" in current) {
      const code = String((current as { code?: unknown }).code ?? "");
      if (SQLSTATE.test(code)) return code;
    }
    current =
      "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return "";
}

/** Sanitize cron error messages — no stack traces or PII. Keeps a SQLSTATE. */
export function sanitizeCronError(error: unknown): string {
  const code = sqlState(error);
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Cron job failed";
  const singleLine = message.trim().replace(/\s+/g, " ");
  let text: string;
  if (!singleLine || /stack|trace|at\s+\w+\./i.test(singleLine)) {
    text = "Cron job failed";
  } else {
    text =
      singleLine.length > 180 ? `${singleLine.slice(0, 177)}…` : singleLine;
  }
  if (!code || text.includes(code)) return text;
  const prefixed = `${code}: ${text}`;
  return prefixed.length > 200 ? `${prefixed.slice(0, 197)}…` : prefixed;
}

/**
 * Skipped no-op success: do not write audit_log (that write wakes Neon).
 * Failure rows stay. `ok: false` is a failure even when `skipped` is set.
 * A typed `outcome: "skipped"` counts, on the metadata or the handler result.
 */
export function isSkippedCronNoOp(
  metadata: Record<string, unknown>,
  result?: unknown,
): boolean {
  if (metadata.ok === false) return false;
  if (metadata.skipped === true || metadata.outcome === "skipped") return true;
  if (metadata.skipped === false) return false;
  if (!result || typeof result !== "object") return false;
  const row = result as Record<string, unknown>;
  if (row.ok === false) return false;
  return row.skipped === true || row.outcome === "skipped";
}

export function cronRunSucceeded(metadata: unknown): boolean | null {
  if (!metadata || typeof metadata !== "object") return null;
  const ok = (metadata as { ok?: boolean }).ok;
  if (ok === false) return false;
  if (ok === true) return true;
  return null;
}

export function cronRunOutcome(
  metadata: unknown,
): "success" | "failure" | "unknown" {
  const succeeded = cronRunSucceeded(metadata);
  if (succeeded === true) return "success";
  if (succeeded === false) return "failure";
  return "unknown";
}

export function formatCronRunDetail(metadata: unknown): string {
  if (!metadata || typeof metadata !== "object") {
    return "Recorded in audit_log";
  }
  const meta = metadata as Record<string, unknown>;
  if (meta.ok === false) {
    const error =
      typeof meta.error === "string" ? meta.error : "run reported failure";
    return `Failed — ${error}`;
  }

  // Intentional no-ops (not failures)
  if (meta.skipped === true) {
    if (meta.reason === "not_configured") {
      return "Skipped — not configured";
    }
    if (meta.reason === "disabled") {
      return "Skipped — sync disabled";
    }
    if (meta.reason === "off_hours_clock") {
      return "Skipped — off-hours";
    }
    if (meta.reason === "off_hours_fresh") {
      const ageMs =
        typeof meta.newestMarkAgeMs === "number" ? meta.newestMarkAgeMs : null;
      const maxMs = typeof meta.maxAgeMs === "number" ? meta.maxAgeMs : null;
      if (ageMs != null && maxMs != null) {
        return `Skipped — off-hours cache fresh (${Math.round(ageMs / 60_000)}m < ${Math.round(maxMs / 60_000)}m)`;
      }
      return "Skipped — off-hours cache fresh";
    }
    return "Skipped";
  }

  const parts: string[] = [];
  if (typeof meta.durationMs === "number") {
    parts.push(`${meta.durationMs}ms`);
  }
  if (typeof meta.deleted === "number") {
    parts.push(`${meta.deleted} deleted`);
  }
  if (typeof meta.auditDeleted === "number") {
    parts.push(`${meta.auditDeleted} audit rows`);
  }
  if (typeof meta.fleets === "number") {
    parts.push(`${meta.fleets} fleet(s)`);
  }
  if (typeof meta.scanned === "number") {
    parts.push(`${meta.scanned} scanned`);
  }
  if (typeof meta.usersScanned === "number") {
    parts.push(`${meta.usersScanned} users`);
  }
  if (typeof meta.expiredToFree === "number" && meta.expiredToFree > 0) {
    parts.push(`${meta.expiredToFree} to Free`);
  }
  if (typeof meta.mismatchesFound === "number") {
    parts.push(`${meta.mismatchesFound} mismatches`);
  }
  if (typeof meta.synced === "number") {
    parts.push(`${meta.synced} synced`);
  }
  if (typeof meta.partial === "number" && meta.partial > 0) {
    parts.push(`${meta.partial} partial`);
  }
  if (typeof meta.failed === "number" && meta.failed > 0) {
    parts.push(`${meta.failed} failed`);
  }
  if (
    typeof meta.errors === "number" &&
    meta.errors > 0 &&
    typeof meta.failed !== "number"
  ) {
    parts.push(`${meta.errors} errors`);
  }
  if (typeof meta.queued === "number") {
    parts.push(`${meta.queued} queued`);
  }
  if (Array.isArray(meta.errorCodes) && meta.errorCodes.length > 0) {
    parts.push(meta.errorCodes.slice(0, 4).join(", "));
  }
  if (typeof meta.due === "number") {
    parts.push(`${meta.due} due`);
  }
  if (typeof meta.healed === "number") {
    parts.push(`${meta.healed} healed`);
  }
  if (typeof meta.usersFailed === "number" && meta.usersFailed > 0) {
    parts.push(`${meta.usersFailed} users failed`);
  }
  if (typeof meta.checked === "number") {
    parts.push(`${meta.checked} alerts checked`);
  }
  if (typeof meta.triggeredCount === "number") {
    parts.push(`${meta.triggeredCount} triggered`);
  }
  if (typeof meta.symbols === "number") {
    parts.push(`${meta.symbols} symbols`);
  }
  if (typeof meta.seeded === "number") {
    parts.push(`${meta.seeded} seeded`);
  }
  if (typeof meta.holdingsUpdated === "number") {
    parts.push(`${meta.holdingsUpdated} holdings updated`);
  }
  if (typeof meta.symbolsFailed === "number" && meta.symbolsFailed > 0) {
    parts.push(`${meta.symbolsFailed} symbol failures`);
  }
  if (typeof meta.pulsedUsers === "number") {
    parts.push(`${meta.pulsedUsers} pulsed`);
  }
  if (typeof meta.symbolsPulsed === "number") {
    parts.push(`${meta.symbolsPulsed} symbols pulsed`);
  }
  if (typeof meta.dueSymbols === "number") {
    parts.push(`${meta.dueSymbols} due symbols`);
  }

  return parts.length > 0 ? parts.join(" · ") : "OK";
}

export function jobStatusFromAgeMinutes(
  ageMinutes: number | null,
  staleMinutes: number,
): OpsHealthStatus {
  if (ageMinutes == null) return "warn";
  if (ageMinutes > staleMinutes * 2) return "error";
  if (ageMinutes > staleMinutes) return "warn";
  return "ok";
}

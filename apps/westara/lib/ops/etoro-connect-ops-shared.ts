/**
 * Client-safe eToro connect Ops radar — counts and env flags only.
 * Never keys, CID, usernames, or Logbook rows.
 */

import { classifyEtoroConnectError } from "@/lib/captain/etoro-connect/etoro-connect-error-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type OpsEtoroConnectPlatformSummary = {
  /** Effective new-connects (env + Ops). */
  connectEnabled: boolean;
  /** Effective Holen / cron. */
  syncEnabled?: boolean;
  /** `INTEGRATION_SECRETS_KEY` ready (32-byte). */
  encryptionConfigured: boolean;
  /** Table/migration 0101 missing. */
  migrationRequired: boolean;
  connectionCount: number;
  activeCount: number;
  errorCount: number;
  disconnectedCount: number;
  /** Active with PARTIAL last_error (history still walking back). */
  partialCount: number;
  /** Active never synced or last sync older than stale threshold. */
  staleActiveCount: number;
  neverSyncedCount: number;
  userCount: number;
  leaseInFlightCount: number;
  /** Platform-wide latest `last_synced_at` (ISO). */
  lastSyncedAt: string | null;
  topErrorBuckets: { label: string; count: number }[];
  status: OpsHealthStatus;
  detail: string;
};

/** Daily cron 15 6 * * * — treat no attempt in ~26h as stale. */
export const ETORO_CONNECT_STALE_SYNC_HOURS = 26;

export const ETORO_CONNECT_ERROR_BUCKET_LABELS: Record<string, string> = {
  partial_sync: "Partial history",
  rate_limit: "eToro rate-limit",
  keys: "Keys rejected",
  encryption: "Encryption key",
  vendor: "eToro unreachable",
  sync_busy: "Sync in flight",
  disabled: "Connect off",
  migration: "Migration 0101",
  other: "Other",
};

export function labelEtoroConnectErrorBucket(bucket: string): string {
  return ETORO_CONNECT_ERROR_BUCKET_LABELS[bucket] ?? bucket;
}

/** Collapse last_error into a stable ops bucket (no tenant identifiers). */
export function bucketEtoroConnectLastError(
  lastError: string | null | undefined,
): string | null {
  const raw = lastError?.trim() ?? "";
  if (!raw) return null;
  return classifyEtoroConnectError(raw).opsBucket;
}

/**
 * Platform-level eToro status for Cockpit.
 * Warn/error only for gate/encrypt/migration or hard connection errors —
 * partial / stale stay informational in `detail`.
 */
export function buildOpsEtoroConnectPlatformDetail(
  summary: Omit<OpsEtoroConnectPlatformSummary, "status" | "detail">,
): Pick<OpsEtoroConnectPlatformSummary, "status" | "detail"> {
  if (summary.migrationRequired && summary.connectEnabled) {
    return {
      status: "error",
      detail: "Migration 0101 missing · connect blocked",
    };
  }
  const syncEnabled = summary.syncEnabled ?? summary.connectEnabled;
  if (!summary.connectEnabled && !syncEnabled) {
    return {
      status: "ok",
      detail: "Connect off",
    };
  }
  if (!summary.connectEnabled && syncEnabled) {
    return {
      status: "ok",
      detail: "Sync on · new connects off",
    };
  }
  if (!summary.encryptionConfigured) {
    return {
      status: "error",
      detail: "Encrypt missing · eToro connect blocked",
    };
  }

  const queueBits = [
    summary.partialCount > 0 ? `${summary.partialCount} partial` : null,
    summary.staleActiveCount > 0 ? `${summary.staleActiveCount} stale` : null,
    summary.neverSyncedCount > 0 ? `${summary.neverSyncedCount} never` : null,
  ].filter(Boolean);
  const queueSuffix = queueBits.length > 0 ? ` · ${queueBits.join(" · ")}` : "";
  const flight =
    summary.leaseInFlightCount > 0
      ? ` · ${summary.leaseInFlightCount} in-flight`
      : "";

  if (summary.errorCount > 0) {
    return {
      status: "warn",
      detail: `${summary.errorCount} error · ${summary.activeCount} active${queueSuffix}`,
    };
  }
  if (summary.connectionCount === 0) {
    return { status: "ok", detail: "Ready · no connections" };
  }
  return {
    status: "ok",
    detail: `${summary.userCount} user · ${summary.activeCount} active${flight}${queueSuffix}`,
  };
}

export type OpsEtoroConnectOperatorGuidance = {
  headline: string;
  steps: string[];
  selfHealingLikely: boolean;
};

export function buildOpsEtoroConnectOperatorGuidance(
  summary: OpsEtoroConnectPlatformSummary,
): OpsEtoroConnectOperatorGuidance | null {
  if (summary.migrationRequired && summary.connectEnabled) {
    return {
      headline: "Database is missing etoro_connect_connections (0101)",
      steps: [
        "Run pnpm db:migrate (local) or wait for Vercel migrate-on-build (DATABASE_URL_UNPOOLED).",
        "Captains cannot connect until the table exists. CSV import still works.",
        "Ops never stores eToro keys — do not paste them here.",
      ],
      selfHealingLikely: false,
    };
  }

  if (!summary.encryptionConfigured && summary.connectEnabled) {
    return {
      headline: "Encryption missing — tenants cannot store Read keys",
      steps: [
        "Set INTEGRATION_SECRETS_KEY (32-byte) in Vercel env for this deployment.",
        "After the key is live, tenants who failed connect must Disconnect → Connect again on Accounts → Depot.",
        "Ops cannot paste keys — no impersonation.",
      ],
      selfHealingLikely: false,
    };
  }

  if (!summary.connectEnabled) {
    return null;
  }

  if (summary.errorCount > 0) {
    const buckets = (summary.topErrorBuckets ?? [])
      .slice(0, 3)
      .map((b) => labelEtoroConnectErrorBucket(b.label))
      .join(", ");
    return {
      headline: `${summary.errorCount} connection${summary.errorCount === 1 ? "" : "s"} in error status`,
      steps: [
        buckets
          ? `Error buckets: ${buckets}.`
          : "Check error buckets on this card for the dominant cause.",
        "If buckets are encryption/migration → fix platform first.",
        "Otherwise guide the tenant: Accounts → Depot → eToro → Sync now, or Disconnect + new Read key (never Write).",
        "Review cron.etoro_connect_sync in Audit / Jobs — daily 06:15 UTC, retries error rows.",
        "CSV Account Activity still imports cousins of the same etoro: identity.",
      ],
      selfHealingLikely: false,
    };
  }

  const partial = summary.partialCount;
  const stale = summary.staleActiveCount;
  const never = summary.neverSyncedCount;
  if (partial === 0 && stale === 0 && never === 0) return null;

  const bits: string[] = [];
  if (partial > 0) {
    bits.push(`${partial} partial (history walking back <1y windows)`);
  }
  if (stale > 0) {
    bits.push(
      `${stale} stale (no attempt in ${ETORO_CONNECT_STALE_SYNC_HOURS}h)`,
    );
  }
  if (never > 0) bits.push(`${never} never synced`);

  return {
    headline: bits.join(" · "),
    steps: [
      "Partial rows continue on the next daily cron / tenant Holen — no Ops action.",
      "Stale or never-synced: tenant Sync now on Accounts → Depot, or wait for 06:15 UTC cron.",
      "Write keys are rejected. History older than the API window still needs CSV.",
    ],
    selfHealingLikely: partial > 0 && stale === 0 && never === 0,
  };
}

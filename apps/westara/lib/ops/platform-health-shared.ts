/** Client-safe platform health report shapes. */

import type { OpsEtoroConnectPlatformSummary } from "@/lib/ops/etoro-connect-ops-shared";
import type { OpsLegalPostureReport } from "@/lib/ops/legal-posture-shared";
import {
  formatOpsConnectKindsLine,
  type OpsConnectKindCount,
} from "@/lib/ops/ops-connect-activation-shared";
import type {
  OpsXaiBillingHealth,
  OpsXaiBillingSummary,
} from "@/lib/ops/xai-billing-shared";

export type OpsHealthStatus = "ok" | "warn" | "error";

export type OpsPlatformJobRunHistoryEntry = {
  at: string;
  outcome: "success" | "failure" | "unknown";
  detail: string;
  durationMs: number | null;
};

export type OpsPlatformJobStatus = {
  jobId: string;
  label: string;
  cronPath: string | null;
  lastRunAt: string | null;
  status: OpsHealthStatus;
  detail: string;
  /** True when a `cron.*` audit_log row exists for this job. */
  recorded: boolean;
  /** Outcome of the most recent recorded run, when known. */
  lastRunOutcome: "success" | "failure" | "unknown";
  /** Recent cron audit rows (newest first) for platform drill-down. */
  recentRuns: OpsPlatformJobRunHistoryEntry[];
  /** Latest run was an intentional skip (`ok` + `skipped`). */
  lastSkipped?: boolean;
  lastSkipReason?: string | null;
  /** `usersFailed` / `failed` on an otherwise successful tenant-walking run. */
  partialFailureCount?: number;
};

/** Auth / bot-protection readiness for Ops — booleans only, no secrets. */
export type OpsPlatformAuthReadiness = {
  turnstileConfigured: boolean;
  /** Keys present and not killed (env / Ops). */
  turnstileEnforced: boolean;
  /** `TURNSTILE_ENABLED=false` — switch hidden; Ops cannot re-enable. */
  turnstileEnvHardOff: boolean;
  registrationOpen: boolean;
  /** `REGISTRATION_ENABLED` / `ALLOW_REGISTRATION` false. */
  registrationEnvHardOff: boolean;
  /** SaaS Google/Apple convenience login (default off). Either provider. */
  socialEnabled: boolean;
  /** Google or Apple secrets present (not Vercel preview). */
  socialConfigured: boolean;
  /** `SOCIAL_LOGIN_ENABLED=false` — switch hidden; Ops cannot re-enable. */
  socialEnvHardOff: boolean;
  /** Social login is SaaS-only; sovereign always off. */
  socialSaas: boolean;
  googleEnabled: boolean;
  appleEnabled: boolean;
  googleSecretsPresent: boolean;
  appleSecretsPresent: boolean;
  vercelPreview: boolean;
  passkeysEnabled: boolean;
  calmOnboardingEnabled: boolean;
  status: OpsHealthStatus;
  detail: string;
};

export type OpsPlatformHealthReport = {
  generatedAt: string;
  overallStatus: OpsHealthStatus;
  db: OpsHealthStatus;
  migrationsOk: boolean;
  schemaOk: boolean;
  envOk: boolean;
  priceCacheAgeMinutes: number | null;
  priceCacheStale: boolean;
  databaseRole: string | null;
  /** Short git commit. The public product version is `release`. */
  version: string;
  release: string;
  reconciliation: {
    lastRunAt: string | null;
    usersScanned: number;
    mismatchesFound: number;
    healed: number;
  } | null;
  lastHoldingsRebuildAt: string | null;
  jobs: OpsPlatformJobStatus[];
  /** Cross-tenant AIS status counts — no IBANs or amounts. */
  openBanking: OpsOpenBankingPlatformSummary | null;
  /**
   * Bitcoin watch-only (zpub) platform posture — counts + env flags only.
   * No xpubs, addresses, or balances.
   */
  btcWatch: OpsBtcWatchPlatformSummary | null;
  /**
   * eToro Read-key connect posture — counts + env flags only.
   * Never keys, CID, or usernames.
   */
  etoroConnect: OpsEtoroConnectPlatformSummary | null;
  /** Turnstile + registration posture (metadata only). */
  auth: OpsPlatformAuthReadiness;
  aiUsage: {
    windowDays: number;
    households: number;
    messages: number;
    estimatedCredits: number;
    failures: number;
    failureRate: number | null;
    /**
     * Top `ai_chat_failed` errorKind buckets (quota / plan / rate limit).
     * Sorted by count desc — no PII.
     */
    topErrorKinds: { kind: string; count: number }[];
  };
  xai: {
    xaiApiKeyConfigured: boolean;
    xaiModelDefault: string;
    /** True when Ops saved any platform model routing overrides. */
    modelRoutingHasOverrides: boolean;
    platformGrokEnabled: boolean;
    integrationSecretsKeyConfigured: boolean;
    managementKeyConfigured: boolean;
    teamIdConfigured: boolean;
    deploymentMode: "saas" | "sovereign";
    /** Included-plan readiness (same model as /ops/ai wiring card). */
    platformReadiness:
      | "live_included"
      | "byok_only"
      | "misconfigured"
      | "not_provisioned";
    includedPlansCanUsePlatform: boolean;
  };
  /** Live xAI team billing snapshot (Management API) — null only on unexpected failure. */
  xaiBilling: OpsXaiBillingSummary | null;
  /** Platform quote providers (env) — not captain BYOK. */
  marketData: {
    readiness: "live" | "partial" | "not_provisioned";
    stocksReady: boolean;
    /** False = Yahoo free path only (still stocksReady). */
    paidEquityConfigured: boolean;
    bitcoinReady: boolean;
    polygonConfigured: boolean;
    /** Thin Fleet fundamentals (ROIC and/or Finnhub). */
    fundamentalsReady: boolean;
    roicConfigured: boolean;
    captainKeysBlocked: boolean;
    /** Top price_cache.source labels, e.g. "yfinance×12 · polygon_last×40". */
    cacheSourcesSummary: string | null;
  };
  /**
   * Public legal surface (Impressum / privacy / terms) — identity + live probes.
   * No secrets; optional fields (phone, VAT) may warn only as optional checks.
   */
  legal: OpsLegalPostureReport;
};

/**
 * Build auth readiness from env-derived flags (no secrets).
 * Keys missing + open registration → warn (bots can hit signup).
 * Keys missing + closed registration → ok (invite-only).
 * Keys present but killed → warn (login/magic stay unprotected).
 */
export function buildOpsAuthReadiness(input: {
  turnstileConfigured: boolean;
  turnstileEnforced: boolean;
  turnstileEnvHardOff?: boolean;
  registrationOpen: boolean;
  registrationEnvHardOff?: boolean;
  socialEnabled?: boolean;
  socialConfigured?: boolean;
  socialEnvHardOff?: boolean;
  socialSaas?: boolean;
  googleEnabled?: boolean;
  appleEnabled?: boolean;
  googleSecretsPresent?: boolean;
  appleSecretsPresent?: boolean;
  vercelPreview?: boolean;
  /** On unless Ops turned them off. */
  passkeysEnabled?: boolean;
  /** On unless Ops turned it off. */
  calmOnboardingEnabled?: boolean;
}): OpsPlatformAuthReadiness {
  const turnstileConfigured = input.turnstileConfigured;
  const turnstileEnforced = input.turnstileEnforced;
  const turnstileEnvHardOff = input.turnstileEnvHardOff === true;
  const registrationOpen = input.registrationOpen;
  const registrationEnvHardOff = input.registrationEnvHardOff === true;
  const googleEnabled = input.googleEnabled === true;
  const appleEnabled = input.appleEnabled === true;
  const socialEnabled =
    googleEnabled || appleEnabled || input.socialEnabled === true;
  const socialConfigured = input.socialConfigured === true;
  const socialEnvHardOff = input.socialEnvHardOff === true;
  const socialSaas = input.socialSaas !== false;
  const googleSecretsPresent = input.googleSecretsPresent === true;
  const appleSecretsPresent = input.appleSecretsPresent === true;
  const vercelPreview = input.vercelPreview === true;
  const passkeysEnabled = input.passkeysEnabled !== false;
  const calmOnboardingEnabled = input.calmOnboardingEnabled !== false;
  const socialBit = socialEnvHardOff
    ? "social env-off"
    : googleEnabled && appleEnabled
      ? "google+apple on"
      : googleEnabled
        ? "google on"
        : appleEnabled
          ? "apple on"
          : socialEnabled
            ? "social on"
            : "social off";

  const finish = (
    status: OpsHealthStatus,
    detail: string,
  ): OpsPlatformAuthReadiness => {
    let nextStatus = status;
    let nextDetail = detail;
    if (
      (googleEnabled && !googleSecretsPresent) ||
      (appleEnabled && !appleSecretsPresent)
    ) {
      nextStatus = "error";
      if (status === "ok") {
        nextDetail =
          googleEnabled && !googleSecretsPresent
            ? "Google on · secrets unset"
            : "Apple on · secrets unset";
      }
    } else if (
      status === "ok" &&
      vercelPreview &&
      (googleEnabled || appleEnabled)
    ) {
      nextStatus = "warn";
      nextDetail = "Vercel Preview is blocking providers";
    }
    return {
      turnstileConfigured,
      turnstileEnforced,
      turnstileEnvHardOff,
      registrationOpen,
      registrationEnvHardOff,
      socialEnabled,
      socialConfigured,
      socialEnvHardOff,
      socialSaas,
      googleEnabled,
      appleEnabled,
      googleSecretsPresent,
      appleSecretsPresent,
      vercelPreview,
      passkeysEnabled,
      calmOnboardingEnabled,
      status: nextStatus,
      detail: `${nextDetail} · ${socialBit}${passkeysEnabled ? "" : " · passkeys off"}`,
    };
  };

  if (turnstileConfigured && !turnstileEnforced) {
    const cause = turnstileEnvHardOff ? "env-off" : "killed";
    return finish(
      "warn",
      registrationOpen
        ? `Turnstile ${cause} · registration open — auth forms unprotected`
        : `Turnstile ${cause} — login/magic unprotected`,
    );
  }
  if (!turnstileConfigured && registrationOpen) {
    return finish(
      "warn",
      "Registration open · Turnstile off — auth forms unprotected",
    );
  }
  if (!turnstileConfigured) {
    return finish("ok", "Turnstile off · registration closed");
  }
  if (registrationOpen) {
    return finish("ok", "Turnstile on · registration open");
  }
  return finish("ok", "Turnstile on · registration closed (invite-only)");
}

/** Cross-tenant Open Banking AIS counts — no IBANs, holders, or amounts. */
export type OpsOpenBankingPlatformSummary = {
  configured: boolean;
  /** Phase 1 credentials present even when no adapter is registered. */
  secretsProvider?: "finapi" | "banksapi" | null;
  connectionCount: number;
  linkedCount: number;
  expiredCount: number;
  errorCount: number;
  pendingCount: number;
  revokedCount: number;
  /** Linked consents that expire within the 14-day reauth window. */
  reauthSoonCount: number;
  /** Linked Giro logins where a leftover type (card/depot/…) needs another form. */
  addScopeMissCount?: number;
  /**
   * Hosted cash / savings / card remotes whose lastSyncedAt is recent
   * but the newest AIS booking is more than three days older.
   */
  staleBookingCount: number;
  /**
   * True when the stale Holen scan hit the 400-row cap. The chip stays
   * neutral: a zero can be low, and a stale row is not an incident.
   */
  staleBookingScanTruncated?: boolean;
  /** Distinct users with at least one connection. */
  userCount: number;
  /** Distinct bank logins (vendor groups), excluding revoked. */
  loginCount?: number;
  /** Live remotes by kind — no brands. */
  kindCounts?: OpsConnectKindCount[];
  householdsWithDepot?: number;
  householdsWithMultiLogin?: number;
  /**
   * Top redacted last_error buckets across error rows (no IBANs or bank names).
   * Sorted by count desc — max ~6.
   */
  topErrorBuckets?: { label: string; count: number }[];
  /** Revoked rows with manual-review lastError (backoff exhausted). */
  vendorRevokeManualReview?: number;
};

/**
 * Open Banking stack status.
 * Not configured → warn (never quiet green — AIS is expected on SaaS ops).
 * Configured with only file-import-ready empty state → ok.
 */
export function openBankingPlatformStatus(
  summary: OpsOpenBankingPlatformSummary,
): OpsHealthStatus {
  if (!summary.configured) return "warn";
  if (summary.errorCount > 0) return "warn";
  if (summary.expiredCount > 0 && summary.linkedCount === 0) return "warn";
  if (summary.expiredCount >= 3) return "warn";
  if (summary.reauthSoonCount >= 3) return "warn";
  if ((summary.addScopeMissCount ?? 0) > 0) return "warn";
  return "ok";
}

export const OPS_BANK_AIS_CRON_PATH = "/api/bank-ais/cron-sync";

export function findOpsBankAisCronJob(
  jobs: readonly OpsPlatformJobStatus[],
): OpsPlatformJobStatus | null {
  return jobs.find((job) => job.cronPath === OPS_BANK_AIS_CRON_PATH) ?? null;
}

/**
 * Go-live / wiring lines for the Runbook card — not the current incident.
 * Households and Support own error / expired / stale playbooks.
 */
export function buildOpsOpenBankingGuidance(
  summary: OpsOpenBankingPlatformSummary,
): string[] {
  if (summary.configured) return [];
  if (summary.secretsProvider === "finapi") {
    return [
      "finAPI credentials are set; live AIS is off on this surface (Sovereign stays file import). Cron stays skipped.",
    ];
  }
  if (summary.secretsProvider === "banksapi") {
    return [
      "BANKSapi credentials are set; live AIS is off on this surface (Sovereign stays file import, or BANKSAPI_ENABLED is off). Cron stays skipped.",
    ];
  }
  return [
    "No aggregator wired — set finAPI or BANKSapi secrets on SaaS. File import stays live. Cron stays healthy as skipped.",
  ];
}

export type OpsOpenBankingStatusPill = {
  label: string;
  tone: "default" | "warn";
};

/** Compact radar chips — skip zeros and revoked leftovers. */
export function buildOpsOpenBankingStatusPills(
  summary: OpsOpenBankingPlatformSummary,
): OpsOpenBankingStatusPill[] {
  const loginCount = summary.loginCount ?? 0;
  const pills: OpsOpenBankingStatusPill[] = [
    {
      label: `${summary.userCount} user${summary.userCount === 1 ? "" : "s"}`,
      tone: "default",
    },
  ];
  if (loginCount > 0) {
    pills.push({
      label: `${loginCount} login${loginCount === 1 ? "" : "s"}`,
      tone: "default",
    });
  }
  pills.push({ label: `${summary.linkedCount} linked`, tone: "default" });
  for (const kind of summary.kindCounts ?? []) {
    pills.push({
      label: `${kind.label} ${kind.count}`,
      tone: "default",
    });
  }
  if (summary.errorCount > 0) {
    pills.push({ label: `${summary.errorCount} error`, tone: "warn" });
  }
  if (summary.expiredCount > 0) {
    pills.push({ label: `${summary.expiredCount} expired`, tone: "warn" });
  }
  if (summary.pendingCount > 0) {
    pills.push({ label: `${summary.pendingCount} pending`, tone: "warn" });
  }
  if (summary.reauthSoonCount > 0) {
    pills.push({
      label: `${summary.reauthSoonCount} reauth soon`,
      tone: "warn",
    });
  }
  if ((summary.addScopeMissCount ?? 0) > 0) {
    pills.push({
      label: `${summary.addScopeMissCount} extra type form`,
      tone: "warn",
    });
  }
  const staleLabel = formatOpsOpenBankingStaleBookingsLabel(summary);
  if (staleLabel) {
    pills.push({ label: staleLabel, tone: "default" });
  }
  return pills;
}

/** Radar copy for stale Holen bookings — plus-suffix when the scan was capped. */
export function formatOpsOpenBankingStaleBookingsLabel(
  summary: Pick<
    OpsOpenBankingPlatformSummary,
    "staleBookingCount" | "staleBookingScanTruncated"
  >,
): string | null {
  if (summary.staleBookingCount > 0) {
    return `${summary.staleBookingCount}${summary.staleBookingScanTruncated ? "+" : ""} stale bookings`;
  }
  if (summary.staleBookingScanTruncated) return "stale scan capped";
  return null;
}

export function formatOpenBankingPlatformDetail(
  summary: OpsOpenBankingPlatformSummary,
): string {
  if (!summary.configured) {
    if (summary.secretsProvider === "finapi") {
      return "finAPI secrets set · live AIS off · file import only";
    }
    if (summary.secretsProvider === "banksapi") {
      return "BANKSapi secrets set · live AIS off · file import only";
    }
    return "Not configured — no aggregator · file import only";
  }
  if (summary.connectionCount === 0) {
    return "Configured · no tenant connections yet";
  }
  const loginCount = summary.loginCount ?? 0;
  const kindsLine = formatOpsConnectKindsLine(summary.kindCounts ?? []);
  const reauth =
    summary.reauthSoonCount > 0
      ? ` · ${summary.reauthSoonCount} reauth soon`
      : "";
  const extraType =
    (summary.addScopeMissCount ?? 0) > 0
      ? ` · ${summary.addScopeMissCount} extra type form`
      : "";
  const staleLabel = formatOpsOpenBankingStaleBookingsLabel(summary);
  const stale = staleLabel ? ` · ${staleLabel}` : "";
  const logins = loginCount > 0 ? ` · ${loginCount} logins` : "";
  const kinds = kindsLine ? ` · ${kindsLine}` : "";
  return `${summary.userCount} user(s)${logins}${kinds} · ${summary.linkedCount} linked · ${summary.expiredCount} expired · ${summary.errorCount} error · ${summary.pendingCount} pending${reauth}${extraType}${stale}`;
}

/**
 * Bitcoin watch-only (zpub) platform posture — no xpubs, addresses, or amounts.
 * Separate from CoinGecko BTC marks (market data).
 */
export type OpsBtcWatchPlatformSummary = {
  /** Cron + feature enabled (BTC_WATCH_SYNC_ENABLED not false). */
  syncEnabled: boolean;
  /** Non-default platform indexer (Ops override or BTC_ESPLORA_URL env). */
  customEsploraUrlConfigured: boolean;
  /** Where the effective platform Esplora base comes from. */
  platformIndexerSource: "ops" | "env" | "default";
  /**
   * Higher-priority override was set but rejected (SSRF / scheme) —
   * effective source is lower priority. Operator should clear/fix.
   */
  platformIndexerIgnoredPriority?: "ops" | "env" | null;
  /** Short reason when ignoredPriority is set (no secrets). */
  platformIndexerIgnoredMessage?: string | null;
  /** Display host of the SHA-256 platform indexer only (no path/secrets). */
  platformIndexerHost: string;
  /** Where the effective BLAKE2b Esplora base comes from. */
  xbtIndexerSource: "ops" | "env" | "default";
  /** Rejected Bitcoin XBT override. Effective source is the next one down. */
  xbtIndexerIgnoredPriority?: "ops" | "env" | null;
  xbtIndexerIgnoredMessage?: string | null;
  /** Display host of the BLAKE2b indexer (xbt.westara.io unless overridden). */
  xbtIndexerHost: string;
  /** INTEGRATION_SECRETS_KEY present — required to encrypt zpubs in prod. */
  encryptionConfigured: boolean;
  /** Custom indexer URLs allowed for captains. */
  customIndexerAllowed: boolean;
  connectionCount: number;
  activeCount: number;
  errorCount: number;
  disconnectedCount: number;
  /**
   * Active connections with last_error set (multi-tick partial or soft warn).
   * Not hard errors — status may still be active.
   */
  partialCount: number;
  /**
   * Active connections never synced or last sync older than stale threshold.
   */
  staleActiveCount: number;
  /** Distinct users with at least one connection. */
  userCount: number;
  /** Connections using tenant Esplora override. */
  customIndexerConnectionCount: number;
  /** Live tip height from the SHA-256 Esplora (null if probe failed/skipped). */
  esploraTipHeight: number | null;
  /** ISO time of that Bitcoin block. Null when the indexer omitted it. */
  esploraTipTime?: string | null;
  esploraProbeOk: boolean;
  /** Live tip height from the BLAKE2b Esplora (null if probe failed/skipped). */
  xbtEsploraTipHeight: number | null;
  /** ISO time of that Bitcoin XBT block. A lower height than Bitcoin BTC is normal. */
  xbtEsploraTipTime?: string | null;
  xbtEsploraProbeOk: boolean;
  /**
   * Top redacted last_error buckets across connections (no fingerprints/xpubs).
   * Sorted by count desc — max ~6.
   */
  topErrorBuckets: { label: string; count: number }[];
  /** Leases currently held (multi-instance sync in flight). */
  leaseInFlightCount: number;
  /** Active connections that never completed a full balance success. */
  neverSuccessCount: number;
  /**
   * Platform-wide latest full balance success (`max(last_success_synced_at)`).
   * ISO string; null when no connection has ever succeeded.
   */
  lastSuccessAt: string | null;
  status: OpsHealthStatus;
  detail: string;
};

/** Active + never synced, or last sync older than this → stale for ops radar. */
export const BTC_WATCH_STALE_SYNC_HOURS = 3;

/**
 * Collapse free-text last_error into a stable ops bucket (no tenant identifiers).
 */
export function bucketBtcWatchLastError(
  lastError: string | null | undefined,
): string | null {
  if (!lastError?.trim()) return null;
  const e = lastError.trim();
  if (/history sync continuing|balance sync continuing|large wallet/i.test(e)) {
    return "partial_sync";
  }
  if (/INDEXER_UNRELIABLE|indexer unreachable|ESPLORA_/i.test(e)) {
    return "indexer";
  }
  if (/ENCRYPTION|PLAINTEXT|INTEGRATION_SECRETS|DECRYPT/i.test(e)) {
    return "encryption";
  }
  if (/STALE_CONNECTION/i.test(e)) {
    return "stale_connection";
  }
  if (/SYNC_BUDGET|budget/i.test(e)) {
    return "sync_budget";
  }
  if (/BTC_WATCH_DISABLED|disabled/i.test(e)) {
    return "disabled";
  }
  // Truncate unknowns; strip long hex-like tokens
  const cleaned = e
    .replace(/\b[0-9a-f]{8,}\b/gi, "…")
    .replace(/\s+/g, " ")
    .slice(0, 48);
  return cleaned || "other";
}

/**
 * Platform-level BTC watch status for Cockpit.
 * Warn/error only for platform posture or hard connection errors —
 * partial / stale / never-ok stay informational in `detail` (tenant queue → /ops/btc).
 */
export function buildOpsBtcWatchPlatformDetail(
  summary: Omit<OpsBtcWatchPlatformSummary, "status" | "detail">,
): Pick<OpsBtcWatchPlatformSummary, "status" | "detail"> {
  if (!summary.syncEnabled) {
    return {
      status: "ok",
      detail: "Sync off · BTC_WATCH_SYNC_ENABLED=false",
    };
  }
  if (!summary.encryptionConfigured) {
    return {
      status: "error",
      detail: "Encrypt missing · zpub connect blocked",
    };
  }
  if (!summary.esploraProbeOk) {
    return {
      status: "warn",
      detail: `Indexer down · ${summary.platformIndexerHost} · ${summary.errorCount} err · ${summary.activeCount} active`,
    };
  }
  if (!summary.xbtEsploraProbeOk) {
    return {
      status: "warn",
      detail: `Bitcoin XBT indexer down · ${summary.xbtIndexerHost} · ${summary.errorCount} err · ${summary.activeCount} active`,
    };
  }

  const partial = summary.partialCount ?? 0;
  const stale = summary.staleActiveCount ?? 0;
  const neverOk = summary.neverSuccessCount ?? 0;
  const inflight = summary.leaseInFlightCount ?? 0;
  const queueBits = [
    partial > 0 ? `${partial} partial` : null,
    stale > 0 ? `${stale} stale` : null,
    neverOk > 0 ? `${neverOk} never-ok` : null,
  ].filter(Boolean);
  const queueSuffix = queueBits.length > 0 ? ` · ${queueBits.join(" · ")}` : "";

  // Hard tenant failures still surface on Cockpit (rare; often platform-related).
  if (summary.errorCount > 0) {
    return {
      status: "warn",
      detail: `${summary.errorCount} error · ${summary.activeCount} active${queueSuffix} · tip ${summary.esploraTipHeight ?? "—"}`,
    };
  }

  if (summary.connectionCount === 0) {
    return {
      status: "ok",
      detail: `Ready · ${summary.platformIndexerHost} · tip ${summary.esploraTipHeight ?? "—"}`,
    };
  }
  const custom =
    summary.customIndexerConnectionCount > 0
      ? ` · ${summary.customIndexerConnectionCount} custom`
      : "";
  const flight = inflight > 0 ? ` · ${inflight} in-flight` : "";
  return {
    status: "ok",
    detail: `${summary.userCount} user · ${summary.activeCount} active${custom}${flight}${queueSuffix} · tip ${summary.esploraTipHeight ?? "—"}`,
  };
}

/**
 * Suffix for cockpit stack tile (not duplicated into status `detail`).
 * Empty when no full balance success has ever landed.
 */
export function formatOpsLastSuccessSuffix(
  lastSuccessAt: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!lastSuccessAt) return "";
  const t = Date.parse(lastSuccessAt);
  if (!Number.isFinite(t)) return "";
  const mins = Math.max(0, Math.round((nowMs - t) / 60_000));
  let rel: string;
  if (mins < 1) rel = "just now";
  else if (mins < 60) rel = `${mins}m ago`;
  else if (mins < 48 * 60) rel = `${Math.round(mins / 60)}h ago`;
  else rel = `${Math.round(mins / (60 * 24))}d ago`;
  return ` · last success ${rel}`;
}

/** Human labels for redacted last_error buckets on the ops card. */
export const BTC_WATCH_ERROR_BUCKET_LABELS: Record<string, string> = {
  partial_sync: "Partial sync (multi-tick)",
  indexer: "Indexer / Esplora",
  encryption: "Encryption key",
  stale_connection: "Stale connection",
  sync_budget: "Sync budget",
  disabled: "Sync disabled",
  other: "Other",
};

export function labelBtcWatchErrorBucket(bucket: string): string {
  return BTC_WATCH_ERROR_BUCKET_LABELS[bucket] ?? bucket;
}

export type OpsBtcWatchOperatorGuidance = {
  /** One-line diagnosis for the card headline. */
  headline: string;
  /** Concrete operator steps (platform first, then captain-side). */
  steps: string[];
  /**
   * true when ops can only observe / wait / env-fix — no tenant mutation.
   * False still means no impersonation; captain must act on their account.
   */
  selfHealingLikely: boolean;
};

/**
 * Operator playbook for BTC watch-only radar.
 * Pure — no PII. Ops never reconnect zpubs; captains use Accounts → BTC wallet.
 */
/**
 * Playbook for /ops/btc radar (not Cockpit status).
 * Still shows for tenant queue (partial/stale/never-ok) when platform is healthy.
 */
export type OpsBtcWatchTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
};

export function pickBtcWatchNextAction(
  tips: readonly OpsBtcWatchTip[],
): OpsBtcWatchTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function buildOpsBtcWatchTips(
  summary: OpsBtcWatchPlatformSummary,
): OpsBtcWatchTip[] {
  const tips: OpsBtcWatchTip[] = [];

  if (!summary.encryptionConfigured) {
    tips.push({
      id: "encrypt-missing",
      severity: "action",
      title: "Encrypt missing — captains cannot store zpubs",
      detail:
        "Set INTEGRATION_SECRETS_KEY. Ops never pastes zpubs. Captains reconnect on Accounts → BTC wallet after the key is live.",
    });
  }

  // Sync off skips the tip probe and forces esploraProbeOk. Do not warn on a probe
  // that did not run. A real outage is a warning: the captain cannot fix it, and
  // it is not the same failure as a missing encryption key.
  if (summary.syncEnabled && !summary.esploraProbeOk) {
    tips.push({
      id: "indexer-unreachable",
      severity: "warn",
      title: `Platform indexer unreachable (${summary.platformIndexerHost})`,
      detail:
        "Fix the Bitcoin Esplora URL below, or BTC_ESPLORA_URL. Probe is GET /blocks/tip/height. SHA-256 sync fails until that probe succeeds.",
    });
  }

  if (summary.syncEnabled && !summary.xbtEsploraProbeOk) {
    tips.push({
      id: "xbt-indexer-unreachable",
      severity: "warn",
      title: `Bitcoin XBT indexer unreachable (${summary.xbtIndexerHost})`,
      detail:
        "Fix the Bitcoin XBT Esplora URL below, or XBT_ESPLORA_URL. This host is BLAKE2b only. It does not fall back to Bitcoin BTC. Check Bitcoin XBT asks for an address, not only the block height.",
    });
  }

  if (summary.errorCount > 0) {
    tips.push({
      id: "connections-error",
      severity: "warn",
      title: `${summary.errorCount} watch-only connection${summary.errorCount === 1 ? "" : "s"} in error`,
      detail:
        "The captain uses Accounts → BTC wallet → Sync, or disconnects and reconnects. Ops cannot open the wallet.",
    });
  }

  if (summary.xbtIndexerIgnoredPriority) {
    tips.push({
      id: "xbt-indexer-ignored",
      severity: "warn",
      title:
        summary.xbtIndexerIgnoredPriority === "ops"
          ? "Ops Bitcoin XBT Esplora override was ignored"
          : "XBT_ESPLORA_URL was ignored",
      detail:
        summary.xbtIndexerIgnoredMessage ??
        "The URL failed the public-host check. The next source is in effect.",
    });
  }

  if (summary.platformIndexerIgnoredPriority) {
    tips.push({
      id: "indexer-ignored",
      severity: "warn",
      title:
        summary.platformIndexerIgnoredPriority === "ops"
          ? "Ops Esplora override was ignored"
          : "Env Esplora override was ignored",
      detail:
        summary.platformIndexerIgnoredMessage ??
        "SSRF or scheme check rejected the URL. Effective indexer is the next fallback.",
    });
  }

  if (!summary.syncEnabled && summary.connectionCount > 0) {
    tips.push({
      id: "sync-disabled",
      severity: "info",
      title: "Watch-only sync is disabled",
      detail:
        "Existing zpubs stay encrypted. Cron skips until BTC_WATCH_SYNC_ENABLED or Ops policy is on.",
    });
  }

  const rank = { action: 0, warn: 1, info: 2 };
  return tips.sort((a, b) => {
    const d = rank[a.severity] - rank[b.severity];
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}

export function buildOpsBtcWatchOperatorGuidance(
  summary: OpsBtcWatchPlatformSummary,
): OpsBtcWatchOperatorGuidance | null {
  if (!summary.encryptionConfigured) {
    return {
      headline: "Encryption missing — tenants cannot connect or sync zpubs",
      steps: [
        "Set INTEGRATION_SECRETS_KEY (32-byte) in Vercel env for this deployment.",
        "After the key is live, tenants who failed connect must Disconnect → Connect again on Accounts → BTC wallet.",
        "Ops cannot fix individual wallets — no impersonation and no zpub access here.",
      ],
      selfHealingLikely: false,
    };
  }

  if (!summary.esploraProbeOk) {
    return {
      headline: `Platform indexer unreachable (${summary.platformIndexerHost})`,
      steps: [
        "Confirm platform Esplora is reachable: Ops override on /ops/btc, else BTC_ESPLORA_URL, else mempool.space.",
        "Check Vercel logs / egress — tip probe is GET …/blocks/tip/height.",
        "Open Jobs + audit cron.btc_watch_sync — failures often track indexer outages.",
        "Tenant Sync now will also fail until the indexer recovers; no captain action helps first.",
      ],
      selfHealingLikely: false,
    };
  }

  if (!summary.xbtEsploraProbeOk) {
    return {
      headline: `Bitcoin XBT indexer unreachable (${summary.xbtIndexerHost})`,
      steps: [
        "Confirm the BLAKE2b Esplora is reachable: Ops override on /ops/btc, else XBT_ESPLORA_URL, else xbt.westara.io.",
        "Do not point this host at mempool.space. SHA-256 failover does not apply.",
        "Bitcoin XBT wallet sync fails until an address lookup answers. A block height alone is not enough. Bitcoin BTC wallets keep their own indexer.",
      ],
      selfHealingLikely: false,
    };
  }

  if (summary.errorCount > 0) {
    const buckets = (summary.topErrorBuckets ?? [])
      .slice(0, 3)
      .map((b) => labelBtcWatchErrorBucket(b.label))
      .join(", ");
    return {
      headline: `${summary.errorCount} connection${summary.errorCount === 1 ? "" : "s"} in error status`,
      steps: [
        buckets
          ? `Error buckets: ${buckets}.`
          : "Check error buckets on this card for the dominant cause.",
        "If buckets are indexer/encryption → fix platform first (Esplora / INTEGRATION_SECRETS_KEY).",
        "Otherwise guide the tenant: Accounts → BTC wallet → Watch-only → Sync now, or Disconnect + reconnect zpub.",
        "Review cron.btc_watch_sync in Audit / Jobs — hard errors retry hourly but may re-fail.",
        "Ops cannot open wallets or re-paste zpubs (metadata only).",
      ],
      selfHealingLikely: false,
    };
  }

  const partial = summary.partialCount ?? 0;
  const stale = summary.staleActiveCount ?? 0;
  const neverOk = summary.neverSuccessCount ?? 0;
  if (partial === 0 && stale === 0 && neverOk === 0) {
    return null;
  }

  const bits: string[] = [];
  if (partial > 0) {
    bits.push(`${partial} partial (large wallet mid multi-tick)`);
  }
  if (stale > 0) {
    bits.push(
      `${stale} stale (no attempt in ${BTC_WATCH_STALE_SYNC_HOURS}h or never attempted)`,
    );
  }
  if (neverOk > 0) {
    bits.push(`${neverOk} never-ok (no full balance success yet)`);
  }

  const steps: string[] = [];
  if (partial > 0) {
    steps.push(
      "Partial is usually normal for big wallets — next hourly cron continues from scan cursors. Cockpit stays quiet while Esplora is up.",
    );
  }
  if (stale > 0) {
    steps.push(
      "Stale: open Jobs → Bitcoin watch-only sync — confirm cron is running (audit cron.btc_watch_sync).",
    );
  }
  if (neverOk > 0) {
    steps.push(
      "Never-ok: first full balance never finished — tenant can Sync now; if stuck, reconnect zpub.",
    );
  }
  steps.push(
    "Ops has no per-wallet drill-down (no zpubs / accounts here). If a tenant reports, walk them through Accounts → Watch-only.",
  );

  return {
    headline: bits.join(" · "),
    steps,
    selfHealingLikely: partial > 0 && stale === 0 && neverOk === 0,
  };
}

export function deriveOverallHealthStatus(input: {
  dbOk: boolean;
  migrationsOk: boolean;
  schemaOk: boolean;
  envOk: boolean;
  priceCacheStale: boolean;
  /** Elevate to warn when prepaid is empty / critical. */
  xaiBillingStatus?: OpsXaiBillingHealth | null;
  /** Elevate when many AIS consents need re-auth. */
  openBankingStatus?: OpsHealthStatus | null;
  /** Elevate when watch-only indexer/encrypt posture is degraded. */
  btcWatchStatus?: OpsHealthStatus | null;
  /** Elevate when eToro connect encrypt/migration is degraded. */
  etoroConnectStatus?: OpsHealthStatus | null;
  /**
   * Platform quote providers (env). `not_provisioned` / `partial` → warn
   * so Ops notices missing POLYGON (etc.) without treating as DB-level error.
   */
  marketDataReadiness?: "live" | "partial" | "not_provisioned" | null;
  /** Auth / Turnstile posture. */
  authStatus?: OpsHealthStatus | null;
  /** Public legal surface (Impressum / privacy / terms). */
  legalStatus?: OpsHealthStatus | null;
}): OpsHealthStatus {
  if (!input.dbOk) return "error";
  if (!input.migrationsOk || !input.schemaOk || !input.envOk) return "error";
  if (input.legalStatus === "error") return "error";
  if (input.priceCacheStale) return "warn";
  if (
    input.marketDataReadiness === "not_provisioned" ||
    input.marketDataReadiness === "partial"
  ) {
    return "warn";
  }
  if (
    input.xaiBillingStatus === "critical" ||
    input.xaiBillingStatus === "error"
  ) {
    return "warn";
  }
  if (
    input.openBankingStatus === "warn" ||
    input.openBankingStatus === "error"
  ) {
    return "warn";
  }
  if (input.btcWatchStatus === "error") return "error";
  if (input.btcWatchStatus === "warn") return "warn";
  if (input.etoroConnectStatus === "error") return "error";
  if (input.etoroConnectStatus === "warn") return "warn";
  if (input.authStatus === "warn" || input.authStatus === "error") {
    return "warn";
  }
  if (input.legalStatus === "warn") return "warn";
  return "ok";
}

import "server-only";

import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  max,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { appleOAuthSecretsPresent } from "@/lib/auth/apple-client-secret";
import {
  googleOAuthSecretsPresent,
  isVercelPreviewDeployment,
  shouldRegisterAppleProvider,
  shouldRegisterGoogleProvider,
} from "@/lib/auth/oauth-providers";
import { isTurnstileConfigured } from "@/lib/auth/turnstile";
import { getAccountAggregationReadiness } from "@/lib/captain/account-aggregation/account-aggregation";
import { buildPlatformAiUsageReport } from "@/lib/captain/ai/ai-usage-report";
import {
  getGlobalReconcileSummary,
  getLatestGlobalOpsEvent,
} from "@/lib/captain/audit/ops-audit";
import { tallyStaleAisHolenRemotes } from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import { healAbandonedIncompleteAisConsents } from "@/lib/captain/bank-ais/bank-ais-incomplete-consent";
import {
  BANK_AIS_ADD_SCOPE_PENDING_LIKE,
  BANK_AIS_REAUTH_WARN_DAYS,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { platformIndexerDisplayHost } from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";
import {
  isBtcWatchSyncEnabled,
  isCustomIndexerAllowed,
} from "@/lib/captain/btc-watch/esplora-client";
import {
  getRecentCronRuns,
  getRecentCronRunsBatch,
} from "@/lib/cron/cron-run-audit";
import {
  type CronRunAuditAction,
  cronActionForPath,
  cronRunOutcome,
  formatCronRunDetail,
  jobStatusFromAgeMinutes,
} from "@/lib/cron/cron-run-audit-shared";
import { withOwnerDb } from "@/lib/db";
import {
  bankAisConnections,
  btcWatchConnections,
  budgetTransactions,
} from "@/lib/db/domain-schema";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";
import { isSaaS } from "@/lib/deployment/mode";
import { checkProductionEnv } from "@/lib/env.server";
import { buildOpsAiIntegrationReport } from "@/lib/ops/ai-integration";
import { loadDatabaseHealthSlice } from "@/lib/ops/database-health";
import {
  clearOpsEtoroConnectCache,
  loadEtoroConnectPlatformSummary,
} from "@/lib/ops/etoro-connect-ops";
import { buildOpsLegalPostureReport } from "@/lib/ops/legal-posture";
import { buildOpsMarketDataIntegrationReport } from "@/lib/ops/market-data-integration";
import { kindCountsFromGrouped } from "@/lib/ops/ops-connect-activation-shared";
import {
  OPS_JOB_CATALOG,
  opsJobStaleMinutes,
} from "@/lib/ops/ops-jobs-catalog-shared";
import { opsOpenBankingStaleHolenScanWhere } from "@/lib/ops/ops-open-banking-attention";
import {
  bucketOpsOpenBankingLastError,
  labelOpsOpenBankingErrorBucket,
  OPS_OPEN_BANKING_CONNECTION_SCAN_CAP,
} from "@/lib/ops/ops-open-banking-attention-shared";
import { createOpsSliceCache } from "@/lib/ops/ops-slice-cache";
import {
  BTC_WATCH_STALE_SYNC_HOURS,
  bucketBtcWatchLastError,
  buildOpsAuthReadiness,
  buildOpsBtcWatchPlatformDetail,
  deriveOverallHealthStatus,
  OPS_BANK_AIS_CRON_PATH,
  type OpsBtcWatchPlatformSummary,
  type OpsHealthStatus,
  type OpsOpenBankingPlatformSummary,
  type OpsPlatformHealthReport,
  type OpsPlatformJobRunHistoryEntry,
  type OpsPlatformJobStatus,
  openBankingPlatformStatus,
} from "@/lib/ops/platform-health-shared";
import {
  policyAppleLoginEnabled,
  policyCalmOnboardingEnabled,
  policyGoogleLoginEnabled,
  policyPasskeysEnabled,
  policyRegistrationEnabled,
  policyRegistrationEnvHardOff,
  policySocialLoginEnabled,
  policySocialLoginEnvHardOff,
  policyTurnstileEnforced,
  policyTurnstileEnvHardOff,
} from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import { buildOpsXaiBillingReport } from "@/lib/ops/xai-billing";
import { toOpsXaiBillingSummary } from "@/lib/ops/xai-billing-shared";

const SLICE_CACHE_TTL_MS = 120_000;
const btcWatchCache =
  createOpsSliceCache<OpsBtcWatchPlatformSummary>(SLICE_CACHE_TTL_MS);
const openBankingCache =
  createOpsSliceCache<OpsOpenBankingPlatformSummary>(SLICE_CACHE_TTL_MS);

export function clearOpsBtcWatchCache(): void {
  btcWatchCache.clear();
}

export { clearOpsEtoroConnectCache, loadEtoroConnectPlatformSummary };

export function clearOpsOpenBankingCache(): void {
  openBankingCache.clear();
}

type ReconcileSlice = {
  lastRunAt: string | null;
  usersScanned: number;
  mismatchesFound: number;
  healed: number;
};

export async function loadOpsCronJobStatus(
  cronPath: string,
  reconcileSummary?: ReconcileSlice | null,
  preloadedRecent?: { createdAt: Date; metadata: unknown }[],
): Promise<OpsPlatformJobStatus> {
  const action = cronActionForPath(cronPath);
  const recent =
    preloadedRecent !== undefined
      ? preloadedRecent
      : action
        ? await getRecentCronRuns(action, 8)
        : [];
  const latest = recent[0] ?? null;
  const lastRunAt = latest?.createdAt.toISOString() ?? null;
  const staleMinutes = opsJobStaleMinutes(cronPath);

  let detail = lastRunAt
    ? formatCronRunDetail(latest?.metadata)
    : "No cron run recorded yet";

  const outcome = cronRunOutcome(latest?.metadata);

  if (
    cronPath === "/api/fleet/reconcile" &&
    reconcileSummary?.lastRunAt &&
    outcome !== "failure"
  ) {
    detail = `${reconcileSummary.usersScanned} users · ${reconcileSummary.mismatchesFound} mismatches · ${reconcileSummary.healed} healed`;
  }

  const recentRuns: OpsPlatformJobRunHistoryEntry[] = recent.map((row) => {
    const meta = row.metadata as { durationMs?: number } | null;
    return {
      at: row.createdAt.toISOString(),
      outcome: cronRunOutcome(row.metadata),
      detail: formatCronRunDetail(row.metadata),
      durationMs: typeof meta?.durationMs === "number" ? meta.durationMs : null,
    };
  });

  const meta =
    latest?.metadata && typeof latest.metadata === "object"
      ? (latest.metadata as Record<string, unknown>)
      : null;
  const lastSkipped = Boolean(meta?.skipped === true && outcome !== "failure");
  const lastSkipReason =
    lastSkipped && typeof meta?.reason === "string" ? meta.reason : null;
  const partialFailureCount = (() => {
    if (!meta) return 0;
    const usersFailed =
      typeof meta.usersFailed === "number" ? meta.usersFailed : 0;
    const failed = typeof meta.failed === "number" ? meta.failed : 0;
    return Math.max(usersFailed, failed);
  })();

  return {
    jobId: cronPath.replace(/\//g, "_").slice(1),
    label:
      OPS_JOB_CATALOG.find((row) => row.cronPath === cronPath)?.label ??
      cronPath,
    cronPath,
    lastRunAt: lastRunAt ?? reconcileSummary?.lastRunAt ?? null,
    status: cronJobStatus(
      lastRunAt ?? reconcileSummary?.lastRunAt ?? null,
      latest?.metadata,
      staleMinutes,
    ),
    detail,
    recorded: Boolean(lastRunAt),
    lastRunOutcome: outcome,
    recentRuns,
    lastSkipped,
    lastSkipReason,
    partialFailureCount,
  };
}

export async function loadOpsBankAisCronJob(): Promise<OpsPlatformJobStatus> {
  return loadOpsCronJobStatus(OPS_BANK_AIS_CRON_PATH);
}

function cronJobStatus(
  lastRunAt: string | null,
  metadata: unknown,
  staleMinutes: number,
): OpsHealthStatus {
  if (
    metadata &&
    typeof metadata === "object" &&
    (metadata as { ok?: boolean }).ok === false
  ) {
    return "error";
  }
  const ageMinutes = lastRunAt
    ? Math.round((Date.now() - new Date(lastRunAt).getTime()) / 60_000)
    : null;
  return jobStatusFromAgeMinutes(ageMinutes, staleMinutes);
}

/** Operational health snapshot for Captain Ops — reuses health probes, no tenant PII. */
export async function buildOpsPlatformHealthReport(): Promise<OpsPlatformHealthReport> {
  const generatedAt = new Date().toISOString();
  await ensurePlatformRuntimeSettingsLoaded();

  const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local";
  const release = WESTARA_PRODUCT_VERSION;

  const [
    dbHealth,
    reconcileSummary,
    lastRebuild,
    aiReport,
    xaiReport,
    xaiBillingReport,
    openBanking,
    btcWatch,
    etoroConnect,
    marketDataReport,
    legal,
  ] = await Promise.all([
    loadDatabaseHealthSlice(),
    getGlobalReconcileSummary(),
    getLatestGlobalOpsEvent("holdings.rebuild"),
    buildPlatformAiUsageReport(7),
    buildOpsAiIntegrationReport(),
    buildOpsXaiBillingReport().catch(() => null),
    loadOpenBankingPlatformSummary().catch(() => null),
    loadBtcWatchPlatformSummary().catch(() => null),
    loadEtoroConnectPlatformSummary().catch(() => null),
    buildOpsMarketDataIntegrationReport().catch(() => null),
    buildOpsLegalPostureReport(),
  ]);

  const {
    dbOk,
    migrationsOk,
    schemaOk,
    envOk: databaseEnvOk,
    priceCacheAgeMinutes,
    priceCacheStale,
    databaseRole,
  } = dbHealth;
  // Full production env for overall stack health (email, cron secret, …).
  // Database tile / report.envOk use databaseEnvOk (DATABASE_URL shape/role only).
  const productionEnvOk = checkProductionEnv().ok;

  const catalogActions = OPS_JOB_CATALOG.map((entry) =>
    cronActionForPath(entry.cronPath),
  ).filter((action): action is CronRunAuditAction => Boolean(action));
  const recentByAction = await getRecentCronRunsBatch(catalogActions, 8);
  const jobs: OpsPlatformJobStatus[] = await Promise.all(
    OPS_JOB_CATALOG.map((entry) => {
      const action = cronActionForPath(entry.cronPath);
      return loadOpsCronJobStatus(
        entry.cronPath,
        reconcileSummary,
        action ? (recentByAction.get(action) ?? []) : [],
      );
    }),
  );
  const xaiBilling = xaiBillingReport
    ? toOpsXaiBillingSummary(xaiBillingReport)
    : null;

  const openBankingStatus = openBanking
    ? openBankingPlatformStatus(openBanking)
    : null;

  const auth = buildOpsAuthReadiness({
    turnstileConfigured: isTurnstileConfigured(),
    turnstileEnforced: policyTurnstileEnforced(),
    turnstileEnvHardOff: policyTurnstileEnvHardOff(),
    registrationOpen: policyRegistrationEnabled(),
    registrationEnvHardOff: policyRegistrationEnvHardOff(),
    socialEnabled: policySocialLoginEnabled(),
    socialConfigured:
      shouldRegisterGoogleProvider() || shouldRegisterAppleProvider(),
    socialEnvHardOff: policySocialLoginEnvHardOff(),
    socialSaas: isSaaS(),
    googleEnabled: policyGoogleLoginEnabled(),
    appleEnabled: policyAppleLoginEnabled(),
    googleSecretsPresent: googleOAuthSecretsPresent(),
    appleSecretsPresent: appleOAuthSecretsPresent(),
    vercelPreview: isVercelPreviewDeployment(),
    passkeysEnabled: policyPasskeysEnabled(),
    calmOnboardingEnabled: policyCalmOnboardingEnabled(),
  });

  return {
    generatedAt,
    overallStatus: deriveOverallHealthStatus({
      dbOk,
      migrationsOk,
      schemaOk,
      envOk: productionEnvOk,
      priceCacheStale,
      xaiBillingStatus: xaiBilling?.status ?? null,
      openBankingStatus,
      btcWatchStatus: btcWatch?.status ?? null,
      etoroConnectStatus: etoroConnect?.status ?? null,
      marketDataReadiness: marketDataReport?.readiness ?? "not_provisioned",
      authStatus: auth.status,
      legalStatus: legal.status,
    }),
    db: dbHealth.db,
    migrationsOk,
    schemaOk,
    envOk: databaseEnvOk,
    priceCacheAgeMinutes,
    priceCacheStale,
    databaseRole,
    version,
    release,
    reconciliation: reconcileSummary,
    lastHoldingsRebuildAt: lastRebuild?.createdAt.toISOString() ?? null,
    jobs,
    openBanking,
    btcWatch,
    etoroConnect,
    auth,
    aiUsage: {
      windowDays: aiReport.windowDays,
      households: aiReport.totals.households,
      messages: aiReport.totals.messages,
      estimatedCredits: aiReport.totals.estimatedCredits,
      failures: aiReport.totals.failures,
      failureRate: aiReport.totals.failureRate,
      topErrorKinds: Object.entries(aiReport.totals.byErrorKind)
        .filter(([, count]) => count > 0)
        .map(([kind, count]) => ({ kind, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
    },
    xai: {
      xaiApiKeyConfigured: xaiReport.xaiApiKeyConfigured,
      platformReadiness: xaiReport.platformReadiness,
      includedPlansCanUsePlatform: xaiReport.includedPlansCanUsePlatform,
      xaiModelDefault: xaiReport.xaiModelDefault,
      modelRoutingHasOverrides: xaiReport.modelRoutingHasOverrides,
      platformGrokEnabled: xaiReport.platformGrokEnabled,
      integrationSecretsKeyConfigured:
        xaiReport.integrationSecretsKeyConfigured,
      managementKeyConfigured: xaiReport.managementKeyConfigured,
      teamIdConfigured: xaiReport.teamIdConfigured,
      deploymentMode: xaiReport.deploymentMode,
    },
    xaiBilling,
    marketData: marketDataReport
      ? {
          readiness: marketDataReport.readiness,
          stocksReady: marketDataReport.stocksReady,
          paidEquityConfigured: marketDataReport.paidEquityConfigured,
          bitcoinReady: marketDataReport.bitcoinReady,
          polygonConfigured: marketDataReport.polygonConfigured,
          fundamentalsReady: marketDataReport.fundamentalsReady,
          roicConfigured: marketDataReport.roicConfigured,
          captainKeysBlocked: marketDataReport.captainKeysBlocked,
          cacheSourcesSummary:
            marketDataReport.cacheSources.length > 0
              ? marketDataReport.cacheSources
                  .slice(0, 5)
                  .map((row) => `${row.source}×${row.count}`)
                  .join(" · ")
              : null,
        }
      : {
          readiness: "not_provisioned",
          stocksReady: true,
          paidEquityConfigured: false,
          bitcoinReady: true,
          polygonConfigured: false,
          fundamentalsReady: false,
          roicConfigured: false,
          captainKeysBlocked: true,
          cacheSourcesSummary: null,
        },
    legal,
  };
}

/**
 * Bitcoin watch-only platform posture — owner DB counts + short Esplora tip probe.
 * No xpubs, addresses, or balances.
 */
async function computeBtcWatchPlatformSummary(): Promise<OpsBtcWatchPlatformSummary> {
  const syncEnabled = isBtcWatchSyncEnabled();
  const {
    policyPlatformEsploraResolution,
    policyXbtPlatformEsploraResolution,
  } = await import("@/lib/ops/platform-policy");
  const esplora = policyPlatformEsploraResolution();
  const xbtEsplora = policyXbtPlatformEsploraResolution();
  const platformIndexerSource = esplora.source;
  const customEsploraUrlConfigured = platformIndexerSource !== "default";
  const platformIndexerHost = platformIndexerDisplayHost(esplora.baseUrl);
  // Must match real crypto readiness (32-byte key), not merely env set
  const { integrationSecretsEncryptionEnabled } = await import(
    "@/lib/crypto/integration-secrets"
  );
  const encryptionConfigured = integrationSecretsEncryptionEnabled();
  const customIndexerAllowed = isCustomIndexerAllowed();

  let connectionCount = 0;
  let activeCount = 0;
  let errorCount = 0;
  let disconnectedCount = 0;
  let partialCount = 0;
  let staleActiveCount = 0;
  let leaseInFlightCount = 0;
  let neverSuccessCount = 0;
  let userCount = 0;
  let customIndexerConnectionCount = 0;
  let lastSuccessAt: string | null = null;
  const errorBucketMap = new Map<string, number>();

  if (process.env.DATABASE_URL) {
    await withOwnerDb(async (db) => {
      const staleBefore = new Date(
        Date.now() - BTC_WATCH_STALE_SYNC_HOURS * 60 * 60_000,
      );
      const now = new Date();

      const notDemoBtc = notDemoUserSql(sql`${btcWatchConnections.userId}`);
      const [
        statusRows,
        userRows,
        customRows,
        partialRows,
        staleRows,
        errorGroupRows,
        leaseRows,
        neverOkRows,
        lastSuccessRows,
      ] = await Promise.all([
        db
          .select({
            status: btcWatchConnections.status,
            n: count(),
          })
          .from(btcWatchConnections)
          .where(notDemoBtc)
          .groupBy(btcWatchConnections.status),
        db
          .selectDistinct({ userId: btcWatchConnections.userId })
          .from(btcWatchConnections)
          .where(notDemoBtc),
        db
          .select({ n: count() })
          .from(btcWatchConnections)
          .where(
            and(eq(btcWatchConnections.indexerType, "esplora"), notDemoBtc),
          ),
        // Multi-tick / soft last_error while still active
        db
          .select({ n: count() })
          .from(btcWatchConnections)
          .where(
            and(
              eq(btcWatchConnections.status, "active"),
              isNotNull(btcWatchConnections.lastError),
              notDemoBtc,
            ),
          ),
        // Never synced or last sync older than threshold
        db
          .select({ n: count() })
          .from(btcWatchConnections)
          .where(
            and(
              eq(btcWatchConnections.status, "active"),
              or(
                isNull(btcWatchConnections.lastSyncedAt),
                lt(btcWatchConnections.lastSyncedAt, staleBefore),
              ),
              notDemoBtc,
            ),
          ),
        // Grouped last_error for redacted buckets (bounded distinct texts)
        db
          .select({
            lastError: btcWatchConnections.lastError,
            n: count(),
          })
          .from(btcWatchConnections)
          .where(and(isNotNull(btcWatchConnections.lastError), notDemoBtc))
          .groupBy(btcWatchConnections.lastError)
          .orderBy(sql`count(*) desc`)
          .limit(24),
        db
          .select({ n: count() })
          .from(btcWatchConnections)
          .where(
            and(
              isNotNull(btcWatchConnections.syncLeaseUntil),
              sql`${btcWatchConnections.syncLeaseUntil} > ${now}`,
              notDemoBtc,
            ),
          ),
        db
          .select({ n: count() })
          .from(btcWatchConnections)
          .where(
            and(
              eq(btcWatchConnections.status, "active"),
              isNull(btcWatchConnections.lastSuccessSyncedAt),
              notDemoBtc,
            ),
          ),
        db
          .select({
            at: max(btcWatchConnections.lastSuccessSyncedAt),
          })
          .from(btcWatchConnections)
          .where(notDemoBtc),
      ]);

      for (const row of statusRows) {
        const n = Number(row.n) || 0;
        connectionCount += n;
        if (row.status === "active") activeCount += n;
        else if (row.status === "error") errorCount += n;
        else if (row.status === "disconnected") disconnectedCount += n;
      }
      userCount = userRows.length;
      customIndexerConnectionCount = Number(customRows[0]?.n) || 0;
      partialCount = Number(partialRows[0]?.n) || 0;
      staleActiveCount = Number(staleRows[0]?.n) || 0;
      leaseInFlightCount = Number(leaseRows[0]?.n) || 0;
      neverSuccessCount = Number(neverOkRows[0]?.n) || 0;
      const lastSuccess = lastSuccessRows[0]?.at;
      lastSuccessAt =
        lastSuccess instanceof Date
          ? lastSuccess.toISOString()
          : lastSuccess
            ? new Date(lastSuccess).toISOString()
            : null;
      if (lastSuccessAt && Number.isNaN(Date.parse(lastSuccessAt))) {
        lastSuccessAt = null;
      }

      for (const row of errorGroupRows) {
        const bucket = bucketBtcWatchLastError(row.lastError);
        if (!bucket) continue;
        const n = Number(row.n) || 0;
        errorBucketMap.set(bucket, (errorBucketMap.get(bucket) ?? 0) + n);
      }
    });
  }

  const topErrorBuckets = [...errorBucketMap.entries()]
    .map(([label, n]) => ({ label, count: n }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  let esploraTipHeight: number | null = null;
  let esploraTipTime: string | null = null;
  let esploraProbeOk = false;
  let xbtEsploraTipHeight: number | null = null;
  let xbtEsploraTipTime: string | null = null;
  let xbtEsploraProbeOk = false;
  if (syncEnabled) {
    const { probeEsploraTipHeight } = await import(
      "@/lib/captain/btc-watch/esplora-probe-shared"
    );
    const [probe, xbtProbe] = await Promise.all([
      probeEsploraTipHeight(esplora.baseUrl, 4_000),
      probeEsploraTipHeight(xbtEsplora.baseUrl, 4_000),
    ]);
    if (probe.ok) {
      esploraTipHeight = probe.tipHeight;
      esploraTipTime = probe.tipTime;
      esploraProbeOk = true;
    }
    if (xbtProbe.ok) {
      xbtEsploraTipHeight = xbtProbe.tipHeight;
      xbtEsploraTipTime = xbtProbe.tipTime;
      xbtEsploraProbeOk = true;
    }
  } else {
    // Disabled: do not fail overall on a probe that did not run
    esploraProbeOk = true;
    xbtEsploraProbeOk = true;
  }

  const base = {
    syncEnabled,
    customEsploraUrlConfigured,
    platformIndexerSource,
    platformIndexerIgnoredPriority: esplora.ignoredPriority ?? null,
    platformIndexerIgnoredMessage: esplora.ignoredMessage ?? null,
    platformIndexerHost,
    xbtIndexerSource: xbtEsplora.source,
    xbtIndexerIgnoredPriority: xbtEsplora.ignoredPriority ?? null,
    xbtIndexerIgnoredMessage: xbtEsplora.ignoredMessage ?? null,
    xbtIndexerHost: platformIndexerDisplayHost(xbtEsplora.baseUrl),
    encryptionConfigured,
    customIndexerAllowed,
    connectionCount,
    activeCount,
    errorCount,
    disconnectedCount,
    partialCount,
    staleActiveCount,
    userCount,
    customIndexerConnectionCount,
    esploraTipHeight,
    esploraTipTime,
    esploraProbeOk,
    xbtEsploraTipHeight,
    xbtEsploraTipTime,
    xbtEsploraProbeOk,
    topErrorBuckets,
    leaseInFlightCount,
    neverSuccessCount,
    lastSuccessAt,
  };
  const { status, detail } = buildOpsBtcWatchPlatformDetail(base);
  return { ...base, status, detail };
}

export async function loadBtcWatchPlatformSummary(options?: {
  forceRefresh?: boolean;
}): Promise<OpsBtcWatchPlatformSummary> {
  return btcWatchCache.get(computeBtcWatchPlatformSummary, options);
}

/** Owner-connection cross-tenant AIS status counts (rolbypassrls). */
async function computeOpenBankingPlatformSummary(): Promise<OpsOpenBankingPlatformSummary> {
  const readiness = getAccountAggregationReadiness();
  const configured = readiness.adapterRegistered;
  const now = new Date();
  const warnUntil = new Date(
    now.getTime() + BANK_AIS_REAUTH_WARN_DAYS * 24 * 60 * 60 * 1000,
  );
  await healAbandonedIncompleteAisConsents({ now }).catch(() => 0);
  return withOwnerDb(async (db) => {
    const notDemoAis = notDemoUserSql(sql`${bankAisConnections.userId}`);
    const liveWhere = and(ne(bankAisConnections.status, "revoked"), notDemoAis);
    const loginKey = sql`coalesce(${bankAisConnections.vendorConnectionId}, ${bankAisConnections.requisitionId})`;
    const [
      statusRows,
      userRows,
      reauthRows,
      linkedRows,
      errorRows,
      kindRows,
      loginRows,
      depotUserRows,
      multiLoginRows,
    ] = await Promise.all([
      db
        .select({
          status: bankAisConnections.status,
          n: count(),
        })
        .from(bankAisConnections)
        .where(notDemoAis)
        .groupBy(bankAisConnections.status),
      db
        .selectDistinct({ userId: bankAisConnections.userId })
        .from(bankAisConnections)
        .where(notDemoAis),
      db
        .select({ n: count() })
        .from(bankAisConnections)
        .where(
          and(
            eq(bankAisConnections.status, "linked"),
            isNotNull(bankAisConnections.accessExpiresAt),
            gt(bankAisConnections.accessExpiresAt, now),
            lte(bankAisConnections.accessExpiresAt, warnUntil),
            notDemoAis,
          ),
        ),
      db
        .select({
          userId: bankAisConnections.userId,
          accountId: bankAisConnections.accountId,
          lastSyncedAt: bankAisConnections.lastSyncedAt,
          remoteKind: bankAisConnections.remoteKind,
        })
        .from(bankAisConnections)
        .where(and(opsOpenBankingStaleHolenScanWhere(now), notDemoAis))
        .orderBy(desc(bankAisConnections.lastSyncedAt))
        .limit(OPS_OPEN_BANKING_CONNECTION_SCAN_CAP),
      db
        .select({
          lastError: bankAisConnections.lastError,
          n: count(),
        })
        .from(bankAisConnections)
        .where(
          and(
            isNotNull(bankAisConnections.lastError),
            or(
              eq(bankAisConnections.status, "error"),
              like(
                bankAisConnections.lastError,
                BANK_AIS_ADD_SCOPE_PENDING_LIKE,
              ),
            ),
            notDemoAis,
          ),
        )
        .groupBy(bankAisConnections.lastError),
      db
        .select({
          remoteKind: bankAisConnections.remoteKind,
          n: count(),
        })
        .from(bankAisConnections)
        .where(liveWhere)
        .groupBy(bankAisConnections.remoteKind),
      db
        .select({
          n: sql<number>`count(distinct (${bankAisConnections.userId}::text || ':' || ${loginKey}))`,
        })
        .from(bankAisConnections)
        .where(liveWhere),
      db
        .selectDistinct({ userId: bankAisConnections.userId })
        .from(bankAisConnections)
        .where(and(liveWhere, eq(bankAisConnections.remoteKind, "depot"))),
      db
        .select({ userId: bankAisConnections.userId })
        .from(bankAisConnections)
        .where(liveWhere)
        .groupBy(bankAisConnections.userId)
        .having(sql`count(distinct ${loginKey}) >= 2`),
    ]);

    let connectionCount = 0;
    let linkedCount = 0;
    let expiredCount = 0;
    let errorCount = 0;
    let pendingCount = 0;
    let revokedCount = 0;

    for (const row of statusRows) {
      const n = Number(row.n);
      connectionCount += n;
      if (row.status === "linked") linkedCount += n;
      else if (row.status === "expired") expiredCount += n;
      else if (row.status === "error") errorCount += n;
      else if (row.status === "pending") pendingCount += n;
      else if (row.status === "revoked") revokedCount += n;
    }

    const hostIds = [
      ...new Set(
        linkedRows
          .map((row) => row.accountId)
          .filter((id): id is string => Boolean(id?.trim())),
      ),
    ];
    const latestByAccount = new Map<string, string>();
    if (hostIds.length > 0) {
      const latestRows = await db
        .select({
          accountId: budgetTransactions.accountId,
          latest: max(budgetTransactions.date),
        })
        .from(budgetTransactions)
        .where(
          and(
            inArray(budgetTransactions.accountId, hostIds),
            like(budgetTransactions.importHash, "bankais:%"),
          ),
        )
        .groupBy(budgetTransactions.accountId);
      for (const row of latestRows) {
        if (row.accountId && row.latest) {
          latestByAccount.set(row.accountId, String(row.latest));
        }
      }
    }
    const staleBookingCount = tallyStaleAisHolenRemotes(
      linkedRows,
      latestByAccount,
      now,
    ).total;
    const staleBookingScanTruncated =
      linkedRows.length >= OPS_OPEN_BANKING_CONNECTION_SCAN_CAP;

    const bucketCounts = new Map<string, number>();
    let addScopeMissCount = 0;
    for (const row of errorRows) {
      const bucket = bucketOpsOpenBankingLastError(row.lastError);
      if (!bucket) continue;
      const n = Number(row.n);
      if (bucket === "add_scope") addScopeMissCount += n;
      const label = labelOpsOpenBankingErrorBucket(bucket) ?? bucket;
      bucketCounts.set(label, (bucketCounts.get(label) ?? 0) + n);
    }
    const topErrorBuckets = [...bucketCounts.entries()]
      .map(([label, n]) => ({ label, count: n }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const vendorRevokeRows = await db
      .select({ n: count() })
      .from(bankAisConnections)
      .where(
        and(
          like(bankAisConnections.lastError, "VENDOR_REVOKE_MANUAL:%"),
          notDemoAis,
        ),
      );
    const vendorRevokeManualReview = Number(vendorRevokeRows[0]?.n ?? 0);

    return {
      configured,
      secretsProvider: readiness.secretsProvider,
      connectionCount,
      linkedCount,
      expiredCount,
      errorCount,
      pendingCount,
      revokedCount,
      reauthSoonCount: Number(reauthRows[0]?.n ?? 0),
      addScopeMissCount,
      staleBookingCount,
      staleBookingScanTruncated,
      userCount: userRows.length,
      loginCount: Number(loginRows[0]?.n ?? 0),
      kindCounts: kindCountsFromGrouped(
        kindRows.map((row) => ({
          remoteKind: row.remoteKind,
          n: Number(row.n),
        })),
      ),
      householdsWithDepot: depotUserRows.length,
      householdsWithMultiLogin: multiLoginRows.length,
      topErrorBuckets,
      vendorRevokeManualReview,
    };
  });
}

export async function loadOpenBankingPlatformSummary(options?: {
  forceRefresh?: boolean;
}): Promise<OpsOpenBankingPlatformSummary> {
  return openBankingCache.get(computeOpenBankingPlatformSummary, options);
}

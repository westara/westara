"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";

import { OpsLiveConnectPolicyCard } from "@/components/ops/live-connect-policy-card";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  buildOpsEtoroConnectOperatorGuidance,
  ETORO_CONNECT_STALE_SYNC_HOURS,
  labelEtoroConnectErrorBucket,
  type OpsEtoroConnectPlatformSummary,
} from "@/lib/ops/etoro-connect-ops-shared";
import {
  fetchOpsEtoroConnectQuery,
  OPS_ETORO_CONNECT_QUERY_KEY,
} from "@/lib/ops/etoro-connect-query-shared";
import {
  formatOpsNumber,
  formatOpsRelative,
  formatOpsWhen,
} from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

function EtoroBrokerFacts({
  report,
}: {
  report: OpsEtoroConnectPlatformSummary;
}) {
  const guidance = buildOpsEtoroConnectOperatorGuidance(report);

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <HealthStatusPill
          status={report.status}
          detail={report.detail}
          okLabel="Healthy"
          warnLabel="Warning"
          errorLabel="Critical"
        />
        {report.encryptionConfigured ? (
          <StatusPill status="set" label="Encrypt ready" />
        ) : null}
        {report.migrationRequired ? (
          <StatusPill
            status="missing_required"
            label="Migration 0101 missing"
          />
        ) : null}
      </div>

      <div>
        <p className="text-sm font-medium text-[var(--ops-fg)]">Last sync</p>
        <p
          className="mt-0.5 text-sm text-[var(--ops-muted)]"
          title={
            report.lastSyncedAt ? formatOpsWhen(report.lastSyncedAt) : undefined
          }
        >
          {report.lastSyncedAt ? (
            <>
              <span className="font-medium tabular-nums text-[var(--ops-fg)]">
                {formatOpsRelative(report.lastSyncedAt)}
              </span>
              <span className="text-[var(--ops-muted)]">
                {" "}
                · {formatOpsWhen(report.lastSyncedAt)}
              </span>
            </>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <StatusPill status="unknown" label="Never" />
              <span>No connection has completed a history sync</span>
            </span>
          )}
        </p>
      </div>

      {guidance ? (
        <div
          className={cn(
            "space-y-2 rounded-lg border px-3 py-2.5",
            report.status === "error"
              ? "border-red-500/30 bg-red-500/5"
              : "border-amber-500/30 bg-amber-500/5",
          )}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-[var(--ops-fg)]">
              What you can do
            </p>
            {guidance.selfHealingLikely ? (
              <span className="text-sm text-[var(--ops-muted)]">
                Likely self-heals on next cron
              </span>
            ) : null}
          </div>
          <p className="text-sm leading-relaxed text-[var(--ops-fg)]">
            {guidance.headline}
          </p>
          <ol className="m-0 list-decimal space-y-1 pl-4 text-sm leading-relaxed text-[var(--ops-muted)]">
            {guidance.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        <OpsMetricChip className="text-sm">
          {formatOpsNumber(report.userCount)} users
        </OpsMetricChip>
        <OpsMetricChip className="text-sm">
          {report.activeCount} active
        </OpsMetricChip>
        {report.errorCount > 0 ? (
          <span title="Hard-failed connections — tenant Sync / reconnect">
            <StatusPill status="error" label={`${report.errorCount} error`} />
          </span>
        ) : null}
        {report.partialCount > 0 ? (
          <span title="Active with PARTIAL last_error — history continues next run">
            <StatusPill
              status="partial"
              label={`${report.partialCount} partial`}
            />
          </span>
        ) : null}
        {report.staleActiveCount > 0 ? (
          <span
            title={`Active never synced or last sync older than ${ETORO_CONNECT_STALE_SYNC_HOURS}h`}
          >
            <StatusPill
              status="stale"
              label={`${report.staleActiveCount} stale`}
            />
          </span>
        ) : null}
        {report.neverSyncedCount > 0 ? (
          <span title="Live connections that never completed a history sync">
            <StatusPill
              status="warn"
              label={`${report.neverSyncedCount} never`}
            />
          </span>
        ) : null}
        {report.leaseInFlightCount > 0 ? (
          <OpsMetricChip className="text-sm">
            {report.leaseInFlightCount} in-flight
          </OpsMetricChip>
        ) : null}
        {report.connectionCount === 0 ? (
          <OpsMetricChip className="text-sm">No connections</OpsMetricChip>
        ) : null}
      </div>

      {report.topErrorBuckets.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-[var(--ops-muted)]">
            Error buckets
          </p>
          <div className="flex flex-wrap gap-1.5">
            {report.topErrorBuckets.map((row) => (
              <OpsMetricChip key={row.label} className="text-sm">
                {labelEtoroConnectErrorBucket(row.label)} · {row.count}
              </OpsMetricChip>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-relaxed text-[var(--ops-muted)]">
        <span>
          Cron <span className="font-mono">/api/etoro-connect/sync-cron</span>
        </span>
        <Link
          href="/ops#jobs"
          className="captain-focus-ring font-medium text-[var(--ops-fg)]/80 underline-offset-2 hover:underline"
        >
          Jobs
        </Link>
        <Link
          href="/ops/audit?action=cron.etoro_connect_sync"
          className="captain-focus-ring font-mono text-[var(--ops-fg)]/80 underline-offset-2 hover:underline"
        >
          cron.etoro_connect_sync
        </Link>
      </div>

      <details className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-3 py-2.5">
        <summary className="captain-focus-ring cursor-pointer rounded-sm text-sm font-medium text-[var(--ops-fg)]">
          Runbook
        </summary>
        <ul className="mt-2.5 list-disc space-y-1 pl-4 text-sm leading-relaxed text-[var(--ops-muted)]">
          <li>
            Kill switch: New connects and Sync above, or{" "}
            <code className="font-mono text-sm">
              ETORO_CONNECT_ENABLED=false
            </code>{" "}
            in Vercel. CSV import stays available.
          </li>
          <li>
            Keys encrypt with{" "}
            <code className="font-mono text-sm">INTEGRATION_SECRETS_KEY</code>.
            Write keys are rejected. Never paste keys here.
          </li>
          <li>
            Captains: Accounts → Depot → Test connection → Connect &amp; Sync.
            History older than the API window still needs CSV.
          </li>
          <li>Do not add eToro to Open Banking / AIS aggregators.</li>
        </ul>
      </details>
    </>
  );
}

export function OpsEtoroConnectPlatformPanel({
  hideChrome = false,
}: {
  hideChrome?: boolean;
} = {}) {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_ETORO_CONNECT_QUERY_KEY,
    queryFn: fetchOpsEtoroConnectQuery,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const report = data?.report ?? null;

  return (
    <>
      {hideChrome ? null : (
        <OpsPageHeader
          title="eToro"
          description="Read-key connect radar. Env gate only. Captains connect on Accounts → Depot. Not Open Banking."
          backHref="/ops"
          actions={
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={
                isFetching ? "Refreshing…" : "Refresh eToro connect status"
              }
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          }
        />
      )}

      {isLoading && !hideChrome ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading eToro connect status…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error && !hideChrome ? (
        <OpsErrorCard
          title="Could not load eToro connect status"
          message={error.message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {!isLoading && !error ? (
        <OpsLiveConnectPolicyCard
          family="broker"
          renderRowExtra={(row) => {
            if (row.id !== "etoro") return null;
            if (!report) {
              return (
                <p className="text-sm text-[var(--ops-muted)]">
                  eToro connect posture not reported for this deployment.
                </p>
              );
            }
            return <EtoroBrokerFacts report={report} />;
          }}
        />
      ) : null}
    </>
  );
}

"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useLocale } from "next-intl";
import type { ReactNode } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsPlatformRuntimeSettingsPanel } from "@/components/ops/platform-runtime-settings-panel";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  fetchOpsBtcWatchQuery,
  OPS_BTC_WATCH_QUERY_KEY,
} from "@/lib/ops/btc-watch-query-shared";
import {
  formatOpsEuNumber,
  formatOpsEuropeanWhen,
  formatOpsStaffAgo,
  type OpsBtcIndexerCopy,
  opsBtcBucketHint,
  opsBtcBucketLabel,
  opsBtcCaptainUrlValue,
  opsBtcFindingCopy,
  opsBtcIndexerCopy,
  opsBtcWatchPageStatus,
  opsStaffLocale,
} from "@/lib/ops/ops-btc-indexer-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";
import {
  parseXbtIndexerProbe,
  type XbtIndexerProbe,
  xbtIndexerHopLine,
  xbtIndexerProbeSummary,
} from "@/lib/ops/ops-xbt-indexer-probe-shared";
import {
  buildOpsBtcWatchTips,
  type OpsBtcWatchPlatformSummary,
} from "@/lib/ops/platform-health-shared";
import { cn } from "@/lib/utils";

const OPS_TEXT_LINK =
  "captain-focus-ring rounded-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline";

function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <dt className="text-sm text-[var(--ops-muted)]">{label}</dt>
      <dd className="text-sm text-[var(--ops-fg)] sm:text-right">{children}</dd>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-[var(--ops-muted)]">{label}</p>
      <p className="mt-1 font-mono text-base tabular-nums text-[var(--ops-fg)]">
        {formatOpsEuNumber(value)}
      </p>
    </div>
  );
}

function QueueRow({
  label,
  value,
  note,
}: {
  label: string;
  value: number;
  note: string;
}) {
  return (
    <div className="border-t border-[var(--ops-border)] py-3">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium text-[var(--ops-fg)]">{label}</p>
        <p className="font-mono text-sm tabular-nums text-[var(--ops-fg)]">
          {formatOpsEuNumber(value)}
        </p>
      </div>
      <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
        {note}
      </p>
    </div>
  );
}

function ChainProbe({
  label,
  probed,
  ok,
  host,
  tipHeight,
  tipTime,
  copy,
}: {
  label: string;
  probed: boolean;
  ok: boolean;
  host: string;
  tipHeight: number | null;
  tipTime: string | null;
  copy: OpsBtcIndexerCopy;
}) {
  const when = tipTime ? formatOpsEuropeanWhen(tipTime) : null;
  return (
    <FactRow label={label}>
      <span className="inline-flex flex-wrap items-center gap-2 sm:justify-end">
        <StatusPill
          status={!probed ? "not_probed" : ok ? "ok" : "error"}
          label={
            !probed ? copy.notProbed : ok ? copy.reachable : copy.probeFailed
          }
        />
        <span className="font-mono text-sm">{host}</span>
        {probed && tipHeight != null ? (
          <span className="font-mono text-sm tabular-nums">
            <span className="text-[var(--ops-muted)]">{label}</span>
            {" · "}
            {copy.tipLabel} {formatOpsEuNumber(tipHeight)}
          </span>
        ) : null}
        {probed && when && tipTime ? (
          <time
            dateTime={tipTime}
            className="font-mono text-sm tabular-nums text-[var(--ops-fg)]"
          >
            <span className="sr-only">{`${label}. ${copy.tipTimeAria}. `}</span>
            {when}
          </time>
        ) : null}
      </span>
    </FactRow>
  );
}

function XbtIndexerCheck({
  btcWatch,
  copy,
}: {
  btcWatch: OpsBtcWatchPlatformSummary;
  copy: OpsBtcIndexerCopy;
}) {
  const locale = opsStaffLocale(useLocale());
  const check = useMutation({
    mutationFn: async () => {
      const body = await captainFetchJson<{ probe?: unknown }>(
        "/api/ops/btc-watch/xbt-probe",
        { method: "POST" },
      );
      const probe = parseXbtIndexerProbe(body.probe);
      if (!probe) throw new Error("empty");
      return probe;
    },
  });
  const result: XbtIndexerProbe | null = check.data ?? null;
  const failed = check.isError
    ? check.error instanceof CaptainFetchError
      ? check.error.message
      : copy.checkXbtFailed
    : null;
  const tipWhen = btcWatch.xbtEsploraTipTime
    ? formatOpsEuropeanWhen(btcWatch.xbtEsploraTipTime)
    : null;
  const primarySkipped = result?.hops.some(
    (hop) => hop.host === btcWatch.xbtIndexerHost && hop.outcome !== "answered",
  );
  const pill = !btcWatch.syncEnabled
    ? { status: "not_probed" as const, label: copy.notProbed }
    : result
      ? result.ok
        ? { status: "ok" as const, label: copy.answers }
        : { status: "warn" as const, label: copy.probeFailed }
      : btcWatch.xbtEsploraProbeOk
        ? { status: "warn" as const, label: copy.tipOnly }
        : { status: "error" as const, label: copy.probeFailed };
  const shownHost =
    result?.answeringHost && primarySkipped
      ? result.answeringHost
      : btcWatch.xbtIndexerHost;

  return (
    <div className="py-3 first:pt-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <p className="text-sm text-[var(--ops-muted)]">{copy.probeXbt}</p>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <StatusPill status={pill.status} label={pill.label} />
          <span className="font-mono text-sm">{shownHost}</span>
          {btcWatch.syncEnabled && btcWatch.xbtEsploraTipHeight != null ? (
            <span className="font-mono text-sm tabular-nums text-[var(--ops-muted)]">
              {copy.blockHeightOnly}{" "}
              {formatOpsEuNumber(btcWatch.xbtEsploraTipHeight)}
              {tipWhen ? ` · ${tipWhen}` : ""}
            </span>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            className="h-11 sm:h-9"
            disabled={check.isPending}
            aria-busy={check.isPending || undefined}
            onClick={() => check.mutate()}
          >
            {check.isPending ? copy.checkingXbt : copy.checkXbt}
          </Button>
        </div>
      </div>
      {failed ? (
        <p className="mt-2 text-sm text-[var(--ops-muted)]" role="alert">
          {failed}
        </p>
      ) : null}
      {result ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm leading-relaxed text-[var(--ops-fg)]">
            {xbtIndexerProbeSummary(result, locale)}
          </p>
          <ul className="m-0 list-none space-y-1 p-0">
            {result.hops.map((hop) => (
              <li
                key={`${hop.host}-${hop.outcome}`}
                className="font-mono text-sm text-[var(--ops-muted)]"
              >
                {xbtIndexerHopLine(hop, locale)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function IndexerCard({ btcWatch }: { btcWatch: OpsBtcWatchPlatformSummary }) {
  const locale = opsStaffLocale(useLocale());
  const copy = opsBtcIndexerCopy(locale);
  const probed = btcWatch.syncEnabled;

  return (
    <Card className={OPS_CARD_CLASS}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{copy.indexerTitle}</CardTitle>
        <CardDescription>{copy.indexerDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="divide-y divide-[var(--ops-border)]">
          <ChainProbe
            label={copy.probe}
            probed={probed}
            ok={btcWatch.esploraProbeOk}
            host={btcWatch.platformIndexerHost}
            tipHeight={btcWatch.esploraTipHeight}
            tipTime={btcWatch.esploraTipTime ?? null}
            copy={copy}
          />
          <XbtIndexerCheck btcWatch={btcWatch} copy={copy} />
          <FactRow label={copy.sync}>
            <StatusPill
              status={btcWatch.syncEnabled ? "enabled" : "disabled"}
              label={btcWatch.syncEnabled ? copy.on : copy.off}
            />
          </FactRow>
          <FactRow label={copy.encrypt}>
            <StatusPill
              status={
                btcWatch.encryptionConfigured ? "set" : "missing_required"
              }
              label={
                btcWatch.encryptionConfigured
                  ? copy.encryptReady
                  : copy.encryptMissing
              }
            />
          </FactRow>
          <FactRow label={copy.captainUrls}>
            {opsBtcCaptainUrlValue(btcWatch, copy, locale)}
          </FactRow>
        </dl>
      </CardContent>
    </Card>
  );
}

function RadarCard({ btcWatch }: { btcWatch: OpsBtcWatchPlatformSummary }) {
  const locale = opsStaffLocale(useLocale());
  const copy = opsBtcIndexerCopy(locale);
  const buckets = btcWatch.topErrorBuckets ?? [];
  const queue = [
    btcWatch.errorCount > 0
      ? {
          key: "error",
          label: copy.errorRow,
          value: btcWatch.errorCount,
          note: copy.errorNote,
        }
      : null,
    (btcWatch.partialCount ?? 0) > 0
      ? {
          key: "partial",
          label: copy.partialRow,
          value: btcWatch.partialCount,
          note: copy.partialNote,
        }
      : null,
    (btcWatch.staleActiveCount ?? 0) > 0
      ? {
          key: "stale",
          label: copy.staleRow,
          value: btcWatch.staleActiveCount,
          note: copy.staleNote,
        }
      : null,
    (btcWatch.neverSuccessCount ?? 0) > 0
      ? {
          key: "never",
          label: copy.neverRow,
          value: btcWatch.neverSuccessCount,
          note: copy.neverNote,
        }
      : null,
    (btcWatch.leaseInFlightCount ?? 0) > 0
      ? {
          key: "flight",
          label: copy.inflightRow,
          value: btcWatch.leaseInFlightCount,
          note: copy.inflightNote,
        }
      : null,
    btcWatch.disconnectedCount > 0
      ? {
          key: "off",
          label: copy.disconnectedRow,
          value: btcWatch.disconnectedCount,
          note: copy.disconnectedNote,
        }
      : null,
  ].filter((row) => row != null);

  return (
    <Card className={OPS_CARD_CLASS}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{copy.radarTitle}</CardTitle>
        <CardDescription>{copy.radarDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-3">
          <Count label={copy.connections} value={btcWatch.connectionCount} />
          <Count label={copy.active} value={btcWatch.activeCount} />
          <Count label={copy.users} value={btcWatch.userCount} />
        </div>
        <div className="border-t border-[var(--ops-border)] pt-3">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm text-[var(--ops-muted)]">
              {copy.lastSuccess}
            </p>
            <p className="text-sm font-medium text-[var(--ops-fg)]">
              {btcWatch.lastSuccessAt
                ? formatOpsStaffAgo(btcWatch.lastSuccessAt, locale)
                : btcWatch.connectionCount === 0
                  ? copy.noConnectionsYet
                  : copy.never}
            </p>
          </div>
          {btcWatch.lastSuccessAt ? (
            <p className="mt-0.5 text-right font-mono text-sm tabular-nums text-[var(--ops-muted)]">
              <time dateTime={btcWatch.lastSuccessAt}>
                <span className="sr-only">{`${copy.lastSuccess}. `}</span>
                {formatOpsEuropeanWhen(btcWatch.lastSuccessAt)}
              </time>
            </p>
          ) : btcWatch.connectionCount > 0 ? (
            <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
              {copy.neverDetail}
            </p>
          ) : null}
        </div>
        {queue.length > 0 ? (
          <div>
            {queue.map((row) => (
              <QueueRow
                key={row.key}
                label={row.label}
                value={row.value}
                note={row.note}
              />
            ))}
          </div>
        ) : null}
        {buckets.length > 0 ? (
          <div>
            <p className="text-sm font-medium text-[var(--ops-fg)]">
              {copy.causes}
            </p>
            <ul className="m-0 mt-1 list-none divide-y divide-[var(--ops-border)] p-0">
              {buckets.map((row) => (
                <li key={row.label} className="py-3">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-sm text-[var(--ops-fg)]">
                      {opsBtcBucketLabel(row.label, locale)}
                    </p>
                    <p className="font-mono text-sm tabular-nums">
                      {formatOpsEuNumber(row.count)}
                    </p>
                  </div>
                  <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
                    {opsBtcBucketHint(row.label, locale)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function BtcStatus({ btcWatch }: { btcWatch: OpsBtcWatchPlatformSummary }) {
  const locale = opsStaffLocale(useLocale());
  const copy = opsBtcIndexerCopy(locale);
  const findings = buildOpsBtcWatchTips(btcWatch).filter(
    (tip) => tip.severity !== "info",
  );
  const status = opsBtcWatchPageStatus(btcWatch);
  const quiet = findings.length === 0;
  const syncOffQuiet = quiet && !btcWatch.syncEnabled;
  return (
    <section
      aria-label="BTC indexer status"
      className={cn(
        "rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
        status === "ok" && "border-[var(--ops-border)]",
        status === "warn" && "border-amber-500/35 dark:border-amber-500/30",
        status === "error" && "border-red-500/35 dark:border-red-500/30",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusPill
          status={syncOffQuiet ? "disabled" : status}
          label={
            syncOffQuiet
              ? copy.off
              : status === "ok"
                ? copy.pillOk
                : status === "error"
                  ? copy.pillError
                  : copy.pillWarn
          }
        />
        {quiet ? (
          <p className="text-sm text-[var(--ops-muted)]">
            {syncOffQuiet ? copy.syncOffNote : copy.noAction}
          </p>
        ) : null}
      </div>
      {findings.length > 0 ? (
        <ul className="m-0 mt-3 list-none divide-y divide-[var(--ops-border)] border-t border-[var(--ops-border)] p-0">
          {findings.map((tip) => {
            const text = opsBtcFindingCopy(tip, btcWatch, locale);
            return (
              <li key={tip.id} className="py-3 last:pb-0">
                <p className="text-sm font-medium text-[var(--ops-fg)]">
                  {text.title}
                </p>
                <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
                  {text.detail}
                </p>
              </li>
            );
          })}
        </ul>
      ) : null}
      {!btcWatch.syncEnabled && !quiet ? (
        <p className="mt-3 border-t border-[var(--ops-border)] pt-3 text-sm text-[var(--ops-muted)]">
          {copy.syncOffNote}
        </p>
      ) : null}
    </section>
  );
}

/**
 * Bitcoin watch-only platform posture.
 * Metadata only — the same radar as the Cockpit tile, without zpubs.
 */
export function OpsBtcWatchPlatformPanel() {
  const locale = opsStaffLocale(useLocale());
  const copy = opsBtcIndexerCopy(locale);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_BTC_WATCH_QUERY_KEY,
    queryFn: fetchOpsBtcWatchQuery,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const btcWatch = data?.report ?? null;

  return (
    <>
      <OpsPageHeader
        title="BTC Indexer"
        description={copy.headerDescription}
        backHref="/ops"
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={isFetching}
            aria-label={isFetching ? copy.refreshing : copy.refresh}
            onClick={() => void refetch()}
          >
            <RefreshCw
              className={cn("size-3.5", isFetching && "ops-spin")}
              aria-hidden
            />
            {copy.refresh}
          </Button>
        }
      />

      {isLoading ? (
        <div className="mb-4 space-y-4" role="status" aria-busy="true">
          <span className="sr-only">{copy.loading}</span>
          <Skeleton className="h-16 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error ? (
        <div className="mb-4">
          <OpsErrorCard
            title={copy.loadErrorTitle}
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        </div>
      ) : null}

      <div className="space-y-4">
        {!isLoading && !error && !btcWatch ? (
          <Card className={OPS_CARD_CLASS}>
            <CardContent className="py-8 text-sm text-[var(--ops-muted)]">
              {copy.empty}
            </CardContent>
          </Card>
        ) : null}

        {btcWatch ? <BtcStatus btcWatch={btcWatch} /> : null}
        {btcWatch ? <IndexerCard btcWatch={btcWatch} /> : null}
        {isLoading ? null : (
          <OpsPlatformRuntimeSettingsPanel section="btcWatch" />
        )}
        {btcWatch ? <RadarCard btcWatch={btcWatch} /> : null}
        {btcWatch ? (
          <details className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3">
            <summary className="captain-focus-ring cursor-pointer rounded-sm text-sm font-medium text-[var(--ops-fg)]">
              {copy.failoverTitle}
            </summary>
            <ul className="mt-2.5 list-disc space-y-2 pl-4 text-sm leading-relaxed text-[var(--ops-muted)]">
              {copy.failover.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {btcWatch ? (
          <p className="text-sm text-[var(--ops-muted)]">
            {copy.cron}
            <span aria-hidden> · </span>
            <Link href="/ops#jobs" className={OPS_TEXT_LINK}>
              Jobs
            </Link>
            <span aria-hidden> · </span>
            <Link
              href="/ops/audit?action=cron.btc_watch_sync"
              className={cn(OPS_TEXT_LINK, "font-mono")}
            >
              cron.btc_watch_sync
            </Link>
            <span aria-hidden> · </span>
            <Link href="/ops/market-data" className={OPS_TEXT_LINK}>
              {copy.marketData}
            </Link>
            <span aria-hidden> · </span>
            <Link href="/ops/infra?tab=bitcoin" className={OPS_TEXT_LINK}>
              {copy.paymentInfra}
            </Link>
          </p>
        ) : null}
      </div>
    </>
  );
}

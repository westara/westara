"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";

import { HoldingLogoOpsCard } from "@/components/ops/holding-logo-ops-card";
import {
  MERCHANT_LOGOS_OPS_QUERY_KEY,
  MerchantLogoQueue,
} from "@/components/ops/merchant-logos-ops-queue";
import { MerchantLogoSeeds } from "@/components/ops/merchant-logos-ops-seeds";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { MerchantLogoQueueRow } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import type { MerchantLogoOpsReport } from "@/lib/ops/merchant-logo-ops-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsNumber, formatOpsRelative } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

type LogosResponse = {
  report: MerchantLogoOpsReport;
  queue?: MerchantLogoQueueRow[];
};

function CountRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[var(--ops-muted)]">{label}</span>
      <span className="font-mono text-sm tabular-nums">{value}</span>
    </div>
  );
}

export function MerchantLogosOpsPanel() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: MERCHANT_LOGOS_OPS_QUERY_KEY,
    queryFn: () => fetchOpsJson<LogosResponse>("/api/ops/merchant-logos"),
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const report = data?.report;
  const queue = data?.queue ?? [];

  return (
    <div className="space-y-5">
      <OpsPageHeader
        title="Merchant marks"
        description="Logo.dev keys, suggested shops by language, and pin queue. Pinning stores the mark first; category lock is next."
        backHref="/ops"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ops/budget/brands"
              className="captain-focus-ring inline-flex h-8 items-center rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 text-xs font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
            >
              Category locks →
            </Link>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={
                isFetching ? "Refreshing…" : "Refresh Logo.dev posture"
              }
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        }
      />

      <HoldingLogoOpsCard />

      {isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading Logo.dev posture…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-36 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error ? (
        <OpsErrorCard
          title="Could not load Logo.dev posture"
          message={error.message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {report ? (
        <>
          <section
            aria-label="Logo.dev status"
            className={cn(
              "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
              report.status === "ok" && "border-[var(--ops-border)]",
              report.status === "warn" &&
                "border-amber-500/35 dark:border-amber-500/30",
              report.status === "error" &&
                "border-red-500/35 dark:border-red-500/30",
            )}
          >
            <HealthStatusPill status={report.status} detail={report.detail} />
            <p className="text-sm text-[var(--ops-muted)]">{report.detail}</p>
          </section>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Keys</CardTitle>
                <CardDescription>
                  Image secret and Transaction beta key. Values stay in env.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <StatusPill
                  status={report.secretConfigured ? "set" : "missing_required"}
                  label={
                    report.secretConfigured ? "Image set" : "Image missing"
                  }
                />
                <StatusPill
                  status={
                    report.transactionConfigured ? "set" : "missing_required"
                  }
                  label={
                    report.transactionConfigured
                      ? "Transaction set"
                      : "Transaction missing"
                  }
                />
              </CardContent>
            </Card>

            <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Cache</CardTitle>
                <CardDescription>
                  Ready marks versus domains Logo.dev does not have
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {report.cacheAvailable ? (
                  <>
                    <CountRow
                      label="Ready"
                      value={formatOpsNumber(report.readyCount)}
                    />
                    <CountRow
                      label="Missing"
                      value={formatOpsNumber(report.missingCount)}
                    />
                    <CountRow
                      label="Other"
                      value={formatOpsNumber(report.otherCount)}
                    />
                  </>
                ) : (
                  <p className="text-[var(--ops-muted)]">Cache unread</p>
                )}
              </CardContent>
            </Card>

            <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Last fetch</CardTitle>
                <CardDescription>
                  Newest cache row. Bookings keep the category icon until a
                  domain is fetched.
                </CardDescription>
              </CardHeader>
              <CardContent className="text-sm">
                <span className="font-mono tabular-nums">
                  {report.cacheAvailable
                    ? formatOpsRelative(report.lastFetchedAt)
                    : "—"}
                </span>
              </CardContent>
            </Card>
            <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Logo.dev today (UTC)</CardTitle>
                <CardDescription>
                  Calls against the daily cap. A pause holds every instance.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {(report.usage ?? []).length === 0 ? (
                  <span>—</span>
                ) : (
                  (report.usage ?? []).map((row) => (
                    <div key={row.kind} className="flex justify-between gap-2">
                      <span className="capitalize">{row.kind}</span>
                      <span className="font-mono tabular-nums">
                        {row.count} / {row.cap}
                        {row.blockedUntil
                          ? ` · paused ${formatOpsRelative(row.blockedUntil)}`
                          : ""}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <MerchantLogoSeeds />
          <MerchantLogoQueue rows={queue} />
        </>
      ) : null}
    </div>
  );
}

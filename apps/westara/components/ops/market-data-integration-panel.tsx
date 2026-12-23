"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, Radar, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  MarketDataProbeResults,
  MarketDataProviderRow,
} from "@/components/ops/market-data-integration-parts";
import {
  MarketDataCausesCard,
  MarketDataCronCard,
  MarketDataDecisionStrip,
  MarketDataTipsCard,
} from "@/components/ops/market-data-ops-parts";
import { MarketDataXbtCard } from "@/components/ops/market-data-xbt-card";
import {
  OpsConfirmSheet,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  fetchOpsMarketDataIntegrationQuery,
  OPS_MARKET_DATA_INTEGRATION_QUERY_KEY,
} from "@/lib/ops/market-data-integration-query-shared";
import { opsFundamentalsReadinessDetail } from "@/lib/ops/market-data-integration-shared";
import type { OpsMarketDataProbeReport } from "@/lib/ops/market-data-provider-probe-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

export function OpsMarketDataIntegrationPanel() {
  const [probeReport, setProbeReport] =
    useState<OpsMarketDataProbeReport | null>(null);
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_MARKET_DATA_INTEGRATION_QUERY_KEY,
    queryFn: fetchOpsMarketDataIntegrationQuery,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: false,
  });

  const probeMutation = useMutation({
    mutationFn: async () => {
      const body = await captainFetchJson<{
        report?: OpsMarketDataProbeReport;
      }>("/api/ops/market-data-integration/probe", { method: "POST" });
      if (!body.report) {
        throw new Error("Provider probe returned no report");
      }
      return body.report;
    },
    onSuccess: (report) => {
      setProbeReport(report);
      void refetch();
      if (
        report.summary.stocksPathHealthy &&
        report.summary.bitcoinPathHealthy
      ) {
        toast.success("Provider probe complete — stocks and BTC paths OK");
      } else if (
        report.summary.stocksPathHealthy ||
        report.summary.bitcoinPathHealthy
      ) {
        toast.warning("Provider probe complete — partial path health");
      } else {
        toast.error("Provider probe complete — no healthy quote path");
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Provider probe failed");
    },
  });

  const purgeStubsMutation = useMutation({
    mutationFn: async () => {
      return captainFetchJson<{
        deleted?: number;
        message?: string;
      }>("/api/ops/market-data-integration/purge-e2e-stubs", {
        method: "POST",
      });
    },
    onSuccess: (body) => {
      toast.success(body?.message ?? "E2E stubs purged");
      void refetch();
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not purge e2e stubs",
      );
    },
  });

  const report = data?.report;
  const probing = probeMutation.isPending;

  return (
    <div className="space-y-5">
      <OpsPageHeader
        title="Market data"
        description="Who served last marks, cron skip vs run, and the next tweak. Keys stay in Vercel."
        backHref="/ops"
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={isFetching}
            aria-label={isFetching ? "Refreshing…" : "Refresh market data"}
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

      {isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading market data…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error ? (
        <OpsErrorCard
          title="Could not load market data status"
          message={error.message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {report ? (
        <>
          <MarketDataDecisionStrip report={report} />

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Quote providers</CardTitle>
                <CardDescription>
                  Configured in Vercel · who actually wrote last marks:{" "}
                  {report.servedBy ?? "—"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="grid gap-2">
                  {report.providers.map((p) => (
                    <MarketDataProviderRow
                      key={p.envVar}
                      provider={p}
                      stocksReady={report.stocksReady}
                    />
                  ))}
                </div>
                <p className="text-xs text-[var(--ops-muted)]">
                  Quotes: {report.stocksChain.join(" → ")}
                </p>
              </CardContent>
            </Card>
            <MarketDataCronCard report={report} />
          </div>

          <MarketDataXbtCard status={report.xbt} />

          <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Live provider probe</CardTitle>
              <CardDescription>
                Hits Yahoo / Polygon / Finnhub / Alpha Vantage / CoinGecko
                independently — 4 / minute, no secrets
              </CardDescription>
              <CardAction className="self-center">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={probing}
                  aria-busy={probing || undefined}
                  onClick={() => probeMutation.mutate()}
                >
                  <Radar
                    className={
                      probing
                        ? "size-3.5 animate-pulse motion-reduce:animate-none"
                        : "size-3.5"
                    }
                    aria-hidden
                  />
                  {probing ? "Probing…" : "Probe providers"}
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-3">
              {probeMutation.isError ? (
                <OpsErrorCard
                  title="Provider probe failed"
                  message={
                    probeMutation.error instanceof Error
                      ? probeMutation.error.message
                      : "Probe failed"
                  }
                />
              ) : null}
              {probeReport ? (
                <MarketDataProbeResults report={probeReport} />
              ) : probeMutation.isError ? null : (
                <p className="text-sm text-[var(--ops-muted)]" role="status">
                  No probe this session. Probe after rotating Vercel keys, or
                  when marks look wrong.
                </p>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <MarketDataCausesCard
              report={report}
              onPurge={() => setPurgeConfirmOpen(true)}
              purging={purgeStubsMutation.isPending}
            />
            <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Fundamentals</CardTitle>
                <CardDescription>
                  Thin Fleet position strip — not required for marks
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-[var(--ops-muted)]">
                  {opsFundamentalsReadinessDetail(
                    report.fundamentalsReady,
                    report.roicConfigured,
                    report.finnhubConfigured,
                  )}
                </p>
                {report.fundamentalProviders.map((p) => (
                  <MarketDataProviderRow
                    key={`fund-${p.envVar}-${p.label}`}
                    provider={p}
                    stocksReady={report.stocksReady}
                  />
                ))}
              </CardContent>
            </Card>
          </div>

          <MarketDataTipsCard tips={report.tips} />

          <p className="text-xs text-[var(--ops-muted)]">
            Keys stay in Vercel. Generated {formatOpsWhen(report.generatedAt)}.
            Watch-only zpub is under BTC.
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm">
            {report.consoleLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="captain-focus-ring inline-flex items-center gap-1 text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
              >
                {link.label}
                <ExternalLink className="size-3" aria-hidden />
              </Link>
            ))}
          </div>
        </>
      ) : null}

      <OpsConfirmSheet
        open={purgeConfirmOpen}
        onOpenChange={setPurgeConfirmOpen}
        title="Purge E2E stubs"
        description="Removes Playwright fixture rows from the global price cache. Live vendor marks are not touched."
        confirmLabel="Purge stubs"
        busy={purgeStubsMutation.isPending}
        onConfirm={() => {
          purgeStubsMutation.mutate();
          setPurgeConfirmOpen(false);
        }}
        summary={
          <OpsSheetSummary>
            Delete {report?.cache.testStubCount ?? 0} e2e_stub price_cache row
            {(report?.cache.testStubCount ?? 0) === 1 ? "" : "s"}
          </OpsSheetSummary>
        }
      />
    </div>
  );
}

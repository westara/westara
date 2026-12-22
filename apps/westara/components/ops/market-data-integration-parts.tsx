"use client";

import { ExternalLink } from "lucide-react";
import { HoldingLogo } from "@/components/captain/holdings/holding-logo";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { formatEur } from "@/lib/captain/core/formatters";
import type { OpsMarketDataProviderFlag } from "@/lib/ops/market-data-integration-shared";
import {
  opsMarketDataProviderStatusLabel,
  opsMarketDataProviderTierLabel,
} from "@/lib/ops/market-data-integration-shared";
import type {
  OpsMarketDataProbeReport,
  OpsMarketDataProbeResult,
  OpsMarketDataProbeStatus,
} from "@/lib/ops/market-data-provider-probe-shared";
import { opsMarketDataProbeStatusLabel } from "@/lib/ops/market-data-provider-probe-shared";
import { opsProbePillKey } from "@/lib/ops/ops-status-tone";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

export function marketDataStatusBadge(
  ok: boolean,
  okLabel = "OK",
  failLabel = "Missing",
  required = false,
) {
  return (
    <StatusPill
      status={ok ? "ok" : required ? "failed" : "optional_missing"}
      label={ok ? okLabel : failLabel}
    />
  );
}

function probeStatusBadge(status: OpsMarketDataProbeStatus) {
  return (
    <StatusPill
      status={opsProbePillKey(status)}
      label={opsMarketDataProbeStatusLabel(status)}
    />
  );
}

function formatProbePrice(row: OpsMarketDataProbeResult): string {
  if (row.priceEur == null) return "—";
  return formatEur(row.priceEur, true);
}

export function MarketDataProbeResults({
  report,
}: {
  report: OpsMarketDataProbeReport;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {marketDataStatusBadge(
          report.summary.stocksPathHealthy,
          "Stocks path OK",
          "Stocks path down",
          true,
        )}
        {marketDataStatusBadge(
          report.summary.bitcoinPathHealthy,
          "BTC path OK",
          "BTC path down",
          true,
        )}
        <OpsMetricChip className="font-mono text-[10px]">
          {report.summary.ok} ok · {report.summary.failed} failed ·{" "}
          {report.summary.skipped} skipped
          {report.summary.rateLimited > 0
            ? ` · ${report.summary.rateLimited} limited`
            : ""}
        </OpsMetricChip>
      </div>
      <div className="divide-y divide-border/50 rounded-lg border border-border/60">
        {report.results.map((row) => (
          <div
            key={row.provider}
            className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-medium text-[var(--ops-fg)]">
                  {row.label}
                </p>
                {probeStatusBadge(row.status)}
                {row.symbol ? (
                  <span className="inline-flex items-center gap-1.5">
                    <HoldingLogo
                      holding={{
                        symbol: row.symbol,
                        assetClass:
                          row.symbol.trim().toUpperCase() === "BTC"
                            ? "bitcoin"
                            : null,
                      }}
                    />
                    <span className="font-mono text-xs text-[var(--ops-muted)]">
                      {row.symbol}
                    </span>
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-[var(--ops-muted)]">
                {row.detail ??
                  (row.status === "ok"
                    ? row.source
                      ? `source ${row.source}`
                      : "Quote returned"
                    : "—")}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs tabular-nums text-[var(--ops-muted)]">
              <span className="font-medium text-[var(--ops-fg)]">
                {formatProbePrice(row)}
              </span>
              <span>{row.latencyMs} ms</span>
            </div>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-[var(--ops-muted)]">
        Probe at {formatOpsWhen(report.generatedAt)} · prices are live marks
        only — no API keys in the response
      </p>
    </div>
  );
}

export function MarketDataProviderRow({
  provider,
  stocksReady,
}: {
  provider: OpsMarketDataProviderFlag;
  stocksReady: boolean;
}) {
  const status = opsMarketDataProviderStatusLabel(provider);
  const needsAttention =
    !status.ok &&
    status.label === "missing" &&
    (provider.tier === "primary" || !stocksReady);

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-lg border px-3 py-2.5 sm:flex-row sm:items-start sm:justify-between",
        needsAttention
          ? "border-amber-500/35 bg-amber-500/5"
          : "border-border/60",
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="font-medium text-[var(--ops-fg)]">{provider.label}</p>
          <OpsMetricChip className="text-[10px] font-normal">
            {opsMarketDataProviderTierLabel(provider.tier)}
          </OpsMetricChip>
        </div>
        <p className="font-mono text-[10px] text-[var(--ops-muted)]">
          {provider.envVar}
        </p>
        <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
          {provider.role}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {marketDataStatusBadge(status.ok, "set", status.label, needsAttention)}
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-xs"
          render={
            <a
              href={provider.dashboardUrl}
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          {provider.configured ? "Manage key" : "Get key"}
          <ExternalLink className="size-3" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

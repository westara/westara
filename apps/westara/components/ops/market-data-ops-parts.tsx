"use client";

import Link from "next/link";

import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  OpsMarketDataCronRun,
  OpsMarketDataIntegrationReport,
  OpsMarketDataTip,
} from "@/lib/ops/market-data-integration-shared";
import {
  marketDataReadinessStatus,
  opsMarketDataReadinessLabel,
  pickMarketDataNextAction,
} from "@/lib/ops/market-data-integration-shared";
import { formatOpsRelative, formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

export function MarketDataDecisionStrip({
  report,
}: {
  report: OpsMarketDataIntegrationReport;
}) {
  const next = pickMarketDataNextAction(report.tips);
  const status = marketDataReadinessStatus(report.readiness);
  return (
    <section className="rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-5 py-3 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusPill
          status={
            status === "ok" ? "live" : status === "warn" ? "partial" : "error"
          }
          label={opsMarketDataReadinessLabel(report.readiness)}
        />
        <p className="min-w-0 text-sm text-[var(--ops-fg-muted)]">
          {report.newestMarkAgeMinutes != null
            ? `Marks ${report.newestMarkAgeMinutes}m`
            : "No live marks"}
          {report.cache.totalSymbols > 0
            ? ` · ${report.cache.freshCount}/${report.cache.totalSymbols} fresh`
            : null}
          {report.servedBy ? ` · served by ${report.servedBy}` : null}
          {report.priceCacheStaleForHealth ? " · health stale" : null}
        </p>
      </div>
      <p className="mt-1.5 text-sm">
        {next ? (
          <>
            <span className="text-[var(--ops-muted)]">Next · </span>
            {next.title}
          </>
        ) : (
          <span className="text-[var(--ops-muted)]">Quiet — no action</span>
        )}
      </p>
    </section>
  );
}

export function MarketDataCronCard({
  report,
}: {
  report: OpsMarketDataIntegrationReport;
}) {
  const w = report.marketWindow;
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Price cron</CardTitle>
        <CardDescription>
          {w.timeZone} {w.hourStart}:00–{w.hourEnd}:00 · off-hours skip if marks
          &lt; {w.offHoursMaxAgeMinutes}m · 1 shard / 15 min
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--ops-fg-muted)]">Market now</span>
          <span className="text-xs">
            {report.marketActiveNow ? "Active" : "Off-hours"}
          </span>
        </div>
        <p className="text-xs text-[var(--ops-muted)]">
          Last:{" "}
          {report.lastPriceCron
            ? `${formatOpsRelative(report.lastPriceCron.at)} · ${report.lastPriceCron.detail}`
            : "none recorded"}
        </p>
        <MarketDataCronHistory runs={report.recentPriceCrons} />
        <Link
          href="/ops#jobs"
          className="captain-focus-ring text-sm font-medium underline-offset-2 hover:underline"
        >
          Cockpit jobs
        </Link>
        <Link
          href="/ops/neon"
          className="captain-focus-ring ml-3 text-sm font-medium underline-offset-2 hover:underline"
        >
          Database cost
        </Link>
      </CardContent>
    </Card>
  );
}

function MarketDataCronHistory({ runs }: { runs: OpsMarketDataCronRun[] }) {
  if (runs.length === 0) {
    return (
      <p className="text-xs text-[var(--ops-muted)]">No cron history yet.</p>
    );
  }
  return (
    <ol className="space-y-1.5">
      {runs.slice(0, 8).map((run) => (
        <li
          key={`${run.at}-${run.shard ?? "x"}`}
          className="flex items-baseline justify-between gap-2 text-xs"
        >
          <span className="min-w-0 truncate text-[var(--ops-muted)]">
            {formatOpsWhen(run.at)}
            {run.shard != null && run.shards != null
              ? ` · shard ${run.shard}/${run.shards}`
              : ""}
          </span>
          <StatusPill
            status={
              run.ok === false ? "failed" : run.skipped ? "skipped" : "idle"
            }
            label={run.ok === false ? "Failed" : run.skipped ? "Skip" : "Run"}
          />
        </li>
      ))}
    </ol>
  );
}

export function MarketDataCausesCard({
  report,
  onPurge,
  purging,
}: {
  report: OpsMarketDataIntegrationReport;
  onPurge: () => void;
  purging: boolean;
}) {
  const stubs = report.cache.testStubCount ?? 0;
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Why marks go stale</CardTitle>
        <CardDescription>
          Cron, stubs, and Yahoo-only coverage — not captain BYOK
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-xs text-[var(--ops-muted)]">
          One shard every 30 minutes by day (04–20 UTC), every 3 hours at night.
          Off-hours skips when the newest mark is under{" "}
          {report.marketWindow.offHoursMaxAgeMinutes}m so Neon can sleep. Skip
          still reads price_cache.
        </p>
        {report.cacheSources.length > 0 ? (
          <p className="text-xs text-[var(--ops-muted)]">
            Cache mix:{" "}
            {report.cacheSources
              .map((row) => `${row.source}×${row.count}`)
              .join(" · ")}
          </p>
        ) : (
          <p className="text-xs text-[var(--ops-muted)]">
            No price_cache rows.
          </p>
        )}
        {stubs > 0 ? (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-500/30 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--ops-muted)]">
              <StatusPill status="warn" label="Stubs" />
              {stubs} E2E stub row{stubs === 1 ? "" : "s"} in global cache
            </p>
            <Button
              size="sm"
              variant="outline"
              className="h-8 shrink-0 text-xs"
              disabled={purging}
              onClick={onPurge}
            >
              {purging ? "Purging…" : "Purge stubs"}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function MarketDataTipsCard({ tips }: { tips: OpsMarketDataTip[] }) {
  if (tips.length === 0) return null;
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Next actions</CardTitle>
        <CardDescription>Action and warn first</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {tips.slice(0, 5).map((tip) => (
          <div
            key={tip.id}
            className={cn(
              "rounded-lg border px-3 py-2.5",
              tip.severity === "action"
                ? "border-amber-500/40"
                : tip.severity === "warn"
                  ? "border-amber-500/25"
                  : "border-[var(--ops-border)]",
            )}
          >
            <p className="text-sm font-medium tracking-tight">{tip.title}</p>
            <p className="mt-0.5 text-sm text-[var(--ops-fg-muted)]">
              {tip.detail}
            </p>
            {tip.href && tip.id !== "e2e-stubs" ? (
              <a
                href={tip.href}
                target={tip.href.startsWith("/") ? undefined : "_blank"}
                rel="noopener noreferrer"
                className="captain-focus-ring mt-1 inline-block text-sm font-medium underline-offset-2 hover:underline"
              >
                {tip.cta ?? "Open"}
              </a>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

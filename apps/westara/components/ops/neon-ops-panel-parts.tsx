"use client";

import { useMemo, useState } from "react";
import { OpsDayBars, OpsShareBar } from "@/components/ops/ops-bar-chart";
import {
  OpsConfirmSheet,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsSelect } from "@/components/ops/ops-select";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { neonPublicTransferAllowanceGb } from "@/lib/ops/neon-cost-snapshot-shared";
import {
  avgCuWhileRunning,
  formatNeonBytes,
  formatNeonCuRange,
  formatNeonEndpointState,
  formatNeonHistoryWindow,
  formatNeonSuspendLabel,
  isNeonScaleToZeroEnabled,
  type NeonOpsEndpointState,
  type NeonOpsEndpointView,
  type NeonOpsInventory,
  neonCuSelectOptions,
  neonSuspendTimeoutForApply,
  primaryReadWriteEndpoint,
} from "@/lib/ops/neon-inventory-shared";
import type {
  NeonOpsCostMixUsd,
  NeonOpsPostureReport,
  NeonOpsWakeMap,
} from "@/lib/ops/neon-ops-shared";
import { NEON_WAKE_CRONS } from "@/lib/ops/neon-wake-sources-shared";
import type { OpsStatusKey } from "@/lib/ops/ops-status-tone";
import { formatOpsRelative, formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";
import { cn } from "@/lib/utils";

export function usd(n: number): string {
  return `$${n.toFixed(2)}`;
}

function ExternalOpsLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="captain-focus-ring inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
    >
      {children}
      <span aria-hidden className="text-[var(--ops-muted)]">
        ↗
      </span>
    </a>
  );
}

export function NeonDecisionStrip({
  report,
}: {
  report: NeonOpsPostureReport;
}) {
  const runtimeProbed = report.runtimeProbed && report.health != null;
  const status = runtimeProbed ? report.status : "ok";
  const tips = report.tips.slice(0, 5);
  return (
    <section
      aria-label="Database status"
      className={cn(
        "rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
        status === "ok" && "border-[var(--ops-border)]",
        status === "warn" && "border-amber-500/35 dark:border-amber-500/30",
        status === "error" && "border-red-500/35 dark:border-red-500/30",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <HealthStatusPill
          status={status}
          detail={runtimeProbed ? report.detail : "Not probed"}
        />
        {runtimeProbed && tips.length === 0 ? (
          <p className="text-sm text-[var(--ops-muted)]">No action</p>
        ) : null}
        {!runtimeProbed ? (
          <p className="min-w-0 text-sm text-[var(--ops-fg)]">
            Ping database to confirm reachability
          </p>
        ) : null}
      </div>
      {tips.length > 0 ? (
        <ul className="m-0 mt-3 list-none divide-y divide-[var(--ops-border)] border-t border-[var(--ops-border)] p-0">
          {tips.map((tip) => (
            <li key={tip.id} className="py-3 last:pb-0">
              <p className="text-sm font-medium text-[var(--ops-fg)]">
                {tip.title}
              </p>
              <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
                {tip.detail}
              </p>
              {tip.href ? (
                <a
                  href={tip.href}
                  target={tip.href.startsWith("/") ? undefined : "_blank"}
                  rel="noopener noreferrer"
                  className="captain-focus-ring mt-1 inline-flex min-h-9 items-center text-sm font-medium underline-offset-2 hover:underline"
                >
                  {tip.cta ?? "Open"}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function NeonRuntimeCard({
  report,
  onPing,
  pinging,
}: {
  report: NeonOpsPostureReport;
  onPing: () => void;
  pinging: boolean;
}) {
  const health = report.health;
  return (
    <Card className={OPS_CARD_CLASS}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Runtime</CardTitle>
        <CardDescription>Reachability — pings Postgres</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {health ? (
          <div className="grid gap-2">
            <Row
              label="Connection"
              value={
                <StatusPill
                  status={health.db === "ok" ? "connected" : "down"}
                  label={health.db === "ok" ? "Connected" : "Down"}
                />
              }
            />
            <Row
              label="Migrations"
              value={
                <StatusPill
                  status={health.migrationsOk ? "ok" : "error"}
                  label={health.migrationsOk ? "OK" : "Pending"}
                />
              }
            />
            <Row
              label="Schema"
              value={
                <StatusPill
                  status={health.schemaOk ? "ok" : "error"}
                  label={health.schemaOk ? "OK" : "Drift"}
                />
              }
            />
            <Row
              label="Env"
              value={
                <StatusPill
                  status={health.envOk ? "ok" : "error"}
                  label={health.envOk ? "OK" : "Issues"}
                />
              }
            />
            <Row
              label="Role"
              value={
                <span className="font-mono text-sm">
                  {health.databaseRole ?? "—"}
                </span>
              }
            />
          </div>
        ) : (
          <p className="text-sm text-[var(--ops-muted)]">
            Not probed this load. Cost and compute config do not need a ping.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Button
            size="sm"
            variant="outline"
            className="h-9"
            disabled={pinging}
            onClick={onPing}
          >
            {pinging ? "Pinging…" : "Ping database"}
          </Button>
          <ExternalOpsLink href="/api/health/live">Live</ExternalOpsLink>
          <ExternalOpsLink href="/api/health">Ready</ExternalOpsLink>
        </div>
        <p className="text-sm text-[var(--ops-muted)]">
          Live is UptimeRobot and does not open Postgres. Ready wakes Neon.
        </p>
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm text-[var(--ops-muted)]">{label}</span>
      {value}
    </div>
  );
}

/** Active is the green confirmed-running pill. Idle is off by design. */
function neonEndpointStateStatus(state: NeonOpsEndpointState): OpsStatusKey {
  switch (state) {
    case "active":
      return "active";
    case "idle":
      return "idle";
    case "init":
      return "pending";
    default:
      return "unknown";
  }
}

export function NeonComputeCard({
  inventory,
  endpointHref,
  onEdit,
}: {
  inventory: NeonOpsInventory | null;
  endpointHref: string | null;
  onEdit: (endpoint: NeonOpsEndpointView) => void;
}) {
  const primary = primaryReadWriteEndpoint(inventory);
  const defaultBranch = inventory?.branches.find((b) => b.default);
  const whileRunning = avgCuWhileRunning(
    defaultBranch?.computeTimeSeconds ?? null,
    defaultBranch?.activeTimeSeconds ?? null,
  );
  return (
    <Card className={OPS_CARD_CLASS}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Compute</CardTitle>
        <CardDescription>
          {inventory
            ? `${inventory.name} · PITR ${formatNeonHistoryWindow(inventory.historyRetentionSeconds)}`
            : "Connect Neon API for live config"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {inventory?.fetchError ? (
          <p className="text-sm text-[var(--ops-muted)]">
            {inventory.fetchError}
          </p>
        ) : null}
        {primary ? (
          <>
            <div className="grid gap-2">
              <Row
                label="Range"
                value={
                  <span className="font-mono text-sm">
                    {formatNeonCuRange(primary.minCu, primary.maxCu)}
                  </span>
                }
              />
              <Row
                label="State"
                value={
                  <StatusPill
                    status={neonEndpointStateStatus(primary.state)}
                    label={formatNeonEndpointState(primary.state)}
                  />
                }
              />
              <Row
                label="Sleep"
                value={
                  <span className="text-sm">
                    {formatNeonSuspendLabel(primary.suspendTimeoutSeconds)}
                    {!isNeonScaleToZeroEnabled(primary.suspendTimeoutSeconds)
                      ? " · always on"
                      : ""}
                  </span>
                }
              />
              <Row
                label="Started"
                value={
                  <span className="text-sm">
                    {primary.startedAt
                      ? formatOpsRelative(primary.startedAt)
                      : "—"}
                  </span>
                }
              />
              <Row
                label="While running"
                value={
                  <span className="font-mono text-sm">
                    {whileRunning != null
                      ? `${whileRunning.toFixed(2)} CU avg`
                      : "—"}
                  </span>
                }
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                size="sm"
                variant="outline"
                className="h-9"
                onClick={() => onEdit(primary)}
              >
                Change cap
              </Button>
              {endpointHref ? (
                <ExternalOpsLink href={endpointHref}>Endpoint</ExternalOpsLink>
              ) : null}
            </div>
            <p className="text-sm text-[var(--ops-muted)]">
              Changing min, max, or sleep restarts the endpoint once.
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--ops-muted)]">
            No endpoint inventory. Set NEON_API_KEY to load CU range and sleep.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function NeonMonthCard({
  cost,
}: {
  cost: NonNullable<NeonOpsPostureReport["cost"]>;
}) {
  const [range, setRange] = useState<"7d" | "mtd" | "30d">("mtd");
  const mtdDay = cost.mtdFrom.slice(0, 10);
  const cutoff7 = new Date(Date.parse(cost.to) - 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const series = useMemo(() => {
    if (range === "mtd") return cost.daily.filter((p) => p.day >= mtdDay);
    if (range === "7d") return cost.daily.filter((p) => p.day >= cutoff7);
    return cost.daily;
  }, [cost.daily, cutoff7, mtdDay, range]);
  const transferAllowanceGb = neonPublicTransferAllowanceGb(
    cost.projects.length,
  );

  return (
    <Card className={OPS_CARD_CLASS}>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Month so far</CardTitle>
            <CardDescription>
              {formatOpsWhen(cost.mtdFrom)} → {formatOpsWhen(cost.to)} ·{" "}
              {cost.plan}
              {cost.fetchError ? ` · ${cost.fetchError}` : null}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1">
            {(["7d", "mtd", "30d"] as const).map((id) => (
              <Button
                key={id}
                size="sm"
                variant={range === id ? "secondary" : "ghost"}
                className="h-9 px-2.5 text-sm"
                aria-pressed={range === id}
                onClick={() => setRange(id)}
              >
                {id === "mtd" ? "MTD" : id.toUpperCase()}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <NeonCuSparkline days={series} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric
            label="Compute"
            value={`${cost.totals.cuHours.toFixed(1)} CU-h`}
          />
          <Metric label="Est. MTD" value={usd(cost.totals.estimatedCostUsd)} />
          <Metric
            label="Run-rate"
            value={
              cost.projectedMonthUsd > 0
                ? `~${usd(cost.projectedMonthUsd)}/mo`
                : "—"
            }
          />
          <Metric
            label="Transfer"
            value={`${cost.totals.publicTransferGb.toFixed(1)} / ${transferAllowanceGb} GB`}
          />
        </div>
        <NeonCostMix mix={cost.mixUsd} />
      </CardContent>
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-sm text-[var(--ops-muted)]">{label}</p>
      <p className="font-mono text-sm tabular-nums text-[var(--ops-fg)]">
        {value}
      </p>
    </div>
  );
}

function NeonCuSparkline({
  days,
}: {
  days: Array<{ day: string; cuHours: number }>;
}) {
  return (
    <OpsDayBars
      ariaLabel="Daily compute hours"
      empty="No daily CU-hours yet."
      days={days.map((day) => ({ day: day.day, value: day.cuHours }))}
      valueLabel={(cuHours) => `${cuHours.toFixed(2)} CU-h`}
    />
  );
}

function NeonCostMix({ mix }: { mix: NeonOpsCostMixUsd }) {
  const rows: Array<{ label: string; value: number }> = [
    { label: "Compute", value: mix.compute },
    { label: "Storage", value: mix.storage },
    { label: "PITR", value: mix.pitr },
    { label: "Extra branches", value: mix.extraBranches },
    { label: "Transfer", value: mix.transfer },
  ].filter((r) => r.value >= 0.005 || r.label === "Compute");
  const max = Math.max(...rows.map((r) => r.value), mix.total, 0.0001);
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <OpsShareBar
          key={row.label}
          label={row.label}
          value={usd(row.value)}
          pct={Math.round((row.value / max) * 100)}
        />
      ))}
    </div>
  );
}

/** Jobs that wake Neon through the day. The rest run once a day or weekly. */
const WAKE_CADENCE: Record<string, string> = {
  "/api/prices/refresh": "Every 30 min",
  "/api/alerts/check": "Hourly",
  "/api/btc-watch/sync-cron": "Hourly",
  "/api/bank-ais/cron-disconnect": "Hourly (3-hourly at night)",
};

function monitorPath(url: string): string {
  try {
    const path = new URL(url).pathname.replace(/\/+$/, "");
    return path || url;
  } catch {
    return url;
  }
}

function wakeJobsToScan(): Array<{
  path: string;
  label: string;
  cadence: string;
}> {
  return Object.keys(WAKE_CADENCE).flatMap((path) => {
    const job = NEON_WAKE_CRONS.find((row) => row.path === path);
    const cadence = WAKE_CADENCE[path];
    if (!job || !cadence) return [];
    return [{ path, label: job.label, cadence }];
  });
}

export function NeonWakeCard({
  report,
  wake,
}: {
  report: NeonOpsPostureReport;
  wake: NeonOpsWakeMap;
}) {
  const live = wake.uptimeRobotIsLive;
  const jobs = wakeJobsToScan();
  const otherJobs = Math.max(0, NEON_WAKE_CRONS.length - jobs.length);
  const priceWhen = report.app.lastPriceCronAt
    ? formatOpsRelative(report.app.lastPriceCronAt)
    : null;
  const priceFailed =
    report.app.lastPriceCronOk === false && !report.app.lastPriceCronSkipped;

  return (
    <Card className={OPS_CARD_CLASS}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Why it stays on</CardTitle>
        <CardDescription>
          A connection resets the 5-minute sleep.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-2">
          <Row
            label="UptimeRobot"
            value={
              <StatusPill
                status={live ? "ok" : "warn"}
                label={live ? "Live probe" : "Hits /api/health"}
              />
            }
          />
          <p className="text-sm text-[var(--ops-muted)]">
            {live ? "Does not open Postgres" : "Opens Postgres on every check"}
          </p>
          <a
            href={wake.uptimeRobotUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={wake.uptimeRobotUrl}
            className="captain-focus-ring inline-flex min-h-9 items-center font-mono text-sm underline-offset-2 hover:underline"
          >
            {monitorPath(wake.uptimeRobotUrl)}
          </a>
        </div>

        <div className="space-y-2 border-t border-[var(--ops-border)]/60 pt-3">
          <Row
            label="Market hours"
            value={
              <span>{report.app.marketActiveNow ? "Open" : "Off-hours"}</span>
            }
          />
          <Row
            label="Price cron"
            value={
              priceFailed ? (
                <span className="inline-flex items-center gap-2">
                  <StatusPill status="failed" label="Failed" />
                  {priceWhen ? <span>{priceWhen}</span> : null}
                </span>
              ) : (
                <span>
                  {priceWhen
                    ? report.app.lastPriceCronSkipped
                      ? `Skipped · ${priceWhen}`
                      : priceWhen
                    : "No run yet"}
                </span>
              )
            }
          />
          {report.app.lastPriceCronDetail ? (
            <p className="text-sm text-[var(--ops-muted)]">
              {report.app.lastPriceCronDetail}
            </p>
          ) : null}
        </div>

        <div className="space-y-2 border-t border-[var(--ops-border)]/60 pt-3">
          <p className="font-medium">Opens Postgres</p>
          <ul className="space-y-1">
            {jobs.map((job) => (
              <li
                key={job.path}
                className="flex items-baseline justify-between gap-3"
              >
                <span>{job.label}</span>
                <span className="text-[var(--ops-muted)]">{job.cadence}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-[var(--ops-muted)]">
            Price refresh, alerts, and Bitcoin watch also run at 22:00 and 01:00
            UTC.
            {otherJobs > 0
              ? ` ${otherJobs} more jobs run once a day or weekly.`
              : null}
          </p>
          <a
            href="/ops#jobs"
            className="captain-focus-ring inline-flex min-h-9 items-center font-medium underline-offset-2 hover:underline"
          >
            Cockpit jobs
          </a>
        </div>
      </CardContent>
    </Card>
  );
}

export function NeonBranchesCard({
  inventory,
  projectHref,
}: {
  inventory: NeonOpsInventory | null;
  projectHref: string;
}) {
  if (!inventory) {
    return (
      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Branches</CardTitle>
          <CardDescription>Needs the Neon API.</CardDescription>
        </CardHeader>
        <CardContent>
          <ExternalOpsLink href={projectHref}>Project</ExternalOpsLink>
        </CardContent>
      </Card>
    );
  }
  const endpointsByBranch = new Map(
    inventory.endpoints.map((e) => [e.branchId, e]),
  );
  return (
    <Card className={OPS_CARD_CLASS}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Branches</CardTitle>
        <CardDescription>
          {inventory.branches.length} / {inventory.includedBranches} included
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {inventory.branches.map((b) => {
          const ep = endpointsByBranch.get(b.id);
          return (
            <div
              key={b.id}
              className="border-b border-[var(--ops-border)]/60 py-2 last:border-0"
            >
              <p className="truncate font-medium">{b.name}</p>
              <p className="text-sm text-[var(--ops-muted)]">
                {formatNeonBytes(b.logicalSizeBytes)}
                {b.protected ? " · protected" : ""}
                {b.default ? " · default" : ""}
                {ep
                  ? ` · ${formatNeonCuRange(ep.minCu, ep.maxCu)} · ${formatNeonEndpointState(ep.state)}`
                  : ""}
              </p>
            </div>
          );
        })}
        <ExternalOpsLink href={projectHref}>Project</ExternalOpsLink>
      </CardContent>
    </Card>
  );
}

export function NeonWiringFooter({ report }: { report: NeonOpsPostureReport }) {
  return (
    <p className="text-sm text-[var(--ops-muted)]">
      API key {report.config.apiKeyConfigured ? "set" : "missing"} · Org{" "}
      {report.config.orgIdConfigured ? "set" : "missing"} · Project{" "}
      {report.config.projectIdConfigured ? "filtered" : "auto"} · Generated{" "}
      {formatOpsWhen(report.generatedAt)}
    </p>
  );
}

export function NeonComputeEditSheet({
  open,
  onOpenChange,
  endpoint,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  endpoint: NeonOpsEndpointView | null;
  busy: boolean;
  onConfirm: (input: {
    minCu: number;
    maxCu: number;
    suspendTimeoutSeconds: number;
  }) => void;
}) {
  const [minCu, setMinCu] = useState(endpoint?.minCu ?? 0.25);
  const [maxCu, setMaxCu] = useState(endpoint?.maxCu ?? 1);
  const [alwaysOn, setAlwaysOn] = useState(
    endpoint
      ? !isNeonScaleToZeroEnabled(endpoint.suspendTimeoutSeconds)
      : false,
  );

  const options = neonCuSelectOptions(
    endpoint?.minCu ?? 0.25,
    endpoint?.maxCu ?? 1,
  );

  return (
    <OpsConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Change compute cap"
      description="Restarts the endpoint. Open connections drop once. Scale-to-zero stays on unless you choose always on."
      confirmLabel="Apply and restart"
      confirmVariant="default"
      busy={busy}
      confirmDisabled={!endpoint || maxCu < minCu}
      onConfirm={() =>
        onConfirm({
          minCu,
          maxCu,
          suspendTimeoutSeconds: neonSuspendTimeoutForApply(
            alwaysOn,
            endpoint?.suspendTimeoutSeconds ?? 0,
          ),
        })
      }
      summary={
        <OpsSheetSummary>
          {endpoint ? (
            <div className="space-y-3 text-sm">
              <p className="text-[var(--ops-muted)]">
                {endpoint.branchName} · {endpoint.id}
              </p>
              <div className="space-y-1">
                <label
                  htmlFor="neon-autoscaling-min-cu"
                  className="block text-sm text-[var(--ops-muted)]"
                >
                  Min CU
                </label>
                <OpsSelect
                  id="neon-autoscaling-min-cu"
                  className="w-full"
                  value={String(minCu)}
                  onValueChange={(next) => setMinCu(Number(next))}
                  options={options.map((n) => ({
                    value: String(n),
                    label: String(n),
                  }))}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="neon-autoscaling-max-cu"
                  className="block text-sm text-[var(--ops-muted)]"
                >
                  Max CU
                </label>
                <OpsSelect
                  id="neon-autoscaling-max-cu"
                  className="w-full"
                  value={String(maxCu)}
                  onValueChange={(next) => setMaxCu(Number(next))}
                  options={options.map((n) => ({
                    value: String(n),
                    label: String(n),
                  }))}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={alwaysOn}
                  onChange={(e) => setAlwaysOn(e.target.checked)}
                />
                Always on (disable scale to zero)
              </label>
            </div>
          ) : null}
        </OpsSheetSummary>
      }
    />
  );
}

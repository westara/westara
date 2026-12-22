"use client";

import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { useState } from "react";

import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AiUsageReport } from "@/lib/captain/ai/ai-usage-admin-shared";
import { AI_USAGE_TASKS } from "@/lib/captain/ai/ai-usage-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { PLAN_CATALOG } from "@/lib/entitlements/plans-shared";
import { buildAiFrictionSummary } from "@/lib/ops/ai-friction-shared";
import { OPS_AI_USAGE_QUERY_PREFIX } from "@/lib/ops/ops-ai-query-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { formatOpsNumber, formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

const WINDOW_OPTIONS = [7, 30, 90] as const;

function planLabel(planId: string | null): string {
  if (!planId) return "—";
  const plan = PLAN_CATALOG[planId as PlanId];
  return plan?.label ?? planId;
}

function formatCountMap(map: Record<string, number>): string {
  return Object.entries(map)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => `${key}:${count}`)
    .join(" · ");
}

function BreakdownTable({
  title,
  description,
  rows,
}: {
  title: string;
  description: string;
  rows: Array<{ key: string; count: number }>;
}) {
  if (rows.length === 0) return null;

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <OpsTableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead className="text-right">Messages</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className="break-all font-mono text-sm">
                    {row.key}
                  </TableCell>
                  <TableCell
                    data-label="Messages"
                    className="text-right font-mono text-sm"
                  >
                    {row.count}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </OpsTableFrame>
      </CardContent>
    </Card>
  );
}

export function OpsAiUsagePanel() {
  const [windowDays, setWindowDays] =
    useState<(typeof WINDOW_OPTIONS)[number]>(30);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: [...OPS_AI_USAGE_QUERY_PREFIX, windowDays],
    queryFn: () =>
      fetchOpsReport<AiUsageReport>(`/api/ops/ai-usage?days=${windowDays}`),
  });

  const report = data?.report;
  const taskRows =
    report &&
    AI_USAGE_TASKS.map((task) => ({
      key: task,
      count: report.totals.byTask[task] ?? 0,
    }))
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count);

  const modelRows =
    report &&
    Object.entries(report.totals.byModel)
      .map(([key, count]) => ({ key, count }))
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count);

  const friction =
    report &&
    buildAiFrictionSummary(report.totals.byErrorKind, report.totals.failures);

  return (
    <div className="space-y-6">
      {friction && friction.totalFailures > 0 ? (
        <Card
          className={cn(
            "border-[var(--ops-border)]",
            friction.frictionFailures > 0 && "border-amber-500/30",
          )}
        >
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Quota & entitlement friction
            </CardTitle>
            <CardDescription>
              From <code className="font-mono text-xs">ai_chat_failed</code>{" "}
              errorKind — plan caps, rate limits, locked features. Not infra
              outages.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-[var(--ops-fg)]">{friction.detail}</p>
            {friction.byKind.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {friction.byKind.map((row) => (
                  <StatusPill
                    key={row.kind}
                    status="warn"
                    label={`${row.kind} · ${row.count}`}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--ops-muted)]">
                Failures present but none classified as quota/plan friction
                (e.g. invalid_key, network).
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="size-4 text-[var(--ops-muted)]" />
              Platform totals
            </CardTitle>
            <CardDescription>
              Estimated credits from{" "}
              <code className="font-mono text-xs">audit_log</code> — read-only
              cost monitoring. Not billing.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {WINDOW_OPTIONS.map((days) => (
              <Button
                key={days}
                size="sm"
                variant={windowDays === days ? "default" : "outline"}
                onClick={() => setWindowDays(days)}
              >
                {days}d
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? (
            <p className="text-sm text-[var(--ops-muted)]">Loading…</p>
          ) : null}
          {error ? (
            <OpsErrorCard
              title="Could not load AI usage"
              message={error.message}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          ) : null}
          {report ? (
            <>
              <div className="flex flex-wrap gap-1.5 text-sm">
                <OpsMetricChip>
                  {report.totals.households} active households
                </OpsMetricChip>
                <OpsMetricChip>{report.totals.messages} messages</OpsMetricChip>
                <OpsMetricChip className="font-medium text-[var(--ops-fg)]">
                  {report.totals.estimatedCredits} billed credits
                </OpsMetricChip>
                <OpsMetricChip>
                  {report.totals.modelCostEstimateCredits} model cost est.
                  (telemetry)
                </OpsMetricChip>
                {report.totals.softFails > 0 ? (
                  <OpsMetricChip>
                    {report.totals.softFails} soft-fail
                  </OpsMetricChip>
                ) : null}
                {report.totals.failures > 0 ? (
                  <StatusPill
                    status="warn"
                    label={`${report.totals.failures} failures${
                      report.totals.failureRate != null
                        ? ` (${Math.round(report.totals.failureRate * 100)}\u00a0%)`
                        : ""
                    }`}
                  />
                ) : null}
                {report.totals.unmappedMessages > 0 ? (
                  <OpsMetricChip>
                    {report.totals.unmappedMessages} unmapped
                  </OpsMetricChip>
                ) : null}
                <span className="text-xs text-[var(--ops-muted)]">
                  Generated {formatOpsWhen(report.generatedAt)}
                </span>
              </div>
              {report.totals.telemetrySampleCount > 0 ? (
                <p className="text-xs text-[var(--ops-muted)]">
                  Telemetry (
                  {formatOpsNumber(report.totals.telemetrySampleCount)} calls):{" "}
                  {report.totals.promptTokens > 0
                    ? `${formatOpsNumber(report.totals.promptTokens)} prompt tok`
                    : null}
                  {report.totals.completionTokens > 0
                    ? ` · ${formatOpsNumber(report.totals.completionTokens)} completion tok`
                    : null}
                  {report.totals.avgLatencyMs != null
                    ? ` · ~${formatOpsNumber(report.totals.avgLatencyMs)}ms avg latency`
                    : null}
                </p>
              ) : (
                <p className="text-xs text-[var(--ops-muted)]">
                  Token and latency telemetry appear for new Grok calls after
                  the latest deploy.
                </p>
              )}
              <p className="text-xs text-[var(--ops-muted)]">
                Users without a household mapping are counted in unmapped, not
                in the household table. Legacy rows without task metadata count
                as chat · 1 credit.
              </p>
            </>
          ) : null}
        </CardContent>
      </Card>

      {taskRows && taskRows.length > 0 ? (
        <BreakdownTable
          title="By task"
          description="Platform-wide message counts per Grok entry point"
          rows={taskRows}
        />
      ) : null}

      {modelRows && modelRows.length > 0 ? (
        <BreakdownTable
          title="By model"
          description="Which Grok variants tenants are routing to"
          rows={modelRows}
        />
      ) : null}

      {report &&
      (report.totals.byKeySource.user > 0 ||
        report.totals.byKeySource.env > 0 ||
        report.totals.byKeySource.unknown > 0) ? (
        <BreakdownTable
          title="By key source"
          description="Captain personal keys vs platform env key"
          rows={[
            { key: "user", count: report.totals.byKeySource.user },
            { key: "env", count: report.totals.byKeySource.env },
            { key: "unknown", count: report.totals.byKeySource.unknown },
          ].filter((row) => row.count > 0)}
        />
      ) : null}

      {report && Object.keys(report.totals.byErrorKind).length > 0 ? (
        <BreakdownTable
          title="Failures by error kind"
          description="Classified xAI errors from ai_chat_failed audit rows"
          rows={Object.entries(report.totals.byErrorKind)
            .map(([key, count]) => ({ key, count }))
            .sort((a, b) => b.count - a.count)}
        />
      ) : null}

      {report && report.dailyRollup.length > 0 ? (
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
          <CardHeader>
            <CardTitle className="text-base">Daily rollup (UTC)</CardTitle>
            <CardDescription>
              Messages, billed credits, and failures per calendar day
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OpsTableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Day</TableHead>
                    <TableHead className="text-right">Messages</TableHead>
                    <TableHead className="text-right">Billed credits</TableHead>
                    <TableHead className="text-right">Failures</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.dailyRollup.map((row) => (
                    <TableRow key={row.day}>
                      <TableCell className="font-mono text-sm">
                        {row.day}
                      </TableCell>
                      <TableCell
                        data-label="Messages"
                        className="text-right font-mono text-sm"
                      >
                        {row.messages}
                      </TableCell>
                      <TableCell
                        data-label="Billed credits"
                        className="text-right font-mono text-sm"
                      >
                        {row.estimatedCredits}
                      </TableCell>
                      <TableCell
                        data-label="Failures"
                        className="text-right font-mono text-sm"
                      >
                        {row.failures}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </OpsTableFrame>
          </CardContent>
        </Card>
      ) : null}

      {report ? (
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
          <CardHeader>
            <CardTitle>By household</CardTitle>
            <CardDescription>
              Sorted by billed credits (highest first)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {report.households.length === 0 ? (
              <OpsEmptyState
                title="No household usage"
                message={`No mapped household AI usage in the last ${report.windowDays} days.`}
              />
            ) : (
              <OpsTableFrame>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Household</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead className="text-right">Messages</TableHead>
                      <TableHead className="text-right">
                        Billed credits
                      </TableHead>
                      <TableHead className="text-right">
                        Model cost est. (telemetry)
                      </TableHead>
                      <TableHead>Tasks</TableHead>
                      <TableHead>Models</TableHead>
                      <TableHead>Last activity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.households.map((row) => (
                      <TableRow key={row.householdId}>
                        <TableCell className="font-medium">
                          {row.householdName}
                        </TableCell>
                        <TableCell
                          data-label="Plan"
                          className="text-sm text-[var(--ops-muted)]"
                        >
                          {planLabel(row.planId)}
                        </TableCell>
                        <TableCell
                          data-label="Messages"
                          className="text-right font-mono text-sm"
                        >
                          {row.messageCount}
                        </TableCell>
                        <TableCell
                          data-label="Billed credits"
                          className="text-right font-mono text-sm"
                        >
                          {row.estimatedCredits}
                        </TableCell>
                        <TableCell
                          data-label="Model cost est."
                          className="text-right font-mono text-sm text-[var(--ops-muted)]"
                        >
                          {row.modelCostEstimateCredits}
                        </TableCell>
                        <TableCell
                          data-label="Tasks"
                          className="font-mono text-sm text-[var(--ops-muted)]"
                        >
                          {formatCountMap(row.byTask) || "—"}
                        </TableCell>
                        <TableCell
                          data-label="Models"
                          className="font-mono text-sm text-[var(--ops-muted)]"
                        >
                          {formatCountMap(row.byModel) || "—"}
                        </TableCell>
                        <TableCell
                          data-label="Last activity"
                          className="text-sm text-[var(--ops-muted)]"
                        >
                          {formatOpsWhen(row.lastActivityAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </OpsTableFrame>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

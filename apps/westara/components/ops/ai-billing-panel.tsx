"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CreditCard,
  ExternalLink,
  Gauge,
  Sparkles,
  Wallet,
} from "lucide-react";
import Link from "next/link";

import {
  AiBillingKpiCard,
  AiBillingLoadingSkeleton,
  AiBillingModelSpendRows,
  AiBillingSpendSparkline,
  xaiBillingHealthStyles,
} from "@/components/ops/ai-billing-panel-parts";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { OPS_AI_BILLING_QUERY_KEY } from "@/lib/ops/ops-ai-query-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { opsInvoicePillKey, opsTopupPillKey } from "@/lib/ops/ops-status-tone";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import {
  formatBalanceChangeOrigin,
  formatBillingCycle,
  formatInvoiceStatus,
  formatOptionalUsdFromCents,
  formatOptionalUsdFromDollars,
  formatUsdFromCents,
  formatUsdFromDollars,
  type OpsXaiBillingReport,
} from "@/lib/ops/xai-billing-shared";
import { cn } from "@/lib/utils";

async function fetchXaiBillingReport() {
  return fetchOpsReport<OpsXaiBillingReport>("/api/ops/ai-billing");
}

export function OpsAiBillingPanel() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_AI_BILLING_QUERY_KEY,
    queryFn: fetchXaiBillingReport,
    staleTime: 45_000,
  });

  const report = data?.report;
  const styles = report
    ? xaiBillingHealthStyles(report.status)
    : xaiBillingHealthStyles("not_configured");

  const cycle = report?.cyclePreview;
  const limits = report?.spendingLimits;
  const effectiveLimit =
    cycle?.effectiveSpendingLimitCents ?? limits?.effectiveLimitCents ?? null;
  const cycleSpend = cycle?.amountAfterVatCents ?? null;
  const spendPct =
    cycle?.postpaidSpendRatio != null
      ? Math.min(100, Math.round(cycle.postpaidSpendRatio * 100))
      : null;

  const prepaidDisplay =
    report?.prepaidRemainingCents != null
      ? formatUsdFromCents(report.prepaidRemainingCents)
      : "—";

  const limitDisplay =
    effectiveLimit != null ? formatUsdFromCents(effectiveLimit) : "—";

  const cycleSpendDisplay =
    cycleSpend != null ? formatUsdFromCents(cycleSpend) : "—";

  return (
    <Card className="overflow-hidden">
      <CardContent className="space-y-5 pt-5">
        {error ? (
          <OpsErrorCard
            title="Could not load xAI billing"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        ) : null}

        {isLoading && !report ? <AiBillingLoadingSkeleton /> : null}

        {report ? (
          <>
            {report.status === "not_configured" ? (
              <p className="text-sm text-[var(--ops-muted)]">
                Management API unset — prepaid sparkline hidden. Inference can
                still run
              </p>
            ) : null}

            {/* KPIs */}
            {report.status !== "not_configured" ||
            report.prepaidRemainingCents != null ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <AiBillingKpiCard
                  label="Prepaid remaining"
                  value={prepaidDisplay}
                  hint="Credits deducted before postpaid spend"
                  icon={Wallet}
                  emphasis
                />
                <AiBillingKpiCard
                  label={`Spend · ${report.usage?.windowDays ?? 7}d`}
                  value={formatOptionalUsdFromDollars(report.usage?.totalUsd, {
                    compact: true,
                  })}
                  hint="API usage (Management analytics)"
                  icon={Sparkles}
                />
                <AiBillingKpiCard
                  label="Cycle spend"
                  value={cycleSpendDisplay}
                  hint={
                    cycle
                      ? `Invoice preview · ${formatBillingCycle(cycle.year, cycle.month)}`
                      : "Current billing cycle"
                  }
                  icon={CreditCard}
                />
                <AiBillingKpiCard
                  label="Spend limit"
                  value={limitDisplay}
                  hint={
                    limits?.softLimitCents != null &&
                    limits.softLimitCents !== effectiveLimit
                      ? `Soft ${formatUsdFromCents(limits.softLimitCents)}${
                          limits.hardLimitCents != null
                            ? ` · hard ${formatUsdFromCents(limits.hardLimitCents)}`
                            : ""
                        }`
                      : "Postpaid monthly ceiling (0 = prepaid only)"
                  }
                  icon={Gauge}
                />
              </div>
            ) : null}

            {/* 7d spend analytics */}
            {report.usage &&
            (report.usage.daily.length > 0 ||
              report.usage.byModel.length > 0) ? (
              <div className="grid gap-4 lg:grid-cols-5">
                <div className="space-y-3 rounded-xl border border-[var(--ops-border)] p-4 lg:col-span-3">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">
                        Daily spend · last {report.usage.windowDays} days
                      </p>
                      <p className="text-xs text-[var(--ops-muted)]">
                        UTC · hover bars for exact amounts
                      </p>
                    </div>
                    <span className="font-mono text-sm tabular-nums">
                      {formatUsdFromDollars(report.usage.totalUsd, {
                        compact: true,
                      })}
                    </span>
                  </div>
                  <AiBillingSpendSparkline days={report.usage.daily} />
                  {report.usage.daily.length > 0 ? (
                    <div className="flex justify-between text-sm text-[var(--ops-muted)]">
                      <span>{report.usage.daily[0]?.day.slice(5)}</span>
                      <span>
                        {report.usage.daily[
                          report.usage.daily.length - 1
                        ]?.day.slice(5)}
                      </span>
                    </div>
                  ) : null}
                </div>
                <div className="space-y-3 rounded-xl border border-[var(--ops-border)] p-4 lg:col-span-2">
                  <div>
                    <p className="text-sm font-medium">Top models</p>
                    <p className="text-xs text-[var(--ops-muted)]">
                      By USD in the same window
                    </p>
                  </div>
                  {report.usage.byModel.length > 0 ? (
                    <AiBillingModelSpendRows rows={report.usage.byModel} />
                  ) : (
                    <OpsEmptyState
                      compact
                      message="No model spend in this window."
                    />
                  )}
                </div>
              </div>
            ) : null}

            {/* Spend progress */}
            {spendPct != null &&
            effectiveLimit != null &&
            effectiveLimit > 0 ? (
              <div className="space-y-2.5 rounded-xl border border-[var(--ops-border)] p-4">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">Postpaid limit usage</p>
                    <p className="text-xs text-[var(--ops-muted)]">
                      {cycleSpendDisplay} of {limitDisplay} this cycle
                    </p>
                  </div>
                  <span className="font-mono text-sm tabular-nums text-[var(--ops-muted)]">
                    {spendPct}
                    {"\u00a0"}%
                  </span>
                </div>
                <Progress
                  value={spendPct}
                  max={100}
                  className="h-2 bg-muted/80"
                  indicatorClassName={styles.progress}
                />
              </div>
            ) : null}

            {/* Balance changes */}
            {report.prepaid && report.prepaid.recentChanges.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-medium">
                    Recent credit activity
                  </h3>
                  <span className="text-xs text-[var(--ops-muted)]">
                    Ledger · purchase negative / spend positive
                  </span>
                </div>
                <div className="divide-y divide-[var(--ops-border)] rounded-xl border border-[var(--ops-border)]">
                  {report.prepaid.recentChanges.map((change) => {
                    // xAI ledger: purchase negative / spend positive → flip for human +/−
                    const displayCents = -change.amountCents;
                    const isInflow = displayCents > 0;
                    const rowKey = [
                      change.createTime ?? "t",
                      change.origin,
                      change.amountCents,
                      change.invoiceNumber ?? "",
                      change.topupStatus ?? "",
                    ].join(":");
                    return (
                      <div
                        key={rowKey}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">
                              {formatBalanceChangeOrigin(change.origin)}
                            </span>
                            {change.topupStatus &&
                            change.topupStatus !== "SUCCEEDED" &&
                            change.topupStatus !== "INVALID_STATUS" ? (
                              <StatusPill
                                status={opsTopupPillKey(change.topupStatus)}
                                label={change.topupStatus
                                  .replaceAll("_", " ")
                                  .toLowerCase()}
                              />
                            ) : null}
                          </div>
                          <p className="text-xs text-[var(--ops-muted)]">
                            {formatOpsWhen(change.createTime)}
                            {change.invoiceNumber
                              ? ` · #${change.invoiceNumber}`
                              : ""}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "font-mono text-sm tabular-nums",
                            isInflow
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-[var(--ops-fg)]",
                          )}
                        >
                          {formatUsdFromCents(displayCents, {
                            showSign: true,
                          })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Invoices */}
            {report.invoices.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-medium">Recent invoices</h3>
                <OpsTableFrame>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Invoice</TableHead>
                        <TableHead>Cycle</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.invoices.map((inv) => (
                        <TableRow key={inv.invoiceId}>
                          <TableCell>
                            <div className="space-y-0.5">
                              <p className="font-mono text-xs">
                                {inv.invoiceNumber ??
                                  inv.invoiceId.slice(0, 12)}
                              </p>
                              <p className="text-xs text-[var(--ops-muted)]">
                                {formatOpsWhen(inv.createTime)}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-[var(--ops-muted)]">
                            {formatBillingCycle(
                              inv.billingCycleYear,
                              inv.billingCycleMonth,
                            )}
                          </TableCell>
                          <TableCell>
                            <StatusPill
                              status={opsInvoicePillKey(inv.status)}
                              label={formatInvoiceStatus(inv.status)}
                            />
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {formatOptionalUsdFromCents(inv.totalCents)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </OpsTableFrame>
              </div>
            ) : null}

            {report.errors.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status="warn" label="Partial load" />
                <p className="text-xs text-[var(--ops-muted)]">
                  Could not fetch: {report.errors.join(", ")}.
                </p>
              </div>
            ) : null}

            {/* Footer links + config chips */}
            <div className="flex flex-col gap-3 border-t border-[var(--ops-border)]/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusPill
                  status={
                    report.config.managementKeyConfigured
                      ? "set"
                      : "missing_required"
                  }
                  label={
                    report.config.managementKeyConfigured
                      ? "Mgmt key set"
                      : "Mgmt key missing"
                  }
                />
                <StatusPill
                  status={
                    report.config.teamIdConfigured ? "set" : "missing_required"
                  }
                  label={
                    report.config.teamIdConfigured
                      ? "Team ID set"
                      : "Team ID missing"
                  }
                />
                {report.config.teamIdMasked ? (
                  <OpsMetricChip className="font-mono">
                    team {report.config.teamIdMasked}
                  </OpsMetricChip>
                ) : null}
                <span className="text-xs text-[var(--ops-muted)]">
                  Updated {formatOpsWhen(report.generatedAt)}
                </span>
              </div>
              <div className="flex flex-wrap gap-3 text-sm">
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
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

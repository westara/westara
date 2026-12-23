"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import {
  AttentionRow,
  JobHistoryBlock,
  PulseMetric,
  ReconcileStrip,
  SectionHeading,
} from "@/components/ops/ops-cockpit-panel-parts";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatAuthFunnelRate } from "@/lib/analytics/auth-funnel-outcomes-shared";
import {
  buildImportTips,
  formatDurationMs,
  formatImportSuccessRate,
  type OpsImportStatsSnapshot,
} from "@/lib/ops/import-stats-shared";
import {
  billingModeShortLabel,
  planIdShortLabel,
} from "@/lib/ops/ops-cockpit-labels-shared";
import type {
  OpsCockpitAttentionItem,
  OpsCockpitContractsPulse,
  OpsCockpitFeedbackPulse,
  OpsCockpitReconciliationSnapshot,
  OpsCockpitSupportPulse,
  OpsCockpitTenantPulse,
} from "@/lib/ops/ops-cockpit-shared";
import {
  emptyOpsConnectActivationCounts,
  formatOpsConnectActivationLine,
} from "@/lib/ops/ops-connect-activation-shared";
import type { OpsCockpitEarlyAccessPulse } from "@/lib/ops/ops-early-access-pulse-shared";
import {
  buildOpsJobsDecisionSummary,
  buildOpsJobsTips,
  formatOpsJobLastOutcome,
  opsJobCatalogByPath,
} from "@/lib/ops/ops-jobs-catalog-shared";
import { opsJobRowPill } from "@/lib/ops/ops-status-tone";
import { formatOpsRelative } from "@/lib/ops/ops-time-shared";
import type { OpsPlatformJobStatus } from "@/lib/ops/platform-health-shared";
import { cn } from "@/lib/utils";

export function CockpitImportSection({
  importHealth,
}: {
  importHealth: OpsImportStatsSnapshot;
}) {
  const findings = buildImportTips(importHealth).filter(
    (tip) => tip.severity !== "info",
  );
  return (
    <section
      id="import"
      aria-label="Import health"
      className="scroll-mt-28 lg:scroll-mt-6"
    >
      <SectionHeading
        title="Import"
        hint={`${importHealth.windowDays}d · counts only`}
      />
      <div
        className={cn(
          "mb-2 rounded-xl border bg-[var(--ops-panel)] px-4 py-3",
          importHealth.status === "ok" && "border-[var(--ops-border)]",
          importHealth.status === "warn" &&
            "border-amber-500/35 dark:border-amber-500/30",
          importHealth.status === "error" &&
            "border-red-500/35 dark:border-red-500/30",
        )}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <HealthStatusPill
            status={importHealth.status}
            detail={importHealth.detail}
          />
          {findings.length === 0 ? (
            <p className="text-sm text-[var(--ops-muted)]">No action</p>
          ) : null}
        </div>
        {findings.length === 0 ? null : (
          <ul className="m-0 mt-3 list-none divide-y divide-[var(--ops-border)] border-t border-[var(--ops-border)] p-0">
            {findings.map((tip) => (
              <li key={tip.id} className="py-3 last:pb-0">
                <p className="text-sm font-medium text-[var(--ops-fg)]">
                  {tip.title}
                </p>
                <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
                  {tip.detail}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <CardContent className="space-y-3 px-4 py-3.5">
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-4">
            <PulseMetric
              value={importHealth.portfolioJobs}
              label="Portfolio jobs"
            />
            <PulseMetric
              value={formatImportSuccessRate(importHealth.portfolioSuccessRate)}
              label="Success rate"
              emphasize={
                importHealth.portfolioSuccessRate != null &&
                importHealth.portfolioSuccessRate < 0.85
              }
            />
            <PulseMetric
              value={importHealth.portfolioFailed}
              label="Failed"
              emphasize={importHealth.portfolioFailed > 0}
            />
            <PulseMetric
              value={formatDurationMs(importHealth.portfolioMedianDurationMs)}
              label="Median duration"
            />
            <PulseMetric
              value={importHealth.portfolioImporters}
              label="Portfolio importers"
            />
            <PulseMetric
              value={importHealth.portfolioRowsImported}
              label="Rows imported"
            />
            <PulseMetric
              value={importHealth.bankImporters}
              label="Bank importers"
            />
            <PulseMetric
              value={importHealth.bankImportedLines}
              label="Bank lines saved"
            />
          </div>
          {importHealth.portfolioInFlight > 0 ? (
            <StatusPill
              status="pending"
              label={`${importHealth.portfolioInFlight} in flight`}
            />
          ) : null}
          <p className="text-sm text-[var(--ops-muted)]">
            Bank lines = Actuals with import hash (file save activity).
            Preview-only fails are not in this table.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}

export function CockpitJobsSection({
  jobs,
  quietJobs,
  jobsExpanded,
  onToggleExpanded,
  expandedJobId,
  onExpandedJobIdChange,
  reconciliation,
}: {
  jobs: OpsPlatformJobStatus[];
  quietJobs: boolean;
  jobsExpanded: boolean;
  onToggleExpanded: () => void;
  expandedJobId: string | null;
  onExpandedJobIdChange: (jobId: string | null) => void;
  reconciliation: OpsCockpitReconciliationSnapshot | null;
}) {
  const summary = buildOpsJobsDecisionSummary(jobs);
  const findings = buildOpsJobsTips({ jobs }).filter(
    (tip) => tip.severity !== "info",
  );
  const showJobGrid = jobs.length > 0 && (!quietJobs || jobsExpanded);

  return (
    <section
      id="jobs"
      aria-label="Jobs"
      className="scroll-mt-28 lg:scroll-mt-6"
    >
      <SectionHeading
        title="Jobs"
        hint={
          quietJobs
            ? `${jobs.length} recorded`
            : "Last run / skip / fail — open a row for history"
        }
        action={
          quietJobs ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 text-sm text-[var(--ops-muted)] sm:h-8"
              onClick={onToggleExpanded}
            >
              {jobsExpanded ? "Hide" : "Show all"}
            </Button>
          ) : null
        }
      />

      <div
        className={cn(
          "rounded-xl border bg-[var(--ops-panel)] px-4 py-3",
          summary.status === "ok" && "border-[var(--ops-border)]",
          summary.status === "warn" &&
            "border-amber-500/35 dark:border-amber-500/30",
          summary.status === "error" &&
            "border-red-500/35 dark:border-red-500/30",
        )}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {summary.status === "ok" ? (
            <HealthStatusPill status="ok" detail={summary.headline} />
          ) : (
            <HealthStatusPill
              status={summary.status}
              detail={summary.headline}
            />
          )}
          {findings.length === 0 ? (
            <p className="text-sm text-[var(--ops-muted)]">No action</p>
          ) : null}
        </div>
        {findings.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--ops-muted)]">
            {summary.headline}
          </p>
        ) : (
          <ul className="m-0 mt-3 list-none divide-y divide-[var(--ops-border)] border-t border-[var(--ops-border)] p-0">
            {findings.map((tip) => (
              <li
                key={tip.id}
                className="flex flex-wrap items-start justify-between gap-3 py-3 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--ops-fg)]">
                    {tip.title}
                  </p>
                  <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
                    {tip.detail}
                  </p>
                </div>
                {tip.href ? (
                  <Link
                    href={tip.href}
                    className="captain-focus-ring inline-flex min-h-10 shrink-0 items-center text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                  >
                    {tip.cta ?? "Open"}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {showJobGrid ? (
        <div className={cn("mt-2 space-y-1.5")}>
          {jobs.map((job) => {
            const rowPill = opsJobRowPill(job);
            const problem = rowPill.status !== "ok";
            const expanded = expandedJobId === job.jobId;
            const catalog = opsJobCatalogByPath(job.cronPath);
            const outcome = formatOpsJobLastOutcome(job);
            return (
              <Fragment key={job.jobId}>
                <div
                  className={cn(
                    "rounded-md border bg-[var(--ops-panel)]",
                    problem
                      ? "border-amber-500/25"
                      : "border-[var(--ops-border)]",
                  )}
                >
                  <div className="flex items-center gap-1.5 px-2.5 py-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="size-7 shrink-0 p-0"
                      aria-expanded={expanded}
                      aria-label={
                        expanded
                          ? `Hide history for ${job.label}`
                          : `Show history for ${job.label}`
                      }
                      onClick={() =>
                        onExpandedJobIdChange(expanded ? null : job.jobId)
                      }
                    >
                      <span
                        className={cn(
                          "inline-block text-[var(--ops-muted)] transition-transform",
                          expanded && "rotate-90",
                        )}
                        aria-hidden
                      >
                        ›
                      </span>
                    </Button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-[var(--ops-fg)]">
                        {job.label}
                      </p>
                      <p className="truncate text-sm text-[var(--ops-muted)]">
                        {outcome}
                        {job.lastRunAt
                          ? ` · ${formatOpsRelative(job.lastRunAt)}`
                          : ""}
                        {catalog?.schedule ? ` · ${catalog.schedule}` : ""}
                        {catalog?.wakesNeon ? " · wakes Neon" : ""}
                        {job.detail && problem ? ` · ${job.detail}` : ""}
                      </p>
                    </div>
                    <StatusPill
                      className="shrink-0"
                      status={rowPill.status}
                      label={rowPill.label}
                    />
                  </div>
                  {expanded ? (
                    <div className="border-t border-[var(--ops-border)]">
                      {catalog?.href ? (
                        <p className="px-3 pt-2 text-sm text-[var(--ops-muted)]">
                          <Link
                            href={catalog.href}
                            className="captain-focus-ring font-medium text-[var(--ops-fg)]/80 underline-offset-2 hover:underline"
                          >
                            Open page
                          </Link>
                        </p>
                      ) : null}
                      <JobHistoryBlock job={job} />
                    </div>
                  ) : null}
                </div>
              </Fragment>
            );
          })}
        </div>
      ) : null}

      <ReconcileStrip reconciliation={reconciliation} />
    </section>
  );
}

export function CockpitAttentionPulseGrid({
  attentionQueues,
  earlyAccess,
  tenants,
  support,
  feedback,
  contracts,
  hasPlatformSection,
}: {
  attentionQueues: OpsCockpitAttentionItem[];
  earlyAccess: OpsCockpitEarlyAccessPulse | null;
  tenants: OpsCockpitTenantPulse | null;
  support?: OpsCockpitSupportPulse | null;
  feedback: OpsCockpitFeedbackPulse | null;
  contracts?: OpsCockpitContractsPulse | null;
  hasPlatformSection: boolean;
}) {
  const connectLine = earlyAccess
    ? formatOpsConnectActivationLine(
        earlyAccess.connectActivation ?? emptyOpsConnectActivationCounts(),
      )
    : null;
  const showQueues = attentionQueues.length > 0;
  return (
    <div className={cn("grid gap-4", showQueues && "lg:grid-cols-5")}>
      {showQueues ? (
        <section aria-label="Open queues" className="lg:col-span-3">
          <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
            <CardHeader className="space-y-0.5 px-4 pb-2 pt-3.5">
              <CardTitle className="text-base">Queues</CardTitle>
              <CardDescription>
                Open counts. A sign-in row says what to do.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-4 pb-3.5">
              <ul className="m-0 list-none p-0">
                {attentionQueues.map((item) => (
                  <AttentionRow key={item.id} item={item} />
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      ) : null}

      <div className={cn("flex flex-col gap-4", showQueues && "lg:col-span-2")}>
        {earlyAccess ? (
          <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
            <CardHeader className="space-y-0.5 px-4 pb-2 pt-3.5">
              <CardTitle className="text-sm font-medium">Pulse</CardTitle>
              <CardDescription className="text-sm">
                Early access · counts only
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 px-4 pb-3.5">
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                <PulseMetric
                  value={earlyAccess.signupsLast7d}
                  label="Signups · 7d"
                />
                <PulseMetric
                  value={earlyAccess.emailUnverifiedStuck}
                  label="Unverified >48h"
                  emphasize={earlyAccess.emailUnverifiedStuck > 0}
                />
                <PulseMetric
                  value={earlyAccess.feedbackNew}
                  label="Feedback new"
                  emphasize={earlyAccess.feedbackNew > 0}
                />
                <PulseMetric
                  value={earlyAccess.compedExpiringWithin14d}
                  label="Comped ≤14d"
                  emphasize={earlyAccess.compedExpiringWithin14d > 0}
                />
                <PulseMetric
                  value={earlyAccess.onboardingIncomplete}
                  label="Onboarding"
                />
                <PulseMetric
                  value={earlyAccess.compedActive}
                  label="Comped active"
                />
              </div>

              {connectLine ? (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-t border-[var(--ops-border)] pt-2.5 text-sm text-[var(--ops-muted)]">
                  <span className="font-medium text-[var(--ops-fg)]">
                    Connect
                  </span>
                  <span className="tabular-nums">{connectLine}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-t border-[var(--ops-border)] pt-2.5 text-sm text-[var(--ops-muted)]">
                <span className="font-medium text-[var(--ops-fg)]">
                  Auth 7d
                </span>
                <span className="tabular-nums">
                  {earlyAccess.authFunnel.loginSuccess7d} ok
                  {" · "}
                  {formatAuthFunnelRate(
                    earlyAccess.authFunnel.loginErrorRate7d,
                  )}{" "}
                  errors
                  {" · "}
                  {earlyAccess.authFunnel.signupCompleted7d} signups
                  {" · "}
                  {formatAuthFunnelRate(
                    earlyAccess.authFunnel.signupToVerifiedRate7d,
                  )}{" "}
                  verified
                </span>
              </div>

              {tenants ? (
                <div className="space-y-1.5 border-t border-[var(--ops-border)] pt-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm text-[var(--ops-fg)]">
                      <span className="text-base font-semibold tabular-nums">
                        {tenants.realHouseholdCount}
                      </span>{" "}
                      <span className="text-sm text-[var(--ops-muted)]">
                        households
                      </span>
                    </p>
                    <Link
                      href="/ops/search"
                      className="captain-focus-ring text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                    >
                      Tenants
                    </Link>
                  </div>
                  {tenants.fixtureHouseholdCount > 0 ? (
                    <p className="text-sm text-[var(--ops-muted)]">
                      {tenants.fixtureHouseholdCount} fixtures, not in the count
                    </p>
                  ) : null}
                  {(tenants.byPlan.length > 0 ||
                    tenants.byBillingMode.length > 0) && (
                    <div className="flex flex-wrap gap-1">
                      {tenants.byPlan.map((row) => (
                        <OpsMetricChip key={row.planId} className="text-sm">
                          {planIdShortLabel(row.planId)} · {row.count}
                        </OpsMetricChip>
                      ))}
                      {tenants.byBillingMode.map((row) => (
                        <OpsMetricChip key={row.mode} className="text-sm">
                          {billingModeShortLabel(row.mode)} · {row.count}
                        </OpsMetricChip>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                {support ? (
                  <Link
                    href="/ops/support"
                    className="captain-focus-ring text-[var(--ops-fg)] underline-offset-2 hover:underline"
                  >
                    Support
                    {support.ticketsOpen > 0 ? ` (${support.ticketsOpen})` : ""}
                  </Link>
                ) : null}
                {earlyAccess.feedbackNew > 0 || feedback ? (
                  <Link
                    href={
                      (feedback?.newCount ?? earlyAccess.feedbackNew) > 0
                        ? "/ops/feedback?status=new"
                        : "/ops/feedback"
                    }
                    className="captain-focus-ring text-[var(--ops-fg)] underline-offset-2 hover:underline"
                  >
                    Feedback
                    {(feedback?.newCount ?? earlyAccess.feedbackNew) > 0
                      ? ` (${feedback?.newCount ?? earlyAccess.feedbackNew})`
                      : ""}
                  </Link>
                ) : null}
                {feedback && feedback.contactNew > 0 ? (
                  <Link
                    href="/ops/feedback?source=website"
                    className="captain-focus-ring text-[var(--ops-fg)] underline-offset-2 hover:underline"
                  >
                    Contact ({feedback.contactNew})
                  </Link>
                ) : null}
                {contracts ? (
                  <Link
                    href="/ops/contracts"
                    className="captain-focus-ring text-[var(--ops-fg)] underline-offset-2 hover:underline"
                  >
                    Contracts
                    {contracts.pendingReview > 0
                      ? ` (${contracts.pendingReview})`
                      : ""}
                  </Link>
                ) : null}
                <Link
                  href="/ops/billing"
                  className="captain-focus-ring text-[var(--ops-fg)] underline-offset-2 hover:underline"
                >
                  Grants
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : tenants || feedback ? (
          <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
            <CardHeader className="px-4 pb-2 pt-3.5">
              <CardTitle className="text-sm font-medium">Queues</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 px-4 pb-3.5">
              {tenants ? (
                <div>
                  <p className="text-xl font-semibold tabular-nums text-[var(--ops-fg)]">
                    {tenants.realHouseholdCount}
                  </p>
                  <p className="text-sm text-[var(--ops-muted)]">
                    Real households
                  </p>
                  <Link
                    href="/ops/search"
                    className="captain-focus-ring mt-1.5 inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
                  >
                    Search
                    <ArrowRight className="size-3" aria-hidden />
                  </Link>
                </div>
              ) : null}
              {feedback ? (
                <div className="border-t border-[var(--ops-border)] pt-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <PulseMetric
                      value={feedback.newCount}
                      label="New"
                      emphasize={feedback.newCount > 0}
                    />
                    <PulseMetric
                      value={feedback.triagedCount}
                      label="Triaged"
                    />
                    <PulseMetric value={feedback.totalOpen} label="Open" />
                  </div>
                  <Link
                    href={
                      feedback.newCount > 0
                        ? "/ops/feedback?status=new"
                        : "/ops/feedback"
                    }
                    className="captain-focus-ring mt-2 inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
                  >
                    Inbox
                    <ArrowRight className="size-3" aria-hidden />
                  </Link>
                  {feedback.contactNew > 0 ? (
                    <Link
                      href="/ops/feedback?source=website"
                      className="captain-focus-ring mt-1.5 inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
                    >
                      Contact ({feedback.contactNew})
                      <ArrowRight className="size-3" aria-hidden />
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : !hasPlatformSection ? (
          <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
            <CardHeader className="px-4 py-3.5">
              <CardTitle className="text-sm font-medium">Workspace</CardTitle>
              <CardDescription className="text-sm">
                Open a sidebar section to act.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

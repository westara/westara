"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";

import { OpsLiveConnectPolicyCard } from "@/components/ops/live-connect-policy-card";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsDocsLink } from "@/components/ops/ops-page-docs-links";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsMetricChip } from "@/components/ops/ops-status";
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
import { buildOpsAuditListPath } from "@/lib/ops/ops-audit-filters-shared";
import { OPS_INLINE_DOC_REFS } from "@/lib/ops/ops-docs-shared";
import { buildOpsOpenBankingCountNotes } from "@/lib/ops/ops-open-banking-attention-shared";
import {
  fetchOpsOpenBankingQuery,
  OPS_OPEN_BANKING_QUERY_KEY,
} from "@/lib/ops/ops-open-banking-query-shared";
import {
  OPS_OPEN_BANKING_CAPTAIN_STEPS,
  OPS_OPEN_BANKING_OPTIONAL_CHECKS,
  OPS_OPEN_BANKING_PHASE1_LABELS,
  OPS_OPEN_BANKING_RUNBOOK_SHORT,
  opsOpenBankingGoLiveLead,
} from "@/lib/ops/ops-open-banking-runbook-shared";
import {
  formatOpsNumber,
  formatOpsRelative,
  formatOpsWhen,
} from "@/lib/ops/ops-time-shared";
import {
  buildOpsOpenBankingGuidance,
  buildOpsOpenBankingStatusPills,
  type OpsOpenBankingPlatformSummary,
  type OpsPlatformJobStatus,
  openBankingPlatformStatus,
} from "@/lib/ops/platform-health-shared";
import { cn } from "@/lib/utils";

const BANK_AIS_AUDIT_HREF = buildOpsAuditListPath({
  action: "cron.bank_ais_sync",
  actionCategory: "cron",
  actorEmail: "",
  entityId: "",
  from: "",
  to: "",
});

/**
 * Dedicated Ops page: Open Banking platform posture.
 * Same payload as the Cockpit tile — no IBANs, amounts, or bank names.
 */
export function OpsOpenBankingPlatformPanel({
  hideChrome = false,
}: {
  hideChrome?: boolean;
} = {}) {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_OPEN_BANKING_QUERY_KEY,
    queryFn: fetchOpsOpenBankingQuery,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const summary = data?.openBanking ?? null;
  const cronJob = data?.aisCronJob ?? null;
  const status = summary ? openBankingPlatformStatus(summary) : "warn";
  const guidance = summary ? buildOpsOpenBankingGuidance(summary) : [];

  return (
    <>
      {hideChrome ? null : (
        <OpsPageHeader
          title="Open Banking"
          description="Captains connect on Accounts. File import stays first-class. Radar is kinds and login counts — no IBANs, holders, amounts, or bank brands."
          backHref="/ops"
          actions={
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={
                isFetching ? "Refreshing…" : "Refresh Open Banking status"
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
          <span className="sr-only">Loading Open Banking status…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error && !hideChrome ? (
        <OpsErrorCard
          title="Could not load Open Banking status"
          message={error.message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {!isLoading && !error && !summary ? (
        <Card className="border-[var(--ops-border)]">
          <CardContent className="py-8 text-sm text-[var(--ops-muted)]">
            Open Banking posture not reported for this deployment.
          </CardContent>
        </Card>
      ) : null}

      {!isLoading && !error && summary ? (
        <div className="space-y-4">
          <OpsOpenBankingStatusCard
            summary={summary}
            status={status}
            cronJob={cronJob}
          />
          <OpsLiveConnectPolicyCard family="ais" />
          <OpsOpenBankingRunbookCard
            configured={summary.configured}
            guidance={guidance}
          />
        </div>
      ) : null}
    </>
  );
}

function OpsOpenBankingStatusCard({
  summary,
  status,
  cronJob,
}: {
  summary: OpsOpenBankingPlatformSummary;
  status: ReturnType<typeof openBankingPlatformStatus>;
  cronJob: OpsPlatformJobStatus | null;
}) {
  const pills = buildOpsOpenBankingStatusPills(summary);
  const buckets = summary.topErrorBuckets ?? [];
  const countNotes = buildOpsOpenBankingCountNotes(summary);

  return (
    <Card className="border-[var(--ops-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Open Banking</CardTitle>
        <CardDescription>
          Kinds and login counts. No IBANs or bank names.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill
            status={status === "ok" ? "ok" : "warn"}
            label={status === "ok" ? "Healthy" : "Needs attention"}
          />
          <StatusPill
            status={
              summary.configured
                ? "set"
                : summary.secretsProvider
                  ? "disabled"
                  : "optional_missing"
            }
            label={
              summary.configured
                ? "Aggregator wired"
                : summary.secretsProvider
                  ? "Secrets set · live AIS off"
                  : "No aggregator"
            }
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {pills.map((pill) =>
            pill.tone === "warn" ? (
              <StatusPill key={pill.label} status="warn" label={pill.label} />
            ) : (
              <OpsMetricChip key={pill.label} className="text-sm">
                {pill.label}
              </OpsMetricChip>
            ),
          )}
        </div>

        {buckets.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {buckets.map((bucket) => (
              <OpsMetricChip key={bucket.label} className="text-sm">
                {bucket.label} · {formatOpsNumber(bucket.count)}
              </OpsMetricChip>
            ))}
          </div>
        ) : null}

        {countNotes.length > 0 ? (
          <ul className="m-0 list-none space-y-1.5 border-t border-[var(--ops-border)] pt-3 pl-0">
            {countNotes.map((note) => (
              <li
                key={note.id}
                className="text-sm leading-relaxed text-[var(--ops-muted)]"
              >
                {note.text}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--ops-muted)]">
          {cronJob ? (
            <span>
              Cron{" "}
              {cronJob.lastRunAt ? (
                <span
                  className="tabular-nums text-[var(--ops-fg)]"
                  title={formatOpsWhen(cronJob.lastRunAt)}
                >
                  {formatOpsRelative(cronJob.lastRunAt)}
                </span>
              ) : (
                "not recorded yet"
              )}
              {cronJob.lastRunOutcome === "failure" ? " · last run failed" : ""}
            </span>
          ) : (
            <span>Cron not listed on this report</span>
          )}
          <Link
            href="/ops#jobs"
            className="captain-focus-ring underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
          >
            Jobs
          </Link>
          <Link
            href={BANK_AIS_AUDIT_HREF}
            className="captain-focus-ring underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
          >
            Audit
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

function OpsOpenBankingRunbookCard({
  configured,
  guidance,
}: {
  configured: boolean;
  guidance: readonly string[];
}) {
  return (
    <Card className="border-[var(--ops-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Runbook</CardTitle>
        <CardDescription>{OPS_OPEN_BANKING_RUNBOOK_SHORT}</CardDescription>
        <OpsDocsLink compact refs={OPS_INLINE_DOC_REFS.openBankingRunbook} />
      </CardHeader>
      <CardContent className="space-y-3">
        {guidance.length > 0 ? (
          <p className="text-sm leading-relaxed text-[var(--ops-fg)]">
            {guidance[0]}
          </p>
        ) : null}

        <details
          className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-3 py-2.5"
          open={!configured || undefined}
        >
          <summary className="captain-focus-ring cursor-pointer rounded-sm text-sm font-medium text-[var(--ops-fg)]">
            {configured
              ? "How to go live"
              : "How to go live — no aggregator yet"}
          </summary>
          <div className="mt-2.5 space-y-3 text-sm leading-relaxed text-[var(--ops-muted)]">
            <p>{opsOpenBankingGoLiveLead(configured)}</p>

            <div className="space-y-1">
              <p className="font-medium text-[var(--ops-fg)]">
                What to contract
              </p>
              <p>
                Phase 1 (cash / Giro + savings → Istwerte):{" "}
                <span className="text-[var(--ops-fg)]">
                  {OPS_OPEN_BANKING_PHASE1_LABELS.join(" or ")}
                </span>
                . The aggregator&apos;s AISP licence covers the access.
              </p>
              <p>
                Later: Tink / Powens if coverage needs it. Depot: Comdirect
                REST, WealthAPI, or aggregator holdings — not PSD2 AIS.
              </p>
              <p>
                Wire a thin vendor client only. Domain talks to{" "}
                <code className="font-mono text-sm">
                  AccountAggregationAdapter
                </code>
                . Secrets stay in the vendor module.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-medium text-[var(--ops-fg)]">
                Then a tenant can use it
              </p>
              <ol className="list-decimal space-y-0.5 pl-4">
                {OPS_OPEN_BANKING_CAPTAIN_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p>
                No bank passwords are stored. Consent lasts ~90 days; then{" "}
                <span className="text-[var(--ops-fg)]">Zugang erneuern</span>
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-medium text-[var(--ops-fg)]">
                Optional checks
              </p>
              <ul className="list-disc space-y-0.5 pl-4">
                {OPS_OPEN_BANKING_OPTIONAL_CHECKS.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

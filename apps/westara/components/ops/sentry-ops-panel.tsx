"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink, RefreshCw, Search } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsUptimeRobotLink } from "@/components/ops/ops-uptime-robot-link";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import {
  type OpsStatusKey,
  opsSentryLevelPillKey,
} from "@/lib/ops/ops-status-tone";
import { formatOpsRelative } from "@/lib/ops/ops-time-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";
import {
  buildSentryOpsTips,
  buildSentryRequestIdSearchUrl,
  isValidOpsRequestIdQuery,
  type OpsSentryIssueSummary,
  type OpsSentryPostureReport,
} from "@/lib/ops/sentry-ops-shared";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["ops-sentry-posture"] as const;

function ExternalOpsLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="captain-focus-ring inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden />
    </a>
  );
}

function flagPill(
  ok: boolean,
  okLabel: string,
  failLabel: string,
  failStatus: OpsStatusKey,
) {
  return (
    <StatusPill
      status={ok ? "set" : failStatus}
      label={ok ? okLabel : failLabel}
    />
  );
}

export function OpsSentryPanel() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () =>
      fetchOpsReport<OpsSentryPostureReport>("/api/ops/sentry-posture"),
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const report = data?.report;
  const [requestIdQuery, setRequestIdQuery] = useState("");

  const requestIdHref = useMemo(() => {
    if (!report || !isValidOpsRequestIdQuery(requestIdQuery)) return null;
    return buildSentryRequestIdSearchUrl({
      regionHost: report.regionHost,
      orgSlug: report.orgSlug,
      projectSlug: report.projectSlug,
      requestId: requestIdQuery.trim(),
    });
  }, [report, requestIdQuery]);

  return (
    <>
      <OpsPageHeader
        title="Sentry"
        description="Capture and a requestId jump. Triage stays in Sentry."
        backHref="/ops"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={isFetching ? "Refreshing…" : "Refresh Sentry posture"}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
            <OpsUptimeRobotLink />
          </div>
        }
      />

      {isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading Sentry posture…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error ? (
        <OpsErrorCard
          title="Could not load Sentry posture"
          message={error.message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {report ? (
        <div className="space-y-5">
          <SentryStatus report={report} />
          <RequestIdCard
            query={requestIdQuery}
            onQuery={setRequestIdQuery}
            href={requestIdHref}
            orgConfigured={report.orgConfigured}
          />
          <IssuesCard report={report} />
          <WiringCard report={report} />
          <details className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-2.5">
            <summary className="captain-focus-ring cursor-pointer rounded-sm text-sm font-medium text-[var(--ops-fg)]">
              What stays out
            </summary>
            <ul className="mt-2.5 list-disc space-y-1 pl-4 text-sm leading-relaxed text-[var(--ops-muted)]">
              {report.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}
    </>
  );
}

function SentryStatus({ report }: { report: OpsSentryPostureReport }) {
  const findings = buildSentryOpsTips(report).filter(
    (tip) => tip.severity !== "info",
  );
  const status: OpsHealthStatus =
    report.status === "ok" && findings.length > 0 ? "warn" : report.status;
  const quiet = status === "ok" && findings.length === 0;
  return (
    <section
      aria-label="Sentry status"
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
          detail={status === "ok" ? report.detail : undefined}
        />
        {quiet ? (
          <p className="text-sm text-[var(--ops-muted)]">No action</p>
        ) : null}
      </div>
      {findings.length > 0 ? (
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
      ) : null}
    </section>
  );
}

function RequestIdCard({
  query,
  onQuery,
  href,
  orgConfigured,
}: {
  query: string;
  onQuery: (value: string) => void;
  href: string | null;
  orgConfigured: boolean;
}) {
  const valid = isValidOpsRequestIdQuery(query);
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Request id</CardTitle>
        <CardDescription>
          Paste the Reference id from a toast or error page.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--ops-muted)]"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="a1b2c3d4e5f6g7h8"
              className="pl-8 font-mono text-sm"
              aria-label="Request id"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
            />
          </div>
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium",
                "bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              Open in Sentry
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : (
            <Button size="sm" className="gap-1.5" disabled>
              Open in Sentry
            </Button>
          )}
        </div>
        {valid && !href && !orgConfigured ? (
          <p className="text-sm text-[var(--ops-muted)]">
            Set SENTRY_ORG to open this id in Sentry.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function issueMeta(issue: OpsSentryIssueSummary): string {
  const parts = [
    issue.culprit,
    `${issue.count} events`,
    `${issue.userCount} ${issue.userCount === 1 ? "user" : "users"}`,
    issue.lastSeen ? formatOpsRelative(issue.lastSeen) : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

function IssuesCard({ report }: { report: OpsSentryPostureReport }) {
  const issues = report.recentIssues;
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Unresolved</CardTitle>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {report.deepLinks.issuesUnresolved ? (
              <ExternalOpsLink href={report.deepLinks.issuesUnresolved}>
                Open unresolved
              </ExternalOpsLink>
            ) : null}
            {report.deepLinks.project ? (
              <ExternalOpsLink href={report.deepLinks.project}>
                Project
              </ExternalOpsLink>
            ) : null}
          </div>
        </div>
        <CardDescription>Newest 12.</CardDescription>
      </CardHeader>
      <CardContent>
        {report.issuesFetchError ? (
          <p className="text-sm text-[var(--ops-muted)]">
            The list did not load.
          </p>
        ) : null}
        {issues == null && !report.issuesFetchError ? (
          <p className="text-sm text-[var(--ops-muted)]">
            The live list needs SENTRY_AUTH_TOKEN, SENTRY_ORG, and
            SENTRY_PROJECT. Capture still works with a DSN.
          </p>
        ) : null}
        {issues && issues.length === 0 && !report.issuesFetchError ? (
          <p className="text-sm text-[var(--ops-muted)]">
            No unresolved issues.
          </p>
        ) : null}
        {issues && issues.length > 0 ? (
          <ul className="m-0 list-none divide-y divide-[var(--ops-border)] p-0">
            {issues.map((issue) => (
              <li
                key={issue.id}
                className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill
                      status={opsSentryLevelPillKey(issue.level ?? "")}
                      label={issue.level?.trim() || "Unknown"}
                    />
                    <span className="font-mono text-sm text-[var(--ops-muted)]">
                      {issue.shortId}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium break-words text-[var(--ops-fg)]">
                    {issue.title}
                  </p>
                  <p className="mt-0.5 text-sm break-words text-[var(--ops-muted)]">
                    {issueMeta(issue)}
                  </p>
                </div>
                {issue.permalink ? (
                  <ExternalOpsLink href={issue.permalink}>Open</ExternalOpsLink>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

function WiringCard({ report }: { report: OpsSentryPostureReport }) {
  const dsnMissing = !report.publicDsnConfigured && !report.serverDsnConfigured;
  const dsnFail: OpsStatusKey = dsnMissing
    ? "missing_required"
    : "optional_missing";
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Wiring</CardTitle>
        <CardDescription>
          DSN, org, and the optional Issues token. Values stay in Vercel.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {flagPill(
            report.publicDsnConfigured,
            "Public DSN set",
            "Public DSN unset",
            dsnFail,
          )}
          {flagPill(
            report.serverDsnConfigured,
            "Server DSN set",
            "Server DSN unset",
            dsnFail,
          )}
          {flagPill(
            report.authTokenConfigured,
            "Token set",
            "Token optional",
            "optional_missing",
          )}
        </div>
        <div className="space-y-2">
          <p>
            <span className="text-[var(--ops-muted)]">Org · </span>
            <span className="font-mono">{report.orgSlug ?? "Not set"}</span>
          </p>
          <p>
            <span className="text-[var(--ops-muted)]">Project · </span>
            <span className="font-mono">{report.projectSlug ?? "Not set"}</span>
          </p>
          <p>
            <span className="text-[var(--ops-muted)]">Host · </span>
            <span className="font-mono">{report.regionHost}</span>
          </p>
          <p>
            <span className="text-[var(--ops-muted)]">Environment · </span>
            <span className="font-mono">{report.environment ?? "Not set"}</span>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

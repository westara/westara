"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import {
  CockpitConnectorsStrip,
  CockpitSkeleton,
  CockpitStatusHero,
  ReconcileStrip,
  SectionHeading,
  StackTileCard,
} from "@/components/ops/ops-cockpit-panel-parts";
import {
  CockpitAttentionPulseGrid,
  CockpitImportSection,
  CockpitJobsSection,
} from "@/components/ops/ops-cockpit-sections";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsUptimeRobotLink } from "@/components/ops/ops-uptime-robot-link";
import { Button } from "@/components/ui/button";
import {
  fetchOpsCockpitQuery,
  OPS_COCKPIT_QUERY_KEY,
} from "@/lib/ops/ops-cockpit-query-shared";
import {
  buildStackStatusCounts,
  cockpitFreshness,
  jobsAreQuiet,
  sortStackTilesForDisplay,
} from "@/lib/ops/ops-cockpit-shared";
import { opsCockpitRollupPill } from "@/lib/ops/ops-status-tone";
import { cn } from "@/lib/utils";

export function OpsCockpitPanel() {
  const [jobsExpanded, setJobsExpanded] = useState(false);
  const [stackExpanded, setStackExpanded] = useState(false);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_COCKPIT_QUERY_KEY,
    queryFn: fetchOpsCockpitQuery,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "r" && event.key !== "R") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      void refetch();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refetch]);

  const report = data?.report;

  // Initial load + browser hashchange (e.g. /ops#jobs, attention CTAs).
  useEffect(() => {
    if (typeof window === "undefined") return;
    function scrollToHash() {
      const hash = window.location.hash.replace(/^#/, "");
      if (!hash) return;
      requestAnimationFrame(() => {
        document
          .getElementById(hash)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    if (report) scrollToHash();
    window.addEventListener("hashchange", scrollToHash);
    return () => window.removeEventListener("hashchange", scrollToHash);
  }, [report]);

  const attentionActionable =
    report?.attention.filter((item) => item.severity !== "ok") ?? [];
  const attentionQueues =
    report?.attention.filter((item) => item.severity === "ok") ?? [];
  const stackSorted = report?.stack
    ? sortStackTilesForDisplay(report.stack)
    : [];
  const hasStackIssues = stackSorted.some((t) => t.status !== "ok");
  const stackCounts = buildStackStatusCounts(stackSorted);
  const freshness = report ? cockpitFreshness(report.generatedAt) : "live";
  const quietJobs = jobsAreQuiet(report?.jobs);
  const rollup = report
    ? opsCockpitRollupPill(
        report.overallStatus,
        report.stack?.map((tile) => ({
          status: tile.status,
          detail: tile.detail,
        })) ?? [{ status: "ok", detail: "Not reported" }],
        { ok: "OK", warn: "Warn", error: "Error" },
      )
    : null;

  const degradedTiles = stackSorted.filter((t) => t.status !== "ok");
  const listed = new Set(
    attentionActionable.flatMap((item) => [item.title, item.detail]),
  );
  const unlistedDegraded = degradedTiles.filter(
    (tile) => !listed.has(tile.label) && !listed.has(tile.detail),
  );
  const stackTilesToShow = stackExpanded ? stackSorted : unlistedDegraded;
  const showStackGrid = stackTilesToShow.length > 0;

  return (
    <>
      <OpsPageHeader
        title="Cockpit"
        description="Stack health and queues."
        actions={
          <>
            <OpsUptimeRobotLink />
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={
                isFetching ? "Refreshing…" : "Refresh cockpit. Press R."
              }
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </>
        }
      />

      {isLoading ? <CockpitSkeleton /> : null}
      {error ? (
        <div className="mb-5">
          <OpsErrorCard
            title="Could not load cockpit"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        </div>
      ) : null}

      {report ? (
        <div className="space-y-5">
          <CockpitStatusHero
            overallStatus={report.overallStatus}
            pillStatus={rollup?.status ?? "unknown"}
            pillLabel={rollup?.label ?? "Unchecked"}
            overallSummary={report.overallSummary}
            generatedAt={report.generatedAt}
            version={report.version}
            release={report.release}
            freshness={freshness}
            findings={attentionActionable}
            stackCounts={stackCounts}
          />

          {report.connectors && report.connectors.length > 0 ? (
            <CockpitConnectorsStrip rows={report.connectors} />
          ) : null}

          {/* ── Stack ── */}
          {stackSorted.length > 0 ? (
            <section aria-label="Tech stack">
              <SectionHeading
                title="Stack"
                hint={
                  stackExpanded
                    ? "Every system"
                    : hasStackIssues
                      ? "Quiet systems stay hidden"
                      : `${stackCounts.total} systems quiet`
                }
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-9 text-sm text-[var(--ops-muted)] sm:h-8"
                    onClick={() => setStackExpanded((v) => !v)}
                  >
                    {stackExpanded
                      ? "Hide"
                      : hasStackIssues
                        ? "Show all"
                        : "Show tiles"}
                  </Button>
                }
              />
              {showStackGrid ? (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {stackTilesToShow.map((tile) => (
                    <StackTileCard
                      key={tile.id}
                      tile={tile}
                      deprioritized={hasStackIssues && tile.status === "ok"}
                    />
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {report.importHealth ? (
            <CockpitImportSection importHealth={report.importHealth} />
          ) : null}

          {report.jobs && report.jobs.length > 0 ? (
            <CockpitJobsSection
              jobs={report.jobs}
              quietJobs={quietJobs}
              jobsExpanded={jobsExpanded}
              onToggleExpanded={() => setJobsExpanded((v) => !v)}
              expandedJobId={expandedJobId}
              onExpandedJobIdChange={setExpandedJobId}
              reconciliation={report.reconciliation}
            />
          ) : report.reconciliation ? (
            <section aria-label="Fleet reconcile">
              <SectionHeading title="Jobs" hint="Fleet reconcile" />
              <ReconcileStrip reconciliation={report.reconciliation} />
            </section>
          ) : null}

          <CockpitAttentionPulseGrid
            attentionQueues={attentionQueues}
            earlyAccess={report.earlyAccess}
            tenants={report.tenants}
            support={report.support}
            feedback={report.feedback}
            contracts={report.contracts}
            hasPlatformSection={report.sections.platform}
          />
        </div>
      ) : null}
    </>
  );
}

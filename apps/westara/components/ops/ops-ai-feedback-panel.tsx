"use client";

import { useQuery } from "@tanstack/react-query";

import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AiFeedbackReasonCategory } from "@/lib/captain/ai/ai-answer-feedback-shared";
import type {
  AiFeedbackOpsReport,
  AiFeedbackOpsWindowSummary,
} from "@/lib/ops/ai-answer-feedback-ops-shared";
import { OPS_AI_FEEDBACK_QUERY_KEY } from "@/lib/ops/ops-ai-query-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { formatOpsNumber, formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";

const TASK_LABELS: Record<string, string> = {
  chat: "Ask",
  explain_kpi: "Explain KPI",
  insights: "Insights",
  overview_insights: "Übersicht",
};

const REASON_LABELS: Record<AiFeedbackReasonCategory, string> = {
  wrong_number: "Wrong number",
  wrong_scope: "Wrong scope",
  not_helpful: "Not helpful",
  other: "Other",
};

function formatShare(share: number | null): string {
  if (share == null) return "—";
  return `${formatOpsNumber(share * 100, { maximumFractionDigits: 1 })}\u00a0%`;
}

function WindowTable({ summary }: { summary: AiFeedbackOpsWindowSummary }) {
  const active = summary.byTask.filter((row) => row.total > 0);

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium text-[var(--ops-fg)]">
        Last {summary.windowDays} days
      </h3>
      <OpsTableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Task</TableHead>
              <TableHead className="text-right">Up</TableHead>
              <TableHead className="text-right">Down</TableHead>
              <TableHead className="text-right">Down share</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {active.map((row) => (
              <TableRow key={row.task}>
                <TableCell>{TASK_LABELS[row.task] ?? row.task}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.up}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.down}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatShare(row.downShare)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </OpsTableFrame>
    </section>
  );
}

function RecentTable({ report }: { report: AiFeedbackOpsReport }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium text-[var(--ops-fg)]">
        Latest {report.recent.length}
      </h3>
      <OpsTableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Task</TableHead>
              <TableHead>Rating</TableHead>
              <TableHead>Fingerprint</TableHead>
              <TableHead>Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.recent.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="whitespace-nowrap text-[var(--ops-muted)]">
                  {formatOpsWhen(entry.createdAt)}
                </TableCell>
                <TableCell>{TASK_LABELS[entry.task] ?? entry.task}</TableCell>
                <TableCell>
                  <StatusPill
                    status={entry.rating === "up" ? "ok" : "warn"}
                    label={entry.rating === "up" ? "Up" : "Down"}
                  />
                </TableCell>
                <TableCell className="font-mono text-sm">
                  {entry.fingerprintHash}
                </TableCell>
                <TableCell className="max-w-[16rem]">
                  {entry.reasonCategory
                    ? REASON_LABELS[entry.reasonCategory]
                    : entry.reasonNoteTruncated
                      ? entry.reasonNoteTruncated
                      : "—"}
                  {entry.reasonNoteMayContainPersonalData ? (
                    <span className="mt-1 block text-[var(--ops-muted)]">
                      Note truncated. It may contain personal data.
                    </span>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </OpsTableFrame>
    </section>
  );
}

export function OpsAiFeedbackPanel() {
  const query = useQuery({
    queryKey: OPS_AI_FEEDBACK_QUERY_KEY,
    queryFn: () => fetchOpsReport<AiFeedbackOpsReport>("/api/ops/ai-feedback"),
  });

  const report = query.data?.report;
  const activeWindows =
    report?.windows.filter((summary) => summary.totals.total > 0) ?? [];
  const quiet =
    report != null && activeWindows.length === 0 && report.recent.length === 0;

  return (
    <Card className={OPS_CARD_CLASS} data-testid="ops-ai-feedback-panel">
      <CardContent className="space-y-6 pt-5">
        {query.isError ? (
          <OpsErrorCard
            title="Could not load AI thumbs"
            message={
              query.error instanceof Error
                ? query.error.message
                : "Unknown error"
            }
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        ) : null}
        {query.isPending ? (
          <p className="text-sm text-[var(--ops-muted)]" role="status">
            Loading…
          </p>
        ) : null}
        {report && quiet ? (
          <OpsEmptyState
            title="No AI thumbs yet"
            message="Ask, Explain, insights, and Übersicht show up here after a captain votes."
            compact
          />
        ) : null}
        {report && !quiet ? (
          <>
            <div className="flex flex-wrap gap-2">
              {report.windows.map((summary) => (
                <OpsMetricChip key={summary.windowDays} className="text-sm">
                  {summary.windowDays} days{" "}
                  <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                    {summary.totals.total}
                  </span>
                  <span className="ml-1">
                    · down {formatShare(summary.totals.downShare)}
                  </span>
                </OpsMetricChip>
              ))}
            </div>
            {activeWindows.length > 0 ? (
              <div className="grid gap-6 lg:grid-cols-2">
                {activeWindows.map((summary) => (
                  <WindowTable key={summary.windowDays} summary={summary} />
                ))}
              </div>
            ) : null}
            {report.recent.length > 0 ? <RecentTable report={report} /> : null}
            {report.skippedInvalidRows > 0 ? (
              <p className="text-sm text-[var(--ops-muted)]">
                Skipped {report.skippedInvalidRows} audit rows with invalid
                metadata.
              </p>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

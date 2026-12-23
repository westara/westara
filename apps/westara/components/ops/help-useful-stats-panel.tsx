"use client";

import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  ExternalLink,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { ReactNode } from "react";

import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsMetricChip } from "@/components/ops/ops-status";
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
import {
  emptyHelpUsefulStatsSnapshot,
  formatHelpUsefulNoRate,
  type HelpUsefulStatsSnapshot,
} from "@/lib/ops/help-useful-stats-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";

export const OPS_HELP_USEFUL_STATS_QUERY_KEY = [
  "ops-help-useful-stats",
] as const;

/**
 * Help & Learn thumbs summary for Ops.
 * Aggregate counts only — not free-text feedback.
 */
export function OpsHelpUsefulStatsPanel({
  embedded = false,
}: {
  /** Page header already titled the tab — skip the inner card chrome. */
  embedded?: boolean;
}) {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_HELP_USEFUL_STATS_QUERY_KEY,
    queryFn: () =>
      fetchOpsReport<HelpUsefulStatsSnapshot>("/api/ops/help-useful?top=15"),
  });

  const report = data?.report ?? emptyHelpUsefulStatsSnapshot();

  return (
    <Card className={OPS_CARD_CLASS}>
      {embedded ? null : (
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen
                className="size-4 text-[var(--ops-muted)]"
                aria-hidden
              />
              Help guide votes
            </CardTitle>
            <CardDescription>
              Ja / Eher nicht on Help & Learn and the public help pages
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 shrink-0"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
              aria-hidden
            />
            Refresh
          </Button>
        </CardHeader>
      )}
      <CardContent className={embedded ? "space-y-4 pt-5" : "space-y-4"}>
        {error ? (
          <OpsErrorCard
            title="Could not load guide votes"
            message={error instanceof Error ? error.message : "Unknown error"}
            onRetry={() => void refetch()}
          />
        ) : null}

        {isLoading && !data ? (
          <p className="captain-type-meta text-[var(--ops-muted)]">Loading…</p>
        ) : null}

        {!error ? (
          <>
            <div className="flex flex-wrap gap-2">
              <OpsMetricChip>
                Votes{" "}
                <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                  {report.totalVotes}
                </span>
              </OpsMetricChip>
              <OpsMetricChip>
                Guides{" "}
                <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                  {report.guideCount}
                </span>
              </OpsMetricChip>
              <OpsMetricChip>
                Helpful{" "}
                <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                  {report.yesVotes}
                </span>
              </OpsMetricChip>
              <OpsMetricChip>
                Not helpful{" "}
                <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                  {report.noVotes}
                </span>
              </OpsMetricChip>
            </div>

            {report.totalVotes === 0 ? (
              <OpsEmptyState
                title="No guide votes yet"
                message="Ja or Eher nicht under each Help & Learn article, and yes or no on the public help pages"
                compact
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <GuideVotesTable
                  title="Needs attention"
                  icon={<ThumbsDown className="size-3.5" aria-hidden />}
                  empty="No not-helpful votes yet"
                  rows={report.leastHelpful}
                  emphasize="no"
                />
                <GuideVotesTable
                  title="Most helpful"
                  icon={<ThumbsUp className="size-3.5" aria-hidden />}
                  empty="No helpful votes yet"
                  rows={report.mostHelpful}
                  emphasize="yes"
                />
              </div>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

const SAFE_HELP_SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

function helpArticleHref(itemId: string): string | null {
  const cleaned = itemId.trim().replace(/^\/?help\//, "");
  if (!SAFE_HELP_SLUG.test(cleaned)) return null;
  return `https://www.westara.io/help/${encodeURIComponent(cleaned)}`;
}

function GuideVotesTable({
  title,
  icon,
  empty,
  rows,
  emphasize,
}: {
  title: string;
  icon: ReactNode;
  empty: string;
  rows: HelpUsefulStatsSnapshot["leastHelpful"];
  emphasize: "yes" | "no";
}) {
  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-sm font-medium text-[var(--ops-fg)]">
        {icon}
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="captain-type-meta text-[var(--ops-muted)]">{empty}</p>
      ) : (
        <div className="ops-phone-stack overflow-x-auto rounded-lg border border-border/50">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[50%]">Guide</TableHead>
                <TableHead className="text-right tabular-nums">Yes</TableHead>
                <TableHead className="text-right tabular-nums">No</TableHead>
                <TableHead className="text-right tabular-nums">
                  {emphasize === "no" ? "No %" : "Total"}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const href = helpArticleHref(row.itemId);
                return (
                  <TableRow key={row.itemId}>
                    <TableCell className="break-all font-mono text-sm">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="captain-focus-ring inline-flex items-center gap-1.5 text-[var(--ops-fg)] underline-offset-2 hover:underline"
                        >
                          <span>{row.itemId}</span>
                          <ExternalLink
                            className="size-3 shrink-0 text-[var(--ops-muted)]"
                            aria-hidden
                          />
                        </a>
                      ) : (
                        row.itemId
                      )}
                    </TableCell>
                    <TableCell
                      data-label="Yes"
                      className="text-right tabular-nums text-[var(--ops-muted)]"
                    >
                      {row.yesCount}
                    </TableCell>
                    <TableCell
                      data-label="No"
                      className="text-right tabular-nums text-[var(--ops-muted)]"
                    >
                      {row.noCount}
                    </TableCell>
                    <TableCell
                      data-label={emphasize === "no" ? "No %" : "Total"}
                      className="text-right tabular-nums text-[var(--ops-muted)]"
                    >
                      {emphasize === "no"
                        ? formatHelpUsefulNoRate(row.noRate)
                        : row.total}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import {
  OpsDetailSheet,
  OpsSheetCodeBlock,
  OpsSheetEmpty,
  OpsSheetError,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  countAuditEntriesByCategory,
  groupedOperatorAuditActions,
  isMfaAuditAction,
  isStaffAuditAction,
  OPS_AUDIT_CATEGORY_LABELS,
  type OpsAuditActionCategory,
} from "@/lib/ops/operator-audit-groups-shared";
import type { OpsAuditLogRow } from "@/lib/ops/operator-audit-shared";
import { CRON_AUDIT_ACTIONS } from "@/lib/ops/operator-audit-shared";
import {
  buildOpsAuditApiQuery,
  buildOpsAuditListPath,
  type OpsAuditFilters,
  parseOpsAuditDetailId,
  parseOpsAuditFiltersFromSearchParams,
} from "@/lib/ops/ops-audit-filters-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import {
  OPS_CARD_CLASS,
  OPS_TOOLBAR_OUTLINE_LINK_CLASS,
} from "@/lib/ops/ops-ui-shared";
import { cn } from "@/lib/utils";

type OpsAuditViewerPanelProps = {
  canExportAudit?: boolean;
  canViewCronAudit?: boolean;
};

export function OpsAuditViewerPanel({
  canExportAudit = false,
  canViewCronAudit = false,
}: OpsAuditViewerPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeFilters = useMemo(
    () => parseOpsAuditFiltersFromSearchParams(searchParams),
    [searchParams],
  );
  const selectedId = useMemo(
    () => parseOpsAuditDetailId(searchParams),
    [searchParams],
  );
  const sheetOpen = selectedId != null;

  const urlFilterKey = useMemo(
    () => buildOpsAuditListPath(activeFilters),
    [activeFilters],
  );

  const [draftState, setDraftState] = useState(() => ({
    key: urlFilterKey,
    filters: activeFilters,
  }));
  if (draftState.key !== urlFilterKey) {
    setDraftState({ key: urlFilterKey, filters: activeFilters });
  }
  const draft = draftState.filters;
  const setDraft = (
    next: OpsAuditFilters | ((prev: OpsAuditFilters) => OpsAuditFilters),
  ) => {
    setDraftState((prev) => {
      const base = prev.key === urlFilterKey ? prev.filters : activeFilters;
      const filters = typeof next === "function" ? next(base) : next;
      return { key: urlFilterKey, filters };
    });
  };

  const replaceFilters = (
    next: OpsAuditFilters,
    options?: { id?: number | null },
  ) => {
    const nextId = options && "id" in options ? options.id : selectedId;
    router.replace(buildOpsAuditListPath(next, { id: nextId }), {
      scroll: false,
    });
  };

  const queryString = useMemo(
    () => buildOpsAuditApiQuery(activeFilters, "100"),
    [activeFilters],
  );
  const exportQueryString = useMemo(
    () => buildOpsAuditApiQuery(activeFilters, "5000"),
    [activeFilters],
  );

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["ops-audit", queryString],
    queryFn: () =>
      fetchOpsJson<{ entries: OpsAuditLogRow[] }>(
        `/api/ops/audit${queryString}`,
      ),
  });

  const {
    data: detailData,
    isLoading: detailLoading,
    error: detailError,
  } = useQuery({
    queryKey: ["ops-audit-detail", selectedId],
    enabled: sheetOpen && selectedId != null,
    queryFn: () =>
      fetchOpsJson<{ entry: OpsAuditLogRow }>(`/api/ops/audit/${selectedId}`),
  });

  const entries = data?.entries ?? [];
  const categoryCounts = useMemo(
    () => countAuditEntriesByCategory(data?.entries ?? []),
    [data?.entries],
  );
  const groupedActions = useMemo(() => {
    const groups = groupedOperatorAuditActions();
    // Data dropdown only for platform/super_admin (same gate as Data/Cron chips).
    if (canViewCronAudit) return groups;
    return groups.filter((group) => group.label !== "Data (staff dogfood)");
  }, [canViewCronAudit]);

  function applyCategory(category: OpsAuditActionCategory) {
    if (category === "all") {
      const next = {
        ...activeFilters,
        action: "",
        actionCategory: "",
      };
      setDraft(next);
      replaceFilters(next);
      return;
    }
    const next = {
      ...activeFilters,
      action: "",
      actionCategory: category,
    };
    setDraft(next);
    replaceFilters(next);
  }

  return (
    <>
      <OpsPageHeader
        title="Audit"
        backHref="/ops"
        description="Privileged ops actions · staff data trail under Data · every view is recorded."
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={isFetching}
            aria-label={isFetching ? "Refreshing…" : "Refresh audit log"}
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

      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-base">Filters</CardTitle>
            <CardDescription>
              Scope depends on your staff role — support sees tenant actions
              only; platform/super_admin also see cron.* and staff data.*
              dogfood trails.
            </CardDescription>
          </div>
          {canExportAudit ? (
            <a
              href={`/api/ops/audit/export${exportQueryString}`}
              download
              className={cn(
                "captain-focus-ring",
                OPS_TOOLBAR_OUTLINE_LINK_CLASS,
              )}
            >
              <Download className="size-3.5" aria-hidden />
              Export CSV
            </a>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={
                activeFilters.actionCategory === "" ? "default" : "outline"
              }
              onClick={() => applyCategory("all")}
            >
              All
            </Button>
            {(["staff", "mfa", "tenant", "billing", "platform"] as const).map(
              (category) => (
                <Button
                  key={category}
                  type="button"
                  size="sm"
                  variant={
                    activeFilters.actionCategory === category
                      ? "default"
                      : "outline"
                  }
                  onClick={() => applyCategory(category)}
                >
                  {OPS_AUDIT_CATEGORY_LABELS[category]}
                  {categoryCounts[category] > 0
                    ? ` (${categoryCounts[category]})`
                    : ""}
                </Button>
              ),
            )}
            {canViewCronAudit ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    activeFilters.actionCategory === "data"
                      ? "default"
                      : "outline"
                  }
                  onClick={() => applyCategory("data")}
                >
                  Data
                  {categoryCounts.data > 0 ? ` (${categoryCounts.data})` : ""}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    activeFilters.actionCategory === "cron"
                      ? "default"
                      : "outline"
                  }
                  onClick={() => applyCategory("cron")}
                >
                  Cron
                  {categoryCounts.cron > 0 ? ` (${categoryCounts.cron})` : ""}
                </Button>
              </>
            ) : null}
          </div>

          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              replaceFilters(draft);
            }}
          >
            <select
              value={draft.action}
              onChange={(event) => {
                setDraft((prev) => ({
                  ...prev,
                  action: event.target.value,
                  actionCategory: "",
                }));
              }}
              className="h-9 max-w-[280px] rounded-md border border-[var(--ops-border)] bg-transparent px-3 text-sm text-[var(--ops-fg)]"
              aria-label="Action filter"
            >
              <option value="">All actions</option>
              {groupedActions.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.actions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ))}
              {canViewCronAudit ? (
                <optgroup label="Cron">
                  {CRON_AUDIT_ACTIONS.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            <Input
              value={draft.actorEmail}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  actorEmail: event.target.value,
                }))
              }
              placeholder="Actor email"
              aria-label="Actor email"
              autoComplete="off"
              spellCheck={false}
              className="max-w-[200px]"
            />
            <Input
              value={draft.entityId}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  entityId: event.target.value,
                }))
              }
              placeholder="Target UUID"
              aria-label="Target UUID"
              autoComplete="off"
              spellCheck={false}
              className="max-w-[280px] font-mono text-sm"
            />
            <LocaleDateInput
              value={draft.from}
              onChange={(from) => setDraft((prev) => ({ ...prev, from }))}
              className="h-9 rounded-md border border-[var(--ops-border)] bg-transparent px-2.5 text-sm text-[var(--ops-fg)]"
              wrapperClassName="w-full sm:w-[11.25rem] sm:shrink-0"
              aria-label="From date"
            />
            <LocaleDateInput
              value={draft.to}
              onChange={(to) => setDraft((prev) => ({ ...prev, to }))}
              className="h-9 rounded-md border border-[var(--ops-border)] bg-transparent px-2.5 text-sm text-[var(--ops-fg)]"
              wrapperClassName="w-full sm:w-[11.25rem] sm:shrink-0"
              aria-label="To date"
            />
            <Button type="submit" size="sm">
              Apply
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className={cn(OPS_CARD_CLASS, "mt-6")}>
        <CardHeader>
          <CardTitle>Entries</CardTitle>
          <CardDescription>
            {isLoading
              ? "Loading…"
              : `${entries.length} row${entries.length === 1 ? "" : "s"}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <OpsErrorCard
              title="Could not load audit log"
              message={error.message}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          ) : null}
          {entries.length > 0 ? (
            <OpsTableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Summary</TableHead>
                    <TableHead className="text-right">Detail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell
                        data-label="When"
                        className="text-sm text-[var(--ops-muted)]"
                      >
                        {formatOpsWhen(row.createdAt)}
                      </TableCell>
                      <TableCell data-label="Actor" className="text-sm">
                        {row.actorEmail ?? row.actorUserId ?? "—"}
                      </TableCell>
                      <TableCell data-label="Action">
                        <OpsMetricChip
                          className={cn(
                            "font-mono text-sm",
                            isStaffAuditAction(row.action) &&
                              "border-[var(--ops-badge-staff-border)] text-[var(--ops-badge-staff-fg)]",
                            isMfaAuditAction(row.action) &&
                              "border-[var(--ops-badge-mfa-border)] text-[var(--ops-badge-mfa-fg)]",
                          )}
                        >
                          {row.action}
                        </OpsMetricChip>
                      </TableCell>
                      <TableCell
                        data-label="Target"
                        className="break-all font-mono text-sm text-[var(--ops-muted)]"
                      >
                        {row.entityId ?? "—"}
                      </TableCell>
                      <TableCell
                        data-label="Summary"
                        className="text-sm text-[var(--ops-muted)]"
                      >
                        {row.metadataSummary}
                      </TableCell>
                      <TableCell data-label="Detail" className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            replaceFilters(activeFilters, { id: row.id })
                          }
                        >
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </OpsTableFrame>
          ) : !isLoading && !error ? (
            <OpsEmptyState
              title="No audit entries"
              message="No operator actions match these filters."
            />
          ) : null}
        </CardContent>
      </Card>

      <OpsDetailSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          if (!open) replaceFilters(activeFilters, { id: null });
        }}
        title="Audit entry"
        description="Operator action record — summary and full metadata."
        size="xl"
        loading={detailLoading}
        contentClassName="space-y-4"
      >
        {detailError ? <OpsSheetError message={detailError.message} /> : null}
        {!detailLoading && !detailError && !detailData?.entry ? (
          <OpsSheetEmpty message="Audit entry not found." />
        ) : null}
        {detailData?.entry ? (
          <>
            <OpsSheetSummary>
              <OpsSheetMetaList>
                <OpsSheetMetaItem label="When">
                  {formatOpsWhen(detailData.entry.createdAt)}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Actor">
                  {detailData.entry.actorEmail ??
                    detailData.entry.actorUserId ??
                    "—"}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Action">
                  <OpsMetricChip
                    className={cn(
                      "font-mono text-sm",
                      isStaffAuditAction(detailData.entry.action) &&
                        "border-[var(--ops-badge-staff-border)] text-[var(--ops-badge-staff-fg)]",
                      isMfaAuditAction(detailData.entry.action) &&
                        "border-[var(--ops-badge-mfa-border)] text-[var(--ops-badge-mfa-fg)]",
                    )}
                  >
                    {detailData.entry.action}
                  </OpsMetricChip>
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Target">
                  {detailData.entry.entityId ? (
                    <span className="font-mono text-sm">
                      {detailData.entry.entityId}
                    </span>
                  ) : (
                    "—"
                  )}
                </OpsSheetMetaItem>
                {detailData.entry.metadataSummary ? (
                  <OpsSheetMetaItem label="Summary">
                    {detailData.entry.metadataSummary}
                  </OpsSheetMetaItem>
                ) : null}
              </OpsSheetMetaList>
            </OpsSheetSummary>
            <div className="space-y-2">
              <p className="text-sm font-medium text-[var(--ops-muted)]">
                Full metadata
              </p>
              <OpsSheetCodeBlock>
                {JSON.stringify(detailData.entry, null, 2)}
              </OpsSheetCodeBlock>
            </div>
          </>
        ) : null}
      </OpsDetailSheet>
    </>
  );
}

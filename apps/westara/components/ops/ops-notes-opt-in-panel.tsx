"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { OpsMarketingNotesCard } from "@/components/ops/marketing-notes-card";
import {
  OpsDetailSheet,
  OpsSheetEmpty,
  OpsSheetError,
} from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { copyOpsText } from "@/components/ops/staff-mfa-copy";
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
import type {
  NotesOptInDetailView,
  NotesOptInListStatus,
  NotesOptInOverview,
} from "@/lib/ops/notes-opt-in-overview-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<NotesOptInListStatus | "none", string> = {
  confirmed: "Confirmed",
  pending: "Pending",
  withdrawn: "Withdrawn",
  none: "None",
};

const METHOD_LABEL: Record<string, string> = {
  in_app_verified: "In-app verified",
  doi_mail: "Confirmation email",
  account_verification: "Account link",
};

const SOURCE_LABEL: Record<string, string> = {
  signup: "Sign-up",
  onboarding: "Onboarding",
  profile: "Profile",
  unsubscribe: "Unsubscribe link",
  email_change: "Email change",
};

const CHANNEL_LABEL = {
  profile: "Profile",
  unsubscribe: "Unsubscribe link",
} as const;

const ACTION_LABEL: Record<string, string> = {
  "comms.email_consent": "Opt-in",
  "comms.email_confirm": "Confirmed",
  "comms.email_withdraw": "Withdrawn",
  "comms.email_prompt_dismiss": "Prompt dismissed",
};

function labelOf(map: Record<string, string>, key: string | null): string {
  if (!key) return "—";
  return map[key] ?? key;
}

function shortId(userId: string): string {
  return userId.slice(0, 8);
}

export function OpsNotesOptInPanel({
  canPublish = false,
}: {
  canPublish?: boolean;
} = {}) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"" | NotesOptInListStatus>("");
  const [userId, setUserId] = useState<string | null>(null);

  const queryString = `?page=${page}${status ? `&status=${status}` : ""}`;
  const list = useQuery({
    queryKey: ["ops-notes-opt-in", queryString],
    queryFn: () =>
      fetchOpsJson<NotesOptInOverview>(
        `/api/ops/comms/notes-opt-in${queryString}`,
      ),
  });

  const detail = useQuery({
    queryKey: ["ops-notes-opt-in-detail", userId],
    enabled: Boolean(userId),
    queryFn: () =>
      fetchOpsJson<{ entry: NotesOptInDetailView }>(
        `/api/ops/comms/notes-opt-in/${userId}`,
      ),
  });

  const data = list.data;
  const closeDetail = () => {
    setUserId(null);
    queryClient.removeQueries({ queryKey: ["ops-notes-opt-in-detail"] });
  };

  function refreshAll() {
    void list.refetch();
    void queryClient.invalidateQueries({ queryKey: ["ops-notes-audience"] });
  }

  return (
    <div className="space-y-4" data-testid="ops-notes-opt-in">
      <OpsMarketingNotesCard canPublish={canPublish} />

      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-2">
          <div className="space-y-1">
            <CardTitle className="text-base">Consent ledger</CardTitle>
            <CardDescription>
              Confirmed, pending, and withdrawn opt-ins. Email addresses stay
              hidden until you open a row.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={list.isFetching}
            onClick={refreshAll}
          >
            <RefreshCw
              className={cn("size-3.5", list.isFetching && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {list.isLoading && !data ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Loading consent ledger…
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <OpsMetricChip>
                  Confirmed · {data?.totals.confirmed ?? 0}
                </OpsMetricChip>
                <OpsMetricChip>
                  Pending · {data?.totals.pending ?? 0}
                </OpsMetricChip>
                <OpsMetricChip>
                  Withdrawn · {data?.totals.withdrawn ?? 0}
                </OpsMetricChip>
              </div>

              {data ? (
                <div className="grid gap-4 md:grid-cols-3">
                  <Breakdown title="Consent version" rows={data.byVersion} />
                  <Breakdown
                    title="Confirmation method"
                    rows={data.byMethod.map((row) => ({
                      key: labelOf(METHOD_LABEL, row.key),
                      count: row.count,
                    }))}
                  />
                  <Breakdown
                    title="Source"
                    rows={data.bySource.map((row) => ({
                      key: labelOf(SOURCE_LABEL, row.key),
                      count: row.count,
                    }))}
                  />
                </div>
              ) : null}

              {data ? (
                <div>
                  <p className="mb-2 text-sm font-medium">Last 12 weeks</p>
                  <ul className="grid gap-1 sm:grid-cols-2">
                    {data.trend.map((point) => (
                      <li
                        key={point.weekStart}
                        className="flex flex-wrap justify-between gap-2 text-sm text-[var(--ops-muted)]"
                      >
                        <span>{formatOpsWhen(point.weekStart)}</span>
                        <span className="font-mono text-xs tabular-nums">
                          {point.confirmed} confirmed · {point.pending} pending
                          · {point.withdrawn} withdrawn
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Entries</CardTitle>
            <CardDescription>
              Page {data?.page ?? page}
              {data ? ` of ${data.pageCount}` : ""}
            </CardDescription>
          </div>
          <OpsSelect<"" | NotesOptInListStatus>
            size="sm"
            align="end"
            value={status}
            aria-label="Filter consent status"
            className="min-w-[8.5rem]"
            onValueChange={(next) => {
              setPage(1);
              setStatus(next);
            }}
            options={[
              { value: "", label: "All" },
              { value: "confirmed", label: "Confirmed" },
              { value: "pending", label: "Pending" },
              { value: "withdrawn", label: "Withdrawn" },
            ]}
          />
        </CardHeader>
        <CardContent className="space-y-3">
          {list.error ? (
            <OpsErrorCard
              title="Could not load consent ledger"
              message={list.error.message}
              onRetry={() => void list.refetch()}
              retrying={list.isFetching}
            />
          ) : null}
          {list.isLoading && !data ? (
            <p className="text-sm text-[var(--ops-muted)]">Loading entries…</p>
          ) : data && data.entries.length > 0 ? (
            <>
              <ul className="space-y-2 md:hidden">
                {data.entries.map((row) => (
                  <li key={row.userId}>
                    <button
                      type="button"
                      className="w-full rounded-md border border-[var(--ops-border)] px-3 py-3 text-left"
                      onClick={() => setUserId(row.userId)}
                    >
                      <EntryFacts row={row} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <OpsTableFrame>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Account</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Opt-in</TableHead>
                        <TableHead>Confirmed</TableHead>
                        <TableHead>Version</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.entries.map((row) => (
                        <TableRow
                          key={row.userId}
                          className="cursor-pointer"
                          tabIndex={0}
                          onClick={() => setUserId(row.userId)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setUserId(row.userId);
                            }
                          }}
                        >
                          <TableCell className="font-mono text-xs">
                            {shortId(row.userId)}
                          </TableCell>
                          <TableCell>{STATUS_LABEL[row.status]}</TableCell>
                          <TableCell className="text-xs text-[var(--ops-muted)]">
                            {row.optedInAt ? formatOpsWhen(row.optedInAt) : "—"}
                          </TableCell>
                          <TableCell className="text-xs text-[var(--ops-muted)]">
                            {row.confirmedAt
                              ? `${formatOpsWhen(row.confirmedAt)} · ${labelOf(METHOD_LABEL, row.confirmMethod)}`
                              : "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.consentVersion}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </OpsTableFrame>
              </div>
            </>
          ) : !list.isLoading && !list.error ? (
            <OpsEmptyState
              title="No entries"
              message="No consent records match this filter."
            />
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!data || page >= data.pageCount}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Withdrawals</CardTitle>
          <CardDescription>Date and channel, without email</CardDescription>
        </CardHeader>
        <CardContent>
          {list.isLoading && !data ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Loading withdrawals…
            </p>
          ) : data && data.withdrawals.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {data.withdrawals.map((row) => (
                <li
                  key={`${row.userId}-${row.withdrawnAt}`}
                  className="flex flex-wrap justify-between gap-2"
                >
                  <span className="font-mono text-xs">
                    {shortId(row.userId)}
                  </span>
                  <span className="text-[var(--ops-muted)]">
                    {formatOpsWhen(row.withdrawnAt)} ·{" "}
                    {CHANNEL_LABEL[row.channel]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--ops-muted)]">
              No withdrawals recorded
            </p>
          )}
        </CardContent>
      </Card>

      <OpsDetailSheet
        open={Boolean(userId)}
        onOpenChange={(next) => {
          if (!next) closeDetail();
        }}
        title="Consent record"
        description="Stored consent wording and audit trail"
        loading={detail.isLoading}
        contentClassName="space-y-4"
      >
        {detail.error ? <OpsSheetError message={detail.error.message} /> : null}
        {!detail.isLoading && !detail.error && !detail.data?.entry ? (
          <OpsSheetEmpty message="No opt-in record for this account." />
        ) : null}
        {detail.data?.entry ? (
          <NotesDetailBody entry={detail.data.entry} />
        ) : null}
      </OpsDetailSheet>
    </div>
  );
}

function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; count: number }[];
}) {
  return (
    <div>
      <p className="mb-1 text-sm font-medium">{title}</p>
      <ul className="space-y-1 text-sm text-[var(--ops-muted)]">
        {rows.map((row) => (
          <li key={row.key} className="flex justify-between gap-3">
            <span>{row.key}</span>
            <span className="font-mono tabular-nums">{row.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryFacts({ row }: { row: NotesOptInOverview["entries"][number] }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">{STATUS_LABEL[row.status]}</p>
      <p className="font-mono text-xs text-[var(--ops-muted)]">
        {shortId(row.userId)}
      </p>
      <p className="text-[var(--ops-muted)]">
        Opt-in {row.optedInAt ? formatOpsWhen(row.optedInAt) : "—"}
      </p>
      <p className="text-[var(--ops-muted)]">
        {row.consentVersion}
        {row.policyVersion ? ` · Privacy ${row.policyVersion}` : ""}
      </p>
    </div>
  );
}

function NotesDetailBody({ entry }: { entry: NotesOptInDetailView }) {
  return (
    <div className="space-y-4 text-sm" data-testid="ops-notes-opt-in-detail">
      <p>
        {entry.email ? (
          <button
            type="button"
            className="captain-focus-ring"
            onClick={() =>
              void copyOpsText(entry.email ?? "", "Email copied", "message")
            }
          >
            {entry.email}
          </button>
        ) : (
          "No email"
        )}
      </p>
      <dl className="space-y-2">
        <Fact label="Status" value={STATUS_LABEL[entry.status]} />
        <Fact
          label="Opt-in"
          value={entry.optedInAt ? formatOpsWhen(entry.optedInAt) : "—"}
        />
        <Fact
          label="Confirmed"
          value={
            entry.confirmedAt
              ? `${formatOpsWhen(entry.confirmedAt)} · ${labelOf(METHOD_LABEL, entry.confirmMethod)}`
              : "—"
          }
        />
        <Fact label="Version" value={entry.consentVersion} />
        <Fact label="Privacy policy" value={entry.policyVersion ?? "—"} />
        <Fact label="Source" value={labelOf(SOURCE_LABEL, entry.source)} />
        <Fact
          label="Withdrawn"
          value={entry.withdrawnAt ? formatOpsWhen(entry.withdrawnAt) : "—"}
        />
      </dl>
      <div>
        <p className="mb-1 font-medium">Stored consent wording</p>
        <p className="whitespace-pre-wrap rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] px-3 py-3 leading-relaxed">
          {entry.checkboxText ?? "No stored wording"}
        </p>
      </div>
      <div>
        <p className="mb-1 font-medium">Audit trail</p>
        {entry.audit.length > 0 ? (
          <ul className="space-y-2">
            {entry.audit.map((event) => (
              <li
                key={`${event.at}-${event.action}`}
                className="text-[var(--ops-muted)]"
              >
                {formatOpsWhen(event.at)} ·{" "}
                {ACTION_LABEL[event.action] ?? event.action}
                {event.consentVersion ? ` · ${event.consentVersion}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[var(--ops-muted)]">No events</p>
        )}
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2">
      <dt className="text-[var(--ops-muted)]">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

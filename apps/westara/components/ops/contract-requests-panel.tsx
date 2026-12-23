"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";

import {
  OpsConfirmSheet,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsStripeDashboardLink } from "@/components/ops/ops-stripe-link";
import {
  OpsTableEmptyRow,
  OpsTableFrame,
} from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  CONTRACT_REQUEST_STATUSES,
  CONTRACT_WINDOW_STATUSES,
} from "@/lib/billing/contract-request-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  OPS_CONTRACT_REQUEST_TYPES,
  type OpsContractRequestRow,
} from "@/lib/ops/contract-requests-ops-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import type { OpsStatusKey } from "@/lib/ops/ops-status-tone";
import { buildOpsTenantDetailPath } from "@/lib/ops/tenant-search-shared";
import { cn } from "@/lib/utils";

function money(cents: number | null, currency: string | null): string {
  if (cents === null || !currency) return "—";
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

const STATUS_PILL_KEY: Record<string, OpsStatusKey> = {
  pending_review: "pending",
  needs_review: "warn",
  objected: "error",
  processed: "ok",
  received: "open",
  rejected: "idle",
};

const STATUS_LABEL: Record<string, string> = {
  pending_review: "Pending review",
  needs_review: "Needs review",
  objected: "Objected",
  processed: "Processed",
  received: "Received",
  rejected: "Rejected",
};

const TYPE_LABEL: Record<string, string> = {
  cancel: "Cancellation",
  withdraw: "Withdrawal",
  account_deletion: "Account deletion",
};

const WINDOW_LABEL: Record<string, string> = {
  within_14d: "Within 14 days",
  after_14d: "After 14 days",
  unknown: "Unknown window",
};

function humanizeEnum(
  value: string | null | undefined,
  labels: Record<string, string>,
): string {
  if (!value) return "—";
  return labels[value] ?? value.replace(/_/g, " ");
}

function isRowSlaOverdue(row: OpsContractRequestRow, now: number): boolean {
  return (
    (row.status === "pending_review" || row.status === "received") &&
    !row.objectedAt &&
    new Date(row.slaDueAt).getTime() < now
  );
}

function StatusChip({ row, now }: { row: OpsContractRequestRow; now: number }) {
  const overdue = isRowSlaOverdue(row, now);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <StatusPill
        status={STATUS_PILL_KEY[row.status] ?? "idle"}
        label={STATUS_LABEL[row.status] ?? row.status}
      />
      {row.executedAt ? <StatusPill status="ok" label="Executed" /> : null}
      {overdue ? (
        <StatusPill status="error" label="SLA overdue" />
      ) : row.status === "pending_review" ? (
        <span className="rounded-md border border-[var(--ops-border)] px-1.5 py-0.5 text-xs text-[var(--ops-muted)] tabular-nums">
          SLA {when(row.slaDueAt)}
        </span>
      ) : null}
    </span>
  );
}

function when(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(iso));
}

function RefundCalcSummary({ calc }: { calc: unknown }) {
  if (!calc || typeof calc !== "object") return null;
  const entries = Object.entries(calc as Record<string, unknown>).filter(
    ([, value]) => value !== undefined && value !== null && value !== "",
  );
  if (entries.length === 0) return null;

  return (
    <div className="space-y-2 rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-2.5">
      <p className="text-xs font-medium uppercase tracking-wider text-[var(--ops-muted)]">
        Refund calculation
      </p>
      <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {entries.map(([key, value]) => (
          <div key={key} className="flex items-baseline gap-2">
            <dt className="text-[var(--ops-muted)]">
              {key.replace(/([A-Z])/g, " $1").toLowerCase()}
            </dt>
            <dd className="font-mono text-[var(--ops-fg)]">
              {typeof value === "object"
                ? JSON.stringify(value)
                : String(value)}
            </dd>
          </div>
        ))}
      </dl>
      <details className="text-xs text-[var(--ops-muted)]">
        <summary className="captain-focus-ring cursor-pointer hover:text-[var(--ops-fg)]">
          Raw JSON
        </summary>
        <pre className="mt-1.5 max-h-44 overflow-auto rounded border border-[var(--ops-border)] bg-[var(--ops-bg)] p-2 font-mono text-[11px] text-[var(--ops-fg)]">
          {JSON.stringify(calc, null, 2)}
        </pre>
      </details>
    </div>
  );
}

type Filters = {
  status: string;
  type: string;
  window: string;
  refund: string;
  q: string;
};

function DetailRow({
  row,
  canManage,
  canExecute,
}: {
  row: OpsContractRequestRow;
  canManage: boolean;
  canExecute: boolean;
}) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [confirmExecuteOpen, setConfirmExecuteOpen] = useState(false);

  const execute = useMutation({
    mutationFn: () =>
      fetchOpsJson<{ entry: OpsContractRequestRow; alreadyExecuted: boolean }>(
        `/api/ops/contract-requests/${row.id}/execute`,
        { method: "POST" },
      ),
    onSuccess: (res) => {
      setConfirmExecuteOpen(false);
      toast.success(res.alreadyExecuted ? "Already executed" : "Executed");
      void queryClient.invalidateQueries({
        queryKey: ["ops-contract-requests"],
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const mutation = useMutation({
    mutationFn: (body: { action: "mark_processed" | "note"; note?: string }) =>
      fetchOpsJson<{ entry: OpsContractRequestRow }>(
        `/api/ops/contract-requests/${row.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      ),
    onSuccess: () => {
      setNote("");
      toast.success("Saved");
      void queryClient.invalidateQueries({
        queryKey: ["ops-contract-requests"],
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const facts: { label: string; value: ReactNode }[] = [
    { label: "Account email", value: row.email },
    { label: "Confirmation email", value: row.confirmationEmail },
    { label: "Plan (entered)", value: row.planHint ?? "—" },
    { label: "Contract ref", value: row.contractRef ?? "—" },
    { label: "Requested date", value: row.requestedDate ?? "next possible" },
    { label: "Order date", value: row.orderDate ?? "—" },
    { label: "Reason", value: row.reason ?? "—" },
    {
      label: "Matched household",
      value: row.matchedHouseholdId ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          {row.matchedRole ? (
            <span className="text-[var(--ops-muted)]">{row.matchedRole}</span>
          ) : null}
          <Link
            href={buildOpsTenantDetailPath(row.matchedHouseholdId)}
            className="captain-focus-ring font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
          >
            Open tenant
          </Link>
          <span className="font-mono text-xs text-[var(--ops-muted)]">
            {row.matchedHouseholdId}
          </span>
        </span>
      ) : (
        "—"
      ),
    },
    {
      label: "Subscription",
      value: row.matchedSubscriptionId ? (
        row.stripeSubscriptionUrl ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <OpsStripeDashboardLink
              href={row.stripeSubscriptionUrl}
              label="Open in Stripe"
            />
            <span className="font-mono text-xs text-[var(--ops-muted)]">
              {row.matchedSubscriptionId}
            </span>
          </span>
        ) : (
          <span className="font-mono text-xs">{row.matchedSubscriptionId}</span>
        )
      ) : (
        "—"
      ),
    },
    { label: "Stripe action", value: row.stripeAction ?? "—" },
    ...(row.stripeApplyAt
      ? [
          {
            label: row.stripeAction?.startsWith("deferred_")
              ? "Stripe schedule due"
              : "Deferred schedule (planned)",
            value: when(row.stripeApplyAt),
          },
        ]
      : []),
    { label: "Contract end", value: when(row.contractEndAt) },
    {
      label: "Refund (calculated)",
      value: row.refundReviewRequired
        ? `${money(row.refundAmountCents, row.refundCurrency)} — execute manually`
        : "—",
    },
    {
      label: "Emails",
      value: `receipt ${when(row.receiptEmailSentAt)} · account ${when(row.accountEmailSentAt)} · support ${when(row.supportEmailSentAt)}`,
    },
    { label: "Processed", value: when(row.processedAt) },
    { label: "SLA (check + execute)", value: when(row.slaDueAt) },
    { label: "Refund due by", value: when(row.refundDueAt) },
    {
      label: "Objection",
      value: row.objectedAt
        ? `${when(row.objectedAt)} · ${row.objectionOutcome ?? "—"}`
        : "none",
    },
    {
      label: "Executed",
      value: row.executedAt
        ? `${when(row.executedAt)} · ${row.executedBy ?? "—"}`
        : "—",
    },
  ];

  return (
    <TableRow className="hover:bg-transparent">
      <TableCell
        colSpan={7}
        className="space-y-3 bg-[var(--ops-hover)]/40 py-4"
      >
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(({ label, value }) => (
            <div key={label} className="grid gap-0.5 sm:flex sm:gap-2">
              <dt className="text-[var(--ops-muted)] sm:w-40 sm:shrink-0">
                {label}
              </dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <RefundCalcSummary calc={row.refundCalc} />
        {row.notes ? (
          <pre className="whitespace-pre-wrap rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] p-2.5 text-xs">
            {row.notes}
          </pre>
        ) : null}
        {row.status === "pending_review" || row.objectedAt ? (
          <div className="flex flex-col gap-2 rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[var(--ops-muted)]">
              {row.objectedAt
                ? "Objection recorded (“Das war ich nicht”) — Execute is blocked."
                : "Declaration is effective since submit. Check name, email and contract, then Execute ends access / schedules the end in Stripe. Refunds stay manual."}
            </p>
            {canExecute ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={!row.executable || execute.isPending}
                onClick={() => setConfirmExecuteOpen(true)}
              >
                Execute…
              </Button>
            ) : (
              <span className="text-xs text-[var(--ops-muted)]">
                Execute: super_admin only
              </span>
            )}
          </div>
        ) : null}
        {canManage ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Operator note (appended with your email + time)"
              className="min-h-16 flex-1"
              aria-label={`Note for ${row.reference}`}
            />
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!note.trim() || mutation.isPending}
                onClick={() => mutation.mutate({ action: "note", note })}
              >
                Add note
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={row.status === "processed" || mutation.isPending}
                onClick={() =>
                  mutation.mutate({
                    action: "mark_processed",
                    note: note.trim() || undefined,
                  })
                }
              >
                Mark processed
              </Button>
            </div>
          </div>
        ) : null}
        <OpsConfirmSheet
          open={confirmExecuteOpen}
          onOpenChange={setConfirmExecuteOpen}
          title={`Execute ${row.reference}?`}
          description="Confirm you verified name, account email, and matched contract. This ends access or schedules cancellation in Stripe. Refunds are always paid manually."
          confirmLabel="Execute now"
          confirmVariant="destructive"
          busy={execute.isPending}
          onConfirm={() => execute.mutate()}
          summary={
            <OpsSheetSummary>
              <OpsSheetMetaList>
                <OpsSheetMetaItem label="Reference">
                  <span className="font-mono">{row.reference}</span>
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Type">
                  {humanizeEnum(row.type, TYPE_LABEL)}
                  {row.kind === "extraordinary" ? " (extraordinary)" : ""}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Account">
                  {row.name} · {row.email}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Subscription">
                  <span className="font-mono text-xs">
                    {row.matchedSubscriptionId ?? "None matched"}
                  </span>
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Refund">
                  {row.refundReviewRequired
                    ? `${money(row.refundAmountCents, row.refundCurrency)} (manual payout)`
                    : "None required"}
                </OpsSheetMetaItem>
              </OpsSheetMetaList>
            </OpsSheetSummary>
          }
        />
      </TableCell>
    </TableRow>
  );
}

/** Ops queue for public cancellation / withdrawal declarations. */
export function OpsContractRequestsPanel({
  canManage,
  canExecute = false,
}: {
  canManage: boolean;
  canExecute?: boolean;
}) {
  const searchParams = useSearchParams();
  const focusId = searchParams.get("id");
  const urlQ = (searchParams.get("q") ?? "").trim();
  const urlKey = `${focusId ?? ""}|${urlQ}`;
  const [seenUrlKey, setSeenUrlKey] = useState(urlKey);
  const [filters, setFilters] = useState<Filters>({
    status: focusId || urlQ ? "" : "open",
    type: "",
    window: "",
    refund: "",
    q: urlQ,
  });
  const [openId, setOpenId] = useState<string | null>(focusId);
  if (seenUrlKey !== urlKey) {
    setSeenUrlKey(urlKey);
    setFilters({
      status: focusId || urlQ ? "" : "open",
      type: "",
      window: "",
      refund: "",
      q: urlQ,
    });
    setOpenId(focusId);
  }

  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
  if (focusId && !filters.q) params.set("id", focusId);
  const qs = params.toString();

  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["ops-contract-requests", qs],
    queryFn: () =>
      fetchOpsJson<{ entries: OpsContractRequestRow[] }>(
        `/api/ops/contract-requests?${qs}`,
      ),
  });
  const entries = useMemo(() => data?.entries ?? [], [data?.entries]);
  const [now] = useState(() => Date.now());
  const set = (key: keyof Filters) => (value: string) =>
    setFilters((f) => ({ ...f, [key]: value }));

  const summary = useMemo(() => {
    let pendingReview = 0;
    let overdue = 0;
    let refundDue = 0;
    let objected = 0;
    for (const row of entries) {
      if (
        row.status === "pending_review" ||
        row.status === "received" ||
        row.status === "needs_review"
      ) {
        pendingReview += 1;
      }
      if (isRowSlaOverdue(row, now)) overdue += 1;
      if (row.refundReviewRequired && row.status !== "processed") {
        refundDue += 1;
      }
      if (row.objectedAt || row.status === "objected") objected += 1;
    }
    return { pendingReview, overdue, refundDue, objected };
  }, [entries, now]);

  const hasActiveFilters = Boolean(
    filters.type ||
      filters.window ||
      filters.refund ||
      filters.q ||
      (filters.status && filters.status !== "open"),
  );

  return (
    <div className="space-y-4">
      <OpsPageHeader
        title="Contracts"
        description="Cancellations (§ 312k BGB) and withdrawals (§ 356a BGB) — 1-working-day verification SLA."
        backHref="/ops"
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={cn("size-3.5", isFetching && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="captain-focus-ring rounded-full"
            onClick={() => set("status")("pending_review")}
          >
            <OpsMetricChip>
              Pending review{" "}
              <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                {summary.pendingReview}
              </span>
            </OpsMetricChip>
          </button>
          <OpsMetricChip
            className={
              summary.overdue > 0
                ? "border-[var(--ops-destructive)]/50 text-[var(--ops-destructive)]"
                : undefined
            }
          >
            SLA overdue{" "}
            <span className="ml-1 font-medium tabular-nums">
              {summary.overdue}
            </span>
          </OpsMetricChip>
          <button
            type="button"
            className="captain-focus-ring rounded-full"
            onClick={() => set("refund")(filters.refund === "due" ? "" : "due")}
          >
            <OpsMetricChip>
              Refund due{" "}
              <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                {summary.refundDue}
              </span>
            </OpsMetricChip>
          </button>
          {summary.objected > 0 ? (
            <button
              type="button"
              className="captain-focus-ring rounded-full"
              onClick={() => set("status")("objected")}
            >
              <OpsMetricChip>
                Objected{" "}
                <span className="ml-1 font-medium text-[var(--ops-fg)] tabular-nums">
                  {summary.objected}
                </span>
              </OpsMetricChip>
            </button>
          ) : null}
        </div>

        <details className="text-xs text-[var(--ops-muted)]">
          <summary className="captain-focus-ring cursor-pointer list-none hover:text-[var(--ops-fg)] [&::-webkit-details-marker]:hidden">
            Legal & SLA rules
          </summary>
          <p className="mt-2 max-w-2xl rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-2 text-xs leading-relaxed text-[var(--ops-muted)]">
            Every declaration is legally effective and recorded at submit.
            Ordinary cancellations are scheduled in Stripe right away
            (reversible via the customer’s “Das war ich nicht” link).
            Extraordinary cancellations and withdrawals wait here: verify
            identity within 1 working day, then a super_admin runs Execute.
            Refunds are calculated here and always paid manually within 14 days.
          </p>
        </details>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <OpsSelect
          size="sm"
          aria-label="Status"
          value={filters.status}
          onValueChange={set("status")}
          options={[
            { value: "", label: "All statuses" },
            { value: "open", label: "Open (needs review)" },
            ...CONTRACT_REQUEST_STATUSES.map((s) => ({
              value: s,
              label: humanizeEnum(s, STATUS_LABEL),
            })),
          ]}
        />
        <OpsSelect
          size="sm"
          aria-label="Type"
          value={filters.type}
          onValueChange={set("type")}
          options={[
            { value: "", label: "All types" },
            ...OPS_CONTRACT_REQUEST_TYPES.map((s) => ({
              value: s,
              label: humanizeEnum(s, TYPE_LABEL),
            })),
          ]}
        />
        <OpsSelect
          size="sm"
          aria-label="Withdrawal window"
          value={filters.window}
          onValueChange={set("window")}
          options={[
            { value: "", label: "Any window" },
            ...CONTRACT_WINDOW_STATUSES.map((s) => ({
              value: s,
              label: humanizeEnum(s, WINDOW_LABEL),
            })),
          ]}
        />
        <OpsSelect
          size="sm"
          aria-label="Refund"
          value={filters.refund}
          onValueChange={set("refund")}
          options={[
            { value: "", label: "Refund: any" },
            { value: "due", label: "Refund due" },
          ]}
        />
        <Input
          aria-label="Search name or email"
          placeholder="Name or email"
          className="h-9 w-56"
          value={filters.q}
          onChange={(e) => set("q")(e.target.value)}
        />
        {hasActiveFilters ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              setFilters({
                status: "open",
                type: "",
                window: "",
                refund: "",
                q: "",
              })
            }
          >
            Reset
          </Button>
        ) : null}
      </div>

      {error ? (
        <OpsErrorCard
          title="Could not load contract requests"
          message={error instanceof Error ? error.message : "Unknown error"}
          onRetry={() => void refetch()}
        />
      ) : null}

      <OpsTableFrame>
        <Table className="ops-table">
          <TableHeader>
            <TableRow>
              <TableHead>Submitted</TableHead>
              <TableHead>Ref</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Window</TableHead>
              <TableHead>Name / email</TableHead>
              <TableHead>Refund</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <OpsTableEmptyRow colSpan={7} message="Loading…" />
            ) : entries.length === 0 ? (
              <OpsTableEmptyRow colSpan={7} message="No declarations match." />
            ) : (
              entries.flatMap((row) => {
                const open = openId === row.id;
                const main = (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => setOpenId(open ? null : row.id)}
                    aria-expanded={open}
                  >
                    <TableCell data-label="Submitted" className="tabular-nums">
                      {when(row.submittedAt)}
                    </TableCell>
                    <TableCell data-label="Ref" className="font-mono text-sm">
                      {row.reference}
                    </TableCell>
                    <TableCell data-label="Type">
                      {humanizeEnum(row.type, TYPE_LABEL)}
                      {row.kind === "extraordinary" ? " (extra.)" : ""}
                    </TableCell>
                    <TableCell data-label="Status">
                      <StatusChip row={row} now={now} />
                    </TableCell>
                    <TableCell data-label="Window">
                      {humanizeEnum(row.windowStatus, WINDOW_LABEL)}
                    </TableCell>
                    <TableCell
                      data-label="Name / email"
                      className="max-w-none break-words"
                    >
                      {row.name} · {row.email}
                    </TableCell>
                    <TableCell data-label="Refund" className="tabular-nums">
                      {row.refundReviewRequired
                        ? money(row.refundAmountCents, row.refundCurrency)
                        : "—"}
                    </TableCell>
                  </TableRow>
                );
                return open
                  ? [
                      main,
                      <DetailRow
                        key={`${row.id}-detail`}
                        row={row}
                        canManage={canManage}
                        canExecute={canExecute}
                      />,
                    ]
                  : [main];
              })
            )}
          </TableBody>
        </Table>
      </OpsTableFrame>
    </div>
  );
}

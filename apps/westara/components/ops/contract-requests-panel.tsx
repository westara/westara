"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import {
  OpsTableEmptyRow,
  OpsTableFrame,
} from "@/components/ops/ops-table-frame";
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

const SELECT_CLASS =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

function money(cents: number | null, currency: string | null): string {
  if (cents === null || !currency) return "—";
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

/** Status chip — pending / objected / overdue must be visible at a glance. */
const STATUS_TONE: Record<string, string> = {
  pending_review: "border-amber-500/50 bg-amber-500/10 text-amber-700",
  needs_review: "border-orange-500/50 bg-orange-500/10 text-orange-700",
  objected: "border-red-500/50 bg-red-500/10 text-red-700",
  processed: "border-emerald-500/50 bg-emerald-500/10 text-emerald-700",
  received: "border-sky-500/50 bg-sky-500/10 text-sky-700",
  rejected: "border-[var(--ops-border)] text-[var(--ops-muted)]",
};

const STATUS_LABEL: Record<string, string> = {
  pending_review: "pending: check + execute",
  needs_review: "needs review",
  objected: "objected",
  processed: "processed",
  received: "received",
  rejected: "rejected",
};

function StatusChip({ row, now }: { row: OpsContractRequestRow; now: number }) {
  const overdue =
    (row.status === "pending_review" || row.status === "received") &&
    new Date(row.slaDueAt).getTime() < now;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span
        className={`rounded border px-1.5 py-0.5 text-xs ${STATUS_TONE[row.status] ?? ""}`}
      >
        {STATUS_LABEL[row.status] ?? row.status}
      </span>
      {row.executedAt ? (
        <span className="rounded border border-emerald-500/50 px-1.5 py-0.5 text-xs text-emerald-700">
          executed
        </span>
      ) : null}
      {overdue ? (
        <span className="rounded border border-red-500 bg-red-500 px-1.5 py-0.5 text-xs text-white">
          SLA overdue
        </span>
      ) : row.status === "pending_review" ? (
        <span className="rounded border border-[var(--ops-border)] px-1.5 py-0.5 text-xs text-[var(--ops-muted)]">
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
  const execute = useMutation({
    mutationFn: () =>
      fetchOpsJson<{ entry: OpsContractRequestRow; alreadyExecuted: boolean }>(
        `/api/ops/contract-requests/${row.id}/execute`,
        { method: "POST" },
      ),
    onSuccess: (res) => {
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

  const facts: [string, string][] = [
    ["Account email", row.email],
    ["Confirmation email", row.confirmationEmail],
    ["Plan (entered)", row.planHint ?? "—"],
    ["Contract ref", row.contractRef ?? "—"],
    ["Requested date", row.requestedDate ?? "next possible"],
    ["Order date", row.orderDate ?? "—"],
    ["Reason", row.reason ?? "—"],
    ["Matched", `${row.matchedRole ?? "—"} · ${row.matchedHouseholdId ?? "—"}`],
    ["Subscription", row.matchedSubscriptionId ?? "—"],
    ["Stripe action", row.stripeAction ?? "—"],
    ...(row.stripeApplyAt
      ? ([
          [
            row.stripeAction?.startsWith("deferred_")
              ? "Stripe schedule due"
              : "Deferred schedule (planned)",
            when(row.stripeApplyAt),
          ],
        ] as [string, string][])
      : []),
    ["Contract end", when(row.contractEndAt)],
    [
      "Refund (calculated)",
      row.refundReviewRequired
        ? `${money(row.refundAmountCents, row.refundCurrency)} — execute manually`
        : "—",
    ],
    [
      "Emails",
      `receipt ${when(row.receiptEmailSentAt)} · account ${when(row.accountEmailSentAt)} · support ${when(row.supportEmailSentAt)}`,
    ],
    ["Processed", when(row.processedAt)],
    ["SLA (check + execute)", when(row.slaDueAt)],
    ["Refund due by", when(row.refundDueAt)],
    [
      "Objection",
      row.objectedAt
        ? `${when(row.objectedAt)} · ${row.objectionOutcome ?? "—"}`
        : "none",
    ],
    [
      "Executed",
      row.executedAt
        ? `${when(row.executedAt)} · ${row.executedBy ?? "—"}`
        : "—",
    ],
  ];

  return (
    <TableRow className="hover:bg-transparent">
      <TableCell
        colSpan={7}
        className="space-y-3 bg-[var(--ops-hover)]/40 py-4"
      >
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="grid gap-0.5 sm:flex sm:gap-2">
              <dt className="text-[var(--ops-muted)] sm:w-40 sm:shrink-0">
                {k}
              </dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {row.refundCalc ? (
          <pre className="max-h-48 overflow-auto rounded-md border border-[var(--ops-border)] p-2 text-xs">
            {JSON.stringify(row.refundCalc, null, 2)}
          </pre>
        ) : null}
        {row.notes ? (
          <pre className="whitespace-pre-wrap rounded-md border border-[var(--ops-border)] p-2 text-xs">
            {row.notes}
          </pre>
        ) : null}
        {row.status === "pending_review" || row.objectedAt ? (
          <div className="flex flex-col gap-2 rounded-md border border-[var(--ops-border)] p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[var(--ops-muted)]">
              {row.objectedAt
                ? "Objection recorded (“Das war ich nicht”) — Execute is blocked."
                : "Declaration is effective since submit. Check name, email and contract, then Execute ends access / schedules the end in Stripe. Refunds stay manual."}
            </p>
            {canExecute ? (
              <Button
                type="button"
                size="sm"
                disabled={!row.executable || execute.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      `Execute ${row.reference}? Name, email and contract checked?`,
                    )
                  ) {
                    execute.mutate();
                  }
                }}
              >
                Execute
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
  const [filters, setFilters] = useState<Filters>({
    status: focusId ? "" : "open",
    type: "",
    window: "",
    refund: "",
    q: "",
  });
  const [openId, setOpenId] = useState<string | null>(focusId);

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
  const entries = data?.entries ?? [];
  const [now] = useState(() => Date.now());
  const set = (key: keyof Filters) => (value: string) =>
    setFilters((f) => ({ ...f, [key]: value }));

  return (
    <div>
      <OpsPageHeader
        title="Contracts"
        description="Public cancellations (§ 312k BGB) and withdrawals (§ 356a BGB). Every declaration is effective and recorded at submit. Ordinary cancellations are scheduled in Stripe right away (reversible via the customer's “Das war ich nicht” link). Extraordinary cancellations and withdrawals wait here: check identity within 1 working day, then a super_admin clicks Execute. Refunds are calculated here but always paid by a person."
        backHref="/ops"
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
              aria-hidden
            />
            Refresh
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          aria-label="Status"
          className={SELECT_CLASS}
          value={filters.status}
          onChange={(e) => set("status")(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="open">Open (received / pending / review)</option>
          {CONTRACT_REQUEST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="Type"
          className={SELECT_CLASS}
          value={filters.type}
          onChange={(e) => set("type")(e.target.value)}
        >
          <option value="">All types</option>
          {OPS_CONTRACT_REQUEST_TYPES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="Withdrawal window"
          className={SELECT_CLASS}
          value={filters.window}
          onChange={(e) => set("window")(e.target.value)}
        >
          <option value="">Any window</option>
          {CONTRACT_WINDOW_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="Refund"
          className={SELECT_CLASS}
          value={filters.refund}
          onChange={(e) => set("refund")(e.target.value)}
        >
          <option value="">Refund: any</option>
          <option value="due">Refund due</option>
        </select>
        <Input
          aria-label="Search name or email"
          placeholder="Name or email"
          className="h-9 w-56"
          value={filters.q}
          onChange={(e) => set("q")(e.target.value)}
        />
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
                      {row.type}
                      {row.kind === "extraordinary" ? " (extra.)" : ""}
                    </TableCell>
                    <TableCell data-label="Status">
                      <StatusChip row={row} now={now} />
                    </TableCell>
                    <TableCell data-label="Window">
                      {row.windowStatus ?? "—"}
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

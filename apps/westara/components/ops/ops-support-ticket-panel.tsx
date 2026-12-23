"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";
import {
  OpsConfirmSheet,
  OpsPageTabs,
} from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsSupportComposer } from "@/components/ops/ops-support-composer";
import {
  OpsSupportSeverityPill,
  OpsSupportSlaPill,
} from "@/components/ops/ops-support-pills";
import { OpsSupportQueueRail } from "@/components/ops/ops-support-queue-rail";
import { OpsSupportAccentPill } from "@/components/ops/ops-support-status-mark";
import { TicketThread } from "@/components/ops/ops-support-thread";
import { StatusPill } from "@/components/ops/status-pill";
import { planLabel } from "@/components/ops/tenant-search-ui-shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  OPS_SUPPORT_SEVERITIES,
  opsSupportSeverity,
  opsSupportStatusAppearance,
  opsSupportStatusLabel,
  opsSupportStatusPillStatus,
  opsSupportTopicLabel,
  parseOpsSupportQueueView,
} from "@/lib/ops/ops-support-queue-shared";
import {
  isOpsSupportStatus,
  OPS_SUPPORT_STATUSES,
  type OpsSupportStatus,
  type OpsSupportTicketDetail,
  type OpsSupportTriageConfirm,
  type OpsSupportTriageInput,
  opsSupportHouseholdPath,
  opsSupportPrivacyNotice,
  opsSupportQueuePath,
  opsSupportTriagePlan,
} from "@/lib/ops/ops-support-ticket-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

type TicketTab = "thread" | "context";

function supportLoadError(error: unknown): string {
  const base =
    error instanceof Error && error.message
      ? error.message
      : "The request failed. Nothing was changed.";
  const requestId =
    error instanceof CaptainFetchError ? error.requestId?.trim() : "";
  if (!requestId) return base;
  return `${base} Request ID ${requestId}.`;
}

function TicketSkeleton() {
  return (
    <div role="status" aria-busy="true" className="space-y-3">
      <span className="sr-only">Loading ticket…</span>
      <Skeleton className="h-9 w-48 bg-[var(--ops-hover)] lg:hidden" />
      <div className="space-y-3 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6 lg:space-y-0">
        <Skeleton className="h-48 w-full rounded-md bg-[var(--ops-hover)]" />
        <Skeleton className="hidden h-64 w-full rounded-md bg-[var(--ops-hover)] lg:block" />
      </div>
    </div>
  );
}

export function OpsSupportTicketPanel({ ticketRef }: { ticketRef: string }) {
  const searchParams = useSearchParams();
  const backHref = opsSupportQueuePath(
    parseOpsSupportQueueView(searchParams.get("view")),
  );
  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } =
    useQuery({
      queryKey: ["ops-support-ticket", ticketRef],
      queryFn: () =>
        fetchOpsJson<OpsSupportTicketDetail>(
          `/api/ops/support/tickets/${encodeURIComponent(ticketRef)}`,
        ),
    });
  const now = useMemo(() => new Date(dataUpdatedAt), [dataUpdatedAt]);
  const missing = error instanceof CaptainFetchError && error.status === 404;

  return (
    <div className="space-y-5" data-testid="ops-support-detail">
      <OpsPageHeader
        title={data?.subject ?? ticketRef}
        description={
          data
            ? `${data.ref} · ${opsSupportTopicLabel(data.category)}`
            : ticketRef
        }
        backHref={backHref}
        backLabel="Support"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data?.severity ? (
              <OpsSupportSeverityPill severity={data.severity} />
            ) : null}
            {data ? <OpsSupportSlaPill ticket={data} now={now} /> : null}
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={isFetching ? "Refreshing…" : "Refresh ticket"}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        }
      />

      {isLoading ? <TicketSkeleton /> : null}

      {error && !missing ? (
        <OpsErrorCard
          title="Ticket could not be loaded"
          message={supportLoadError(error)}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {missing ? (
        <OpsEmptyState
          title="Ticket not found"
          message="This ref is not a Hilfe & Kontakt ticket."
        />
      ) : null}

      {data ? (
        <TicketBody
          key={ticketRef}
          detail={data}
          now={now}
          ticketRef={ticketRef}
        />
      ) : null}
    </div>
  );
}

function TicketBody({
  detail,
  now,
  ticketRef,
}: {
  detail: OpsSupportTicketDetail;
  now: Date;
  ticketRef: string;
}) {
  const [tab, setTab] = useState<TicketTab>("thread");
  return (
    <div className="space-y-4">
      <div className="lg:hidden">
        <OpsPageTabs
          aria-label="Ticket"
          tabs={[
            { id: "thread", label: "Conversation" },
            { id: "context", label: "Context" },
          ]}
          activeTab={tab}
          onTabChange={setTab}
        />
      </div>
      <div className="min-[1440px]:grid min-[1440px]:grid-cols-[15.5rem_minmax(0,1fr)_18rem] min-[1440px]:items-start min-[1440px]:gap-4">
        <OpsSupportQueueRail ticketRef={ticketRef} />
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-6 min-[1440px]:contents">
          <section
            aria-label="Conversation"
            data-testid="ops-support-thread"
            className={cn(
              "flex min-h-[24rem] flex-col lg:max-h-[calc(100dvh-8rem)]",
              tab !== "thread" && "max-lg:hidden",
            )}
          >
            <TicketScan detail={detail} now={now} />
            <TicketThread detail={detail} now={now} />
            <div className="sticky bottom-0 z-20 border-t border-[var(--ops-border)] bg-[var(--ops-bg)] pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <OpsSupportComposer detail={detail} ticketRef={ticketRef} />
            </div>
          </section>
          <aside
            aria-label="Context"
            data-testid="ops-support-context"
            className={cn(
              "rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-3 lg:sticky lg:top-6",
              tab !== "context" && "max-lg:hidden",
            )}
          >
            <TicketContext detail={detail} ticketRef={ticketRef} />
          </aside>
        </div>
      </div>
    </div>
  );
}

function TicketScan({
  detail,
  now,
}: {
  detail: OpsSupportTicketDetail;
  now: Date;
}) {
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {opsSupportStatusAppearance(detail.status) === "accent" ? (
          <OpsSupportAccentPill label={opsSupportStatusLabel(detail.status)} />
        ) : (
          <StatusPill
            status={opsSupportStatusPillStatus(detail.status)}
            label={opsSupportStatusLabel(detail.status)}
          />
        )}
        <OpsSupportSlaPill ticket={detail} now={now} />
      </div>
      <TicketNotices detail={detail} />
    </div>
  );
}

function TicketNotices({ detail }: { detail: OpsSupportTicketDetail }) {
  const privacy =
    detail.category === "privacy"
      ? opsSupportPrivacyNotice(detail.createdAt)
      : null;
  if (!privacy && detail.category !== "billing") return null;
  return (
    <div className="space-y-2">
      {privacy ? (
        <p
          role="note"
          className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-2 text-sm text-[var(--ops-fg)]"
        >
          {privacy}
        </p>
      ) : null}
      {detail.category === "billing" ? (
        <p className="text-sm text-[var(--ops-muted)]">
          Billing ticket. Check matching declarations on{" "}
          <Link
            href={`/ops/contracts?q=${encodeURIComponent(detail.email)}`}
            className="captain-focus-ring font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
          >
            Contracts
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

const CONFIRM_COPY: Record<
  OpsSupportTriageConfirm,
  { title: string; description: string; confirmLabel: string }
> = {
  close: {
    title: "Close this ticket?",
    description: "It leaves the queue. The closed time is what retention uses.",
    confirmLabel: "Close ticket",
  },
  spam: {
    title: "Mark this ticket as spam?",
    description: "It leaves the queue. The closed time is what retention uses.",
    confirmLabel: "Mark as spam",
  },
  reopen: {
    title: "Reopen this ticket?",
    description: "It returns to the queue. The closed time is cleared.",
    confirmLabel: "Reopen",
  },
};

function TicketTriage({
  detail,
  ticketRef,
}: {
  detail: OpsSupportTicketDetail;
  ticketRef: string;
}) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<OpsSupportStatus>(
    isOpsSupportStatus(detail.status) ? detail.status : "open",
  );
  const [severity, setSeverity] = useState(detail.severity ?? "");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const nextSeverity = opsSupportSeverity(severity || null);
  const plan = opsSupportTriagePlan(detail, {
    status,
    severity: nextSeverity,
  });
  const save = useMutation({
    mutationFn: (body: OpsSupportTriageInput) =>
      fetchOpsJson<OpsSupportTicketDetail>(
        `/api/ops/support/tickets/${encodeURIComponent(ticketRef)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      ),
    onSuccess: (next) => {
      queryClient.setQueryData(["ops-support-ticket", ticketRef], next);
      void queryClient.invalidateQueries({ queryKey: ["ops-support-queue"] });
      toast.message("Triage saved");
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Could not save triage",
      );
    },
  });

  function commit() {
    setConfirmOpen(false);
    save.mutate({ status, severity: nextSeverity });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label
          htmlFor="ops-support-ticket-status"
          className="block text-sm text-[var(--ops-muted)]"
        >
          Status
        </label>
        <OpsSelect
          id="ops-support-ticket-status"
          size="sm"
          aria-label="Status"
          className="w-full"
          value={status}
          disabled={save.isPending}
          onValueChange={(value) => {
            if (isOpsSupportStatus(value)) setStatus(value);
          }}
          options={OPS_SUPPORT_STATUSES.map((item) => ({
            value: item,
            label: opsSupportStatusLabel(item),
          }))}
        />
      </div>
      <div className="space-y-1">
        <label
          htmlFor="ops-support-ticket-severity"
          className="block text-sm text-[var(--ops-muted)]"
        >
          Severity
        </label>
        <OpsSelect
          id="ops-support-ticket-severity"
          size="sm"
          aria-label="Severity"
          className="w-full"
          value={severity}
          disabled={save.isPending}
          onValueChange={setSeverity}
          options={[
            { value: "", label: "Not set" },
            ...OPS_SUPPORT_SEVERITIES.map((item) => ({
              value: item,
              label: item,
            })),
          ]}
        />
      </div>
      <Button
        type="button"
        size="sm"
        className="min-h-11 sm:min-h-9"
        disabled={!plan.changed || save.isPending}
        onClick={() => {
          if (!plan.changed) return;
          if (plan.confirm) setConfirmOpen(true);
          else commit();
        }}
      >
        {save.isPending ? "Saving…" : "Save"}
      </Button>
      {plan.confirm ? (
        <OpsConfirmSheet
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={CONFIRM_COPY[plan.confirm].title}
          description={CONFIRM_COPY[plan.confirm].description}
          confirmLabel={CONFIRM_COPY[plan.confirm].confirmLabel}
          confirmVariant={plan.confirm === "reopen" ? "default" : "destructive"}
          busy={save.isPending}
          onConfirm={commit}
          summary={
            <p className="text-sm text-[var(--ops-fg)]">
              {detail.ref}. {detail.subject}
            </p>
          }
        />
      ) : null}
    </div>
  );
}

function TicketContext({
  detail,
  ticketRef,
}: {
  detail: OpsSupportTicketDetail;
  ticketRef: string;
}) {
  const plan = detail.planHint ? planLabel(detail.planHint) : null;
  const householdHref = opsSupportHouseholdPath(detail.householdId, detail.ref);
  const locale = /^[a-z]{2}$/i.test(detail.locale)
    ? detail.locale.toUpperCase()
    : detail.locale;
  return (
    <div className="space-y-4">
      <TicketTriage detail={detail} ticketRef={ticketRef} />
      <dl className="space-y-3">
        <Fact label="Topic">{opsSupportTopicLabel(detail.category)}</Fact>
        <Fact label="SLA">{formatOpsWhen(detail.slaDueAt)}</Fact>
        <Fact label="First reply">
          {detail.firstReplyAt ? formatOpsWhen(detail.firstReplyAt) : "—"}
        </Fact>
        <Fact label="Requester">
          <p>{detail.name?.trim() || detail.email}</p>
          {detail.name ? (
            <p className="break-all text-[var(--ops-muted)]">{detail.email}</p>
          ) : null}
          {plan ? <p className="text-[var(--ops-muted)]">{plan}</p> : null}
        </Fact>
        <Fact label="Household">
          {householdHref ? (
            <Link
              href={householdHref}
              className="captain-focus-ring font-medium underline-offset-2 hover:underline"
            >
              Open tenant
            </Link>
          ) : (
            <Link
              href={`/ops/search?q=${encodeURIComponent(detail.email)}`}
              className="captain-focus-ring text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
            >
              Search tenant
            </Link>
          )}
        </Fact>
        <Fact label="Related queues">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              href={`/ops/contracts?q=${encodeURIComponent(detail.email)}`}
              className="captain-focus-ring text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
            >
              Contracts
            </Link>
            <Link
              href={`/ops/feedback?source=website&q=${encodeURIComponent(detail.email)}`}
              className="captain-focus-ring text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
            >
              Website contact
            </Link>
          </div>
        </Fact>
        <Fact label="Received">{formatOpsWhen(detail.createdAt)}</Fact>
        <Fact label="Locale">{locale}</Fact>
      </dl>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-[var(--ops-muted)]">{label}</dt>
      <dd className="mt-0.5 text-sm text-[var(--ops-fg)]">{children}</dd>
    </div>
  );
}

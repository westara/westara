"use client";

import { useQuery } from "@tanstack/react-query";
import { Keyboard, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import {
  OpsSupportSeverityPill,
  OpsSupportSlaPill,
} from "@/components/ops/ops-support-pills";
import {
  OpsSupportShortcutCard,
  setOpsSupportHelpOpen,
} from "@/components/ops/ops-support-shortcuts";
import { OpsSupportAccentPill } from "@/components/ops/ops-support-status-mark";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
import {
  opsTableRowShouldOpen,
  planLabel,
} from "@/components/ops/tenant-search-ui-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  countOpsSupportQueue,
  OPS_SUPPORT_QUEUE_FETCH_LIMIT,
  OPS_SUPPORT_QUEUE_QUERY_KEY,
  OPS_SUPPORT_QUEUE_VIEWS,
  OPS_SUPPORT_SEARCH_MIN,
  type OpsSupportQueuePayload,
  type OpsSupportQueueTicket,
  type OpsSupportQueueView,
  opsSupportEmptyCopy,
  opsSupportSearchPattern,
  opsSupportStatusAppearance,
  opsSupportStatusLabel,
  opsSupportStatusPillStatus,
  opsSupportTopicLabel,
  parseOpsSupportQueueView,
  selectOpsSupportQueue,
  sortOpsSupportQueue,
} from "@/lib/ops/ops-support-queue-shared";
import { opsSupportTicketPath } from "@/lib/ops/ops-support-ticket-shared";
import { formatOpsNumber, formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

const QUERY_KEY = OPS_SUPPORT_QUEUE_QUERY_KEY;
const EMPTY_TICKETS: OpsSupportQueueTicket[] = [];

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

function requesterPlan(planHint: string | null): string | null {
  if (!planHint) return null;
  return planLabel(planHint);
}

function QueueSkeleton() {
  return (
    <div role="status" aria-busy="true" className="space-y-3">
      <span className="sr-only">Loading support tickets…</span>
      <Skeleton className="h-9 w-full max-w-md bg-[var(--ops-hover)]" />
      <div className="space-y-2 md:hidden">
        <Skeleton className="h-24 w-full rounded-md bg-[var(--ops-hover)]" />
        <Skeleton className="h-24 w-full rounded-md bg-[var(--ops-hover)]" />
        <Skeleton className="h-24 w-full rounded-md bg-[var(--ops-hover)]" />
      </div>
      <Skeleton className="hidden h-64 w-full rounded-lg bg-[var(--ops-hover)] md:block" />
    </div>
  );
}

export function OpsSupportQueuePanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const view = parseOpsSupportQueueView(searchParams.get("view"));
  const urlQuery = (searchParams.get("q") ?? "").trim();
  const searching = opsSupportSearchPattern(urlQuery) !== null;
  const [draftQuery, setDraftQuery] = useState(urlQuery);
  const [seenQuery, setSeenQuery] = useState(urlQuery);
  const [helpOpen, setHelpOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  if (urlQuery !== seenQuery) {
    setSeenQuery(urlQuery);
    setDraftQuery(urlQuery);
  }
  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } =
    useQuery({
      queryKey: searching ? [...QUERY_KEY, "q", urlQuery] : QUERY_KEY,
      queryFn: () =>
        fetchOpsJson<OpsSupportQueuePayload>(
          searching
            ? `/api/ops/support/tickets?q=${encodeURIComponent(urlQuery)}`
            : "/api/ops/support/tickets",
        ),
    });

  const now = useMemo(() => new Date(dataUpdatedAt), [dataUpdatedAt]);
  const tickets = data?.tickets ?? EMPTY_TICKETS;
  const counts = useMemo(
    () => countOpsSupportQueue(tickets, now),
    [tickets, now],
  );
  const visible = useMemo(
    () =>
      searching
        ? tickets
        : sortOpsSupportQueue(selectOpsSupportQueue(tickets, view, now)),
    [searching, tickets, view, now],
  );
  const empty = !data
    ? null
    : searching
      ? tickets.length === 0
        ? {
            title: "No tickets match",
            message: "Try a ref, a subject, or an email.",
          }
        : null
      : opsSupportEmptyCopy(view, counts);

  function writeQuery(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("focus");
    const trimmed = next.trim();
    if (trimmed.length >= OPS_SUPPORT_SEARCH_MIN) params.set("q", trimmed);
    else params.delete("q");
    const query = params.toString();
    router.replace(query ? `/ops/support?${query}` : "/ops/support", {
      scroll: false,
    });
  }

  useEffect(() => {
    setOpsSupportHelpOpen(helpOpen);
    return () => setOpsSupportHelpOpen(false);
  }, [helpOpen]);

  useEffect(() => {
    if (searchParams.get("focus") !== "search") return;
    searchRef.current?.focus();
    const params = new URLSearchParams(searchParams.toString());
    params.delete("focus");
    const query = params.toString();
    router.replace(query ? `/ops/support?${query}` : "/ops/support", {
      scroll: false,
    });
  }, [router, searchParams]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        Boolean(
          target.closest("input, textarea, select, [contenteditable='true']"),
        );
      if (event.key === "Escape" && helpOpen) {
        event.preventDefault();
        setHelpOpen(false);
        return;
      }
      if (typing) return;
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        setHelpOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [helpOpen]);

  function selectView(next: OpsSupportQueueView) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "due") params.delete("view");
    else params.set("view", next);
    const query = params.toString();
    router.replace(query ? `/ops/support?${query}` : "/ops/support", {
      scroll: false,
    });
  }

  return (
    <div className="space-y-5" data-testid="ops-support-list">
      <OpsPageHeader
        title="Support"
        description="In-app Hilfe & Kontakt. First reply within 2 working days."
        backHref="/ops"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1.5 text-[var(--ops-muted)] hover:text-[var(--ops-fg)]"
              aria-expanded={helpOpen}
              onClick={() => setHelpOpen((open) => !open)}
            >
              <Keyboard className="size-3.5" aria-hidden />
              Shortcuts (?)
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={isFetching ? "Refreshing…" : "Refresh support queue"}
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

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          writeQuery(draftQuery);
        }}
      >
        <Input
          ref={searchRef}
          id="ops-support-search"
          value={draftQuery}
          aria-label="Search tickets"
          placeholder="Ref, subject, or email (/)"
          className="h-11 sm:h-9 sm:max-w-xs"
          onChange={(event) => setDraftQuery(event.target.value)}
        />
        <Button type="submit" size="sm" className="min-h-11 sm:min-h-9">
          Search
        </Button>
        {searching ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 sm:min-h-9"
            onClick={() => {
              setDraftQuery("");
              writeQuery("");
            }}
          >
            Clear
          </Button>
        ) : null}
      </form>
      {helpOpen ? (
        <OpsSupportShortcutCard onClose={() => setHelpOpen(false)} />
      ) : null}

      {isLoading ? <QueueSkeleton /> : null}

      {error && !data ? (
        <OpsErrorCard
          title="Tickets could not be loaded"
          message={supportLoadError(error)}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {data ? (
        <div className="space-y-4">
          {error ? (
            <OpsErrorCard
              title="Tickets could not be loaded"
              message={supportLoadError(error)}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          ) : null}

          {searching ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Matches for {urlQuery}. Closed tickets are included.
            </p>
          ) : (
            <OpsPageTabs
              aria-label="Support queue"
              activeTab={view}
              onTabChange={selectView}
              tabs={OPS_SUPPORT_QUEUE_VIEWS.map((item) => ({
                id: item.id,
                label: `${item.label} ${formatOpsNumber(counts[item.id])}`,
              }))}
            />
          )}

          {data.truncated ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Showing the first {formatOpsNumber(OPS_SUPPORT_QUEUE_FETCH_LIMIT)}{" "}
              open tickets, soonest reply first.
            </p>
          ) : null}

          {empty ? (
            <div data-testid="ops-support-empty">
              <OpsEmptyState title={empty.title} message={empty.message} />
            </div>
          ) : (
            <>
              <ul className="space-y-2 md:hidden" aria-label="Support tickets">
                {visible.map((ticket) => (
                  <li key={ticket.ref}>
                    <SupportQueueCard ticket={ticket} now={now} view={view} />
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <SupportQueueTable tickets={visible} now={now} view={view} />
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SupportQueueCard({
  ticket,
  now,
  view,
}: {
  ticket: OpsSupportQueueTicket;
  now: Date;
  view: OpsSupportQueueView;
}) {
  const plan = requesterPlan(ticket.planHint);
  return (
    <Link
      href={opsSupportTicketPath(ticket.ref, view)}
      className="captain-focus-ring block rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-3 hover:bg-[var(--ops-hover)]"
    >
      <p className="text-sm text-[var(--ops-muted)]">
        <span className="font-mono">{ticket.ref}</span>
        {" · "}
        {formatOpsWhen(ticket.lastActivityAt)}
        {plan ? ` · ${plan}` : ""}
      </p>
      <p className="mt-1 text-base font-semibold text-[var(--ops-fg)]">
        {ticket.subject}
      </p>
      {ticket.preview ? (
        <p className="mt-1 truncate text-sm text-[var(--ops-muted)]">
          {ticket.preview}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <OpsSupportSlaPill ticket={ticket} now={now} />
        {ticket.severity ? (
          <OpsSupportSeverityPill severity={ticket.severity} />
        ) : null}
        <span className="text-sm text-[var(--ops-fg)]">
          {opsSupportTopicLabel(ticket.category)}
        </span>
      </div>
    </Link>
  );
}

function SupportQueueTable({
  tickets,
  now,
  view,
}: {
  tickets: OpsSupportQueueTicket[];
  now: Date;
  view: OpsSupportQueueView;
}) {
  const router = useRouter();
  return (
    <OpsTableFrame>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Ref</TableHead>
            <TableHead>Subject</TableHead>
            <TableHead>Requester</TableHead>
            <TableHead>Topic</TableHead>
            <TableHead>Severity</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>SLA</TableHead>
            <TableHead>Last activity</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tickets.map((ticket) => {
            const plan = requesterPlan(ticket.planHint);
            const who = ticket.name || ticket.email;
            const href = opsSupportTicketPath(ticket.ref, view);
            return (
              <TableRow
                key={ticket.ref}
                tabIndex={0}
                className="cursor-pointer"
                aria-label={`Open ${ticket.ref} ${ticket.subject}`}
                onClick={(event) => {
                  if (!opsTableRowShouldOpen(event)) return;
                  router.push(href);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  if (!opsTableRowShouldOpen(event)) return;
                  event.preventDefault();
                  router.push(href);
                }}
              >
                <TableCell className="font-mono text-sm">
                  <Link
                    href={href}
                    className="captain-focus-ring rounded-sm hover:underline"
                  >
                    {ticket.ref}
                  </Link>
                </TableCell>
                <TableCell className="max-w-sm whitespace-normal">
                  <Link
                    href={href}
                    className="captain-focus-ring rounded-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                  >
                    {ticket.subject}
                  </Link>
                  {ticket.preview ? (
                    <p className="mt-0.5 line-clamp-2 text-sm text-[var(--ops-muted)]">
                      {ticket.preview}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell className="max-w-xs whitespace-normal">
                  <p className="text-[var(--ops-fg)]">{who}</p>
                  {ticket.name || plan ? (
                    <p className="text-sm text-[var(--ops-muted)]">
                      {ticket.name ? ticket.email : null}
                      {ticket.name && plan ? " · " : ""}
                      {plan}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell>{opsSupportTopicLabel(ticket.category)}</TableCell>
                <TableCell>
                  {ticket.severity ? (
                    <OpsSupportSeverityPill severity={ticket.severity} />
                  ) : (
                    <span className="text-[var(--ops-muted)]">—</span>
                  )}
                </TableCell>
                <TableCell>
                  {opsSupportStatusAppearance(ticket.status) === "accent" ? (
                    <OpsSupportAccentPill
                      label={opsSupportStatusLabel(ticket.status)}
                    />
                  ) : (
                    <StatusPill
                      status={opsSupportStatusPillStatus(ticket.status)}
                      label={opsSupportStatusLabel(ticket.status)}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <OpsSupportSlaPill ticket={ticket} now={now} />
                </TableCell>
                <TableCell className="text-sm text-[var(--ops-muted)]">
                  {formatOpsWhen(ticket.lastActivityAt)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </OpsTableFrame>
  );
}

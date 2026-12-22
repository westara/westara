"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type Ref, useEffect, useMemo, useRef } from "react";

import { OpsSupportSlaPill } from "@/components/ops/ops-support-pills";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  OPS_SUPPORT_QUEUE_QUERY_KEY,
  OPS_SUPPORT_QUEUE_VIEWS,
  type OpsSupportQueuePayload,
  type OpsSupportQueueTicket,
  opsSupportQueueNeighbor,
  parseOpsSupportQueueView,
  selectOpsSupportQueue,
  sortOpsSupportQueue,
} from "@/lib/ops/ops-support-queue-shared";
import { opsSupportTicketPath } from "@/lib/ops/ops-support-ticket-shared";
import { cn } from "@/lib/utils";

const WIDE_QUEUE = "(min-width: 1440px)";

export function OpsSupportQueueRail({ ticketRef }: { ticketRef: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const view = parseOpsSupportQueueView(searchParams.get("view"));
  const activeLink = useRef<HTMLAnchorElement>(null);
  const { data, isLoading, dataUpdatedAt } = useQuery({
    queryKey: OPS_SUPPORT_QUEUE_QUERY_KEY,
    queryFn: () =>
      fetchOpsJson<OpsSupportQueuePayload>("/api/ops/support/tickets"),
  });
  const now = useMemo(() => new Date(dataUpdatedAt), [dataUpdatedAt]);
  const visible = useMemo(
    () =>
      sortOpsSupportQueue(
        selectOpsSupportQueue(data?.tickets ?? [], view, now),
      ),
    [data?.tickets, view, now],
  );
  const viewLabel =
    OPS_SUPPORT_QUEUE_VIEWS.find((item) => item.id === view)?.label ??
    "Due today";

  useEffect(() => {
    const link = activeLink.current;
    if (link?.dataset.ref === ticketRef) {
      link.scrollIntoView({ block: "nearest" });
    }
  }, [ticketRef]);

  useEffect(() => {
    const media = window.matchMedia(WIDE_QUEUE);
    function onKey(event: KeyboardEvent) {
      if (!media.matches) return;
      if (document.body.dataset.opsSupportHelp === "open") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== "j" && event.key !== "k") return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      const direction = event.key === "j" ? 1 : -1;
      const next = opsSupportQueueNeighbor(
        visible.map((ticket) => ticket.ref),
        ticketRef,
        direction,
      );
      if (!next) return;
      event.preventDefault();
      router.push(opsSupportTicketPath(next, view));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, ticketRef, view, visible]);

  return (
    <nav
      aria-label="Open tickets"
      className="sticky top-6 hidden max-h-[calc(100dvh-4.5rem)] overflow-y-auto min-[1440px]:block"
    >
      <p className="px-2 pb-2 text-sm text-[var(--ops-muted)]">
        {viewLabel}. j and k move.
      </p>
      {isLoading ? (
        <div className="space-y-2" role="status" aria-busy="true">
          <span className="sr-only">Loading support tickets…</span>
          <Skeleton className="h-14 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-14 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : visible.length === 0 ? (
        <p className="px-2 text-sm text-[var(--ops-muted)]">
          No tickets in this view.
        </p>
      ) : (
        <ul className="space-y-1">
          {visible.map((ticket) => (
            <li key={ticket.ref}>
              <QueueRailLink
                ticket={ticket}
                now={now}
                view={view}
                active={ticket.ref === ticketRef}
                linkRef={ticket.ref === ticketRef ? activeLink : undefined}
              />
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

function QueueRailLink({
  ticket,
  now,
  view,
  active,
  linkRef,
}: {
  ticket: OpsSupportQueueTicket;
  now: Date;
  view: ReturnType<typeof parseOpsSupportQueueView>;
  active: boolean;
  linkRef?: Ref<HTMLAnchorElement>;
}) {
  return (
    <Link
      ref={linkRef}
      href={opsSupportTicketPath(ticket.ref, view)}
      data-ref={ticket.ref}
      aria-current={active ? "page" : undefined}
      className={cn(
        "captain-focus-ring block rounded-md px-2 py-2 hover:bg-[var(--ops-hover)]",
        active && "bg-[var(--ops-hover)]",
      )}
    >
      <span className="font-mono text-sm text-[var(--ops-muted)]">
        {ticket.ref}
      </span>
      <span className="mt-0.5 block truncate text-sm font-medium text-[var(--ops-fg)]">
        {ticket.subject}
      </span>
      <span className="mt-1 inline-flex">
        <OpsSupportSlaPill ticket={ticket} now={now} />
      </span>
    </Link>
  );
}

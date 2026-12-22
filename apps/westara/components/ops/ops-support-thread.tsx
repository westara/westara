"use client";

import { useEffect, useRef } from "react";

import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import type { OpsSupportTicketDetail } from "@/lib/ops/ops-support-ticket-shared";
import {
  opsSupportMessageByline,
  opsSupportThread,
} from "@/lib/ops/ops-support-ticket-shared";
import {
  opsSupportTimelineByline,
  opsSupportTimelineDays,
  opsSupportTimelineSide,
} from "@/lib/ops/ops-support-timeline-shared";
import { cn } from "@/lib/utils";

export function TicketThread({
  detail,
  now,
}: {
  detail: OpsSupportTicketDetail;
  now: Date;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const entries = opsSupportThread(detail);
  const days = opsSupportTimelineDays(entries, now);

  const threadKey = `${detail.ref}:${entries.length}`;
  useEffect(() => {
    const node = scrollerRef.current;
    if (!node || threadKey.length === 0) return;
    node.scrollTop = node.scrollHeight;
  }, [threadKey]);

  if (entries.length === 0) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <OpsEmptyState
          title="No message stored"
          message="The inbound message is missing."
        />
      </div>
    );
  }

  return (
    <div
      ref={scrollerRef}
      data-testid="ops-support-timeline"
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <ol className="space-y-1">
        {days.map((day) => (
          <li key={day.day} className="list-none">
            <p className="sticky top-0 z-10 bg-[var(--ops-bg)]/95 py-2 text-center text-sm text-[var(--ops-muted)] backdrop-blur-sm">
              {day.label}
            </p>
            <ol className="space-y-3">
              {day.entries.map((entry) =>
                entry.type === "confirmation" ? (
                  <TicketEvent
                    key="confirmation"
                    kind="confirmation"
                    name="System"
                    at={entry.at}
                    now={now}
                    body="Auto-confirmation sent"
                  />
                ) : (
                  <TicketMessage
                    key={entry.message.id}
                    message={entry.message}
                    requesterName={detail.name}
                    now={now}
                  />
                ),
              )}
            </ol>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TicketMessage({
  message,
  requesterName,
  now,
}: {
  message: OpsSupportTicketDetail["messages"][number];
  requesterName: string | null;
  now: Date;
}) {
  const name = opsSupportMessageByline(message, requesterName);
  if (message.kind === "event") {
    return (
      <TicketEvent
        kind="event"
        name={name}
        at={message.createdAt}
        now={now}
        body={message.body}
      />
    );
  }
  const byline = opsSupportTimelineByline({
    kind: message.kind,
    name,
    at: message.createdAt,
    now,
  });
  const side = opsSupportTimelineSide(message.kind);
  const note = message.kind === "note";
  const outbound = message.kind === "outbound";
  return (
    <li className={cn("flex list-none", side === "end" && "justify-end")}>
      <article
        className={cn(
          "w-full max-w-[40rem] rounded-md border px-3 py-3",
          side === "end" && "ml-8",
          side === "start" && "mr-8",
          note &&
            "border-dashed border-[color-mix(in_srgb,var(--ops-accent)_40%,var(--ops-border))] bg-[var(--ops-bg)]",
          outbound &&
            "border-[color-mix(in_srgb,var(--ops-accent)_45%,var(--ops-border))] bg-[color-mix(in_srgb,var(--ops-accent)_12%,var(--ops-panel))]",
          !note &&
            !outbound &&
            "border-[var(--ops-border)] bg-[var(--ops-panel)]",
        )}
      >
        <p className="text-sm text-[var(--ops-muted)]">
          <time dateTime={message.createdAt} title={byline.title}>
            {byline.text}
          </time>
        </p>
        <p className="mt-2 whitespace-pre-wrap break-words text-base text-[var(--ops-fg)] lg:text-sm">
          {message.body}
        </p>
        {outbound && !message.sentAt ? (
          <p className="mt-2 text-sm text-[var(--ops-muted)]">Not sent yet.</p>
        ) : null}
      </article>
    </li>
  );
}

function TicketEvent({
  kind,
  name,
  at,
  now,
  body,
}: {
  kind: string;
  name: string;
  at: string;
  now: Date;
  body: string;
}) {
  const byline = opsSupportTimelineByline({ kind, name, at, now });
  return (
    <li className="flex list-none justify-center py-1">
      <p className="max-w-md rounded-full border border-[var(--ops-border)] bg-[var(--ops-hover)] px-3 py-1 text-center text-sm text-[var(--ops-muted)]">
        <time dateTime={at} title={byline.title}>
          {byline.text}
        </time>
        <span className="mt-0.5 block text-[var(--ops-fg)]">{body}</span>
      </p>
    </li>
  );
}

"use client";

import type { CustomerTimelineSnapshot } from "@/lib/ops/customer-timeline-shared";

export function OpsCustomerTimeline({
  timeline,
  isLoading,
  error,
}: {
  timeline: CustomerTimelineSnapshot | undefined;
  isLoading: boolean;
  error: Error | null;
}) {
  const events = timeline?.events ?? [];
  return (
    <div className="space-y-2" data-testid="ops-customer-timeline">
      <p className="text-sm font-medium">Customer timeline</p>
      <p className="text-sm text-[var(--ops-muted)]">
        Signup, trial, paid, cancel, and comeback. Times are Europe/Berlin.
        Stripe and the app count once for the same moment.
      </p>
      {isLoading ? (
        <p className="text-sm text-[var(--ops-muted)]">Loading timeline…</p>
      ) : null}
      {error ? (
        <p className="text-sm text-[var(--ops-destructive)]">{error.message}</p>
      ) : null}
      {!isLoading && !error && events.length === 0 ? (
        <p className="text-sm text-[var(--ops-muted)]">No timeline events.</p>
      ) : null}
      {events.length > 0 ? (
        <ol className="m-0 list-none space-y-2 p-0">
          {events.map((event) => (
            <li
              key={event.id}
              className="rounded-md border border-[var(--ops-border)] px-3 py-2"
            >
              <p className="text-sm font-medium">{event.label}</p>
              <p className="mt-0.5 text-sm text-[var(--ops-muted)]">
                <time dateTime={event.at}>{event.atLabel}</time>
                {` · ${event.sourceLabel}`}
              </p>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

"use client";

import { OpsStripeDashboardLink } from "@/components/ops/ops-stripe-link";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import type { OpsTenantPaymentsSnapshot } from "@/lib/ops/tenant-payments-shared";

export function OpsPaymentTimeline({
  payments,
  isLoading,
  error,
  note,
  emptyMessage = "No payment events yet",
}: {
  payments: OpsTenantPaymentsSnapshot | undefined;
  isLoading: boolean;
  error: Error | null;
  note: string;
  emptyMessage?: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Payment timeline</p>
      <p className="text-xs text-[var(--ops-muted)]">{note}</p>
      {payments?.stripeError ? (
        <p className="text-xs text-[var(--ops-badge-staff-fg)]">
          {payments.stripeError}
        </p>
      ) : null}
      {isLoading ? (
        <p className="text-xs text-[var(--ops-muted)]">Loading payments…</p>
      ) : null}
      {error ? (
        <p className="text-xs text-[var(--ops-destructive)]">{error.message}</p>
      ) : null}
      {payments && payments.events.length === 0 && !isLoading ? (
        <p className="text-xs text-[var(--ops-muted)]">{emptyMessage}</p>
      ) : null}
      {payments?.events.length ? (
        <ul className="space-y-2">
          {payments.events.map((event) => (
            <li
              key={event.id}
              className="rounded-md border border-[var(--ops-border)] px-3 py-2"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">{event.title}</p>
                {event.amountLabel ? (
                  <p className="font-mono text-xs tabular-nums">
                    {event.amountLabel}
                  </p>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-[var(--ops-muted)]">
                {formatOpsWhen(event.at)}
                {event.status ? ` · ${event.status}` : ""}
                {event.detail ? ` · ${event.detail}` : ""}
              </p>
              {event.href ? (
                <p className="mt-1">
                  <OpsStripeDashboardLink
                    href={event.href}
                    label={
                      event.kind === "btcpay_invoice"
                        ? "Open invoice"
                        : "Open in Stripe"
                    }
                  />
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

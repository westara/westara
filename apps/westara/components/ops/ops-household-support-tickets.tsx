"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { StatusPill } from "@/components/ops/status-pill";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  opsSupportStatusLabel,
  opsSupportStatusPillStatus,
  opsSupportTopicLabel,
} from "@/lib/ops/ops-support-queue-shared";
import { opsSupportTicketPath } from "@/lib/ops/ops-support-ticket-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";

type HouseholdTicket = {
  ref: string;
  status: string;
  subject: string;
  category: string;
  createdAt: string;
};

export function OpsHouseholdSupportTickets({
  householdId,
  ownerEmail,
  active,
}: {
  householdId: string;
  ownerEmail?: string | null;
  active: boolean;
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["ops-household-support-tickets", householdId],
    enabled: active,
    queryFn: () =>
      fetchOpsJson<{ tickets: HouseholdTicket[] }>(
        `/api/ops/support/households/${householdId}/tickets`,
      ),
  });
  const tickets = data?.tickets ?? [];

  return (
    <Card className={OPS_CARD_CLASS} aria-label="Hilfe und Kontakt">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-base">Support tickets</CardTitle>
          <CardDescription>
            In-app Hilfe & Kontakt history for this household.
          </CardDescription>
        </div>
        {ownerEmail ? (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Link
              href={`/ops/support?q=${encodeURIComponent(ownerEmail)}`}
              className="captain-focus-ring font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
            >
              All tickets
            </Link>
            <Link
              href={`/ops/contracts?q=${encodeURIComponent(ownerEmail)}`}
              className="captain-focus-ring font-medium text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
            >
              Contracts
            </Link>
          </div>
        ) : null}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-[var(--ops-muted)]" role="status">
            Loading tickets…
          </p>
        ) : null}
        {error ? (
          <p className="text-sm text-[var(--ops-muted)]">
            Tickets could not be loaded.
          </p>
        ) : null}
        {data && tickets.length === 0 ? (
          <p className="text-sm text-[var(--ops-muted)]">
            No Hilfe & Kontakt tickets for this household.
          </p>
        ) : null}
        {tickets.length > 0 ? (
          <ul className="divide-y divide-[var(--ops-border)] rounded-lg border border-[var(--ops-border)]">
            {tickets.map((ticket) => (
              <li key={ticket.ref}>
                <Link
                  href={opsSupportTicketPath(ticket.ref, "open")}
                  className="captain-focus-ring block px-3 py-2.5 transition-colors hover:bg-[var(--ops-hover)]"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ops-muted)]">
                    <span className="font-mono text-[var(--ops-fg)]">
                      {ticket.ref}
                    </span>
                    <StatusPill
                      status={opsSupportStatusPillStatus(ticket.status)}
                      label={opsSupportStatusLabel(ticket.status)}
                    />
                    <span>{opsSupportTopicLabel(ticket.category)}</span>
                    <span>· {formatOpsWhen(ticket.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-[var(--ops-fg)]">
                    {ticket.subject}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

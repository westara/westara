"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  opsSupportStatusLabel,
  opsSupportTopicLabel,
} from "@/lib/ops/ops-support-queue-shared";
import { opsSupportTicketPath } from "@/lib/ops/ops-support-ticket-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";

type HouseholdTicket = {
  ref: string;
  status: string;
  subject: string;
  category: string;
  createdAt: string;
};

export function OpsHouseholdSupportTickets({
  householdId,
  active,
}: {
  householdId: string;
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
    <section className="space-y-2" aria-label="Hilfe und Kontakt">
      <h2 className="text-base font-medium text-[var(--ops-fg)]">
        Hilfe & Kontakt
      </h2>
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
                className="captain-focus-ring block px-3 py-3 hover:bg-[var(--ops-hover)]"
              >
                <p className="text-sm text-[var(--ops-muted)]">
                  <span className="font-mono">{ticket.ref}</span>
                  {" · "}
                  {opsSupportStatusLabel(ticket.status)}
                  {" · "}
                  {opsSupportTopicLabel(ticket.category)}
                  {" · "}
                  {formatOpsWhen(ticket.createdAt)}
                </p>
                <p className="mt-1 text-base font-semibold text-[var(--ops-fg)] sm:text-sm sm:font-medium">
                  {ticket.subject}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

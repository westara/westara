import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import { OpsSupportTicketPanel } from "@/components/ops/ops-support-ticket-panel";
import { isOpsSupportRef } from "@/lib/ops/ops-support-ticket-shared";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

type SupportTicketPageProps = {
  params: Promise<{ ref: string }>;
};

export async function generateMetadata({
  params,
}: SupportTicketPageProps): Promise<Metadata> {
  const { ref } = await params;
  if (!isOpsSupportRef(ref)) return { title: "Support · Captain Ops" };
  return { title: `${ref} · Support · Captain Ops` };
}

/** Ticket. Triage can set status and severity. Reply stays off this page. */
export default async function OpsSupportTicketPage({
  params,
}: SupportTicketPageProps) {
  const { ref } = await params;
  if (!isOpsSupportRef(ref)) notFound();

  await requireOpsPageAccess("support:view", {
    callbackPath: `/ops/support/${ref}`,
  });

  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <OpsSupportTicketPanel ticketRef={ref} />
    </Suspense>
  );
}

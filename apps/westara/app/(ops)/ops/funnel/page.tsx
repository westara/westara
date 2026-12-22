import type { Metadata } from "next";

import { OpsFunnelPanel } from "@/components/ops/ops-funnel-panel";
import { loadProductFunnelWeeks } from "@/lib/analytics/funnel-query";
import type { FunnelWeek } from "@/lib/analytics/funnel-shared";
import { loadUmamiFunnel } from "@/lib/analytics/umami-funnel-query";
import type { UmamiFunnelEventRow } from "@/lib/analytics/umami-funnel-shared";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Funnel · Captain Ops",
};

export default async function OpsFunnelPage() {
  await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/funnel",
  });

  let weeks: FunnelWeek[] = [];
  let paidStartUnknown = 0;
  let error: string | null = null;
  let umamiConnected = false;
  let umamiNote: string | null = null;
  let umamiEvents: UmamiFunnelEventRow[] = [];
  try {
    const report = await loadProductFunnelWeeks();
    weeks = report.weeks;
    paidStartUnknown = report.paidStartUnknown;
    const umami = await loadUmamiFunnel(weeks);
    weeks = umami.weeks;
    umamiConnected = umami.connected;
    umamiNote = umami.note;
    umamiEvents = umami.events;
  } catch {
    error = "Funnel aggregates are unavailable.";
  }

  return (
    <OpsFunnelPanel
      weeks={weeks}
      paidStartUnknown={paidStartUnknown}
      error={error}
      umamiConnected={umamiConnected}
      umamiNote={error ? null : umamiNote}
      umamiEvents={error ? [] : umamiEvents}
    />
  );
}

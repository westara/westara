import type { Metadata } from "next";

import { OpsFunnelPanel } from "@/components/ops/ops-funnel-panel";
import { loadProductFunnelWeeks } from "@/lib/analytics/funnel-query";
import type {
  FunnelAttributionReport,
  FunnelWeek,
} from "@/lib/analytics/funnel-shared";
import {
  loadUmamiAttribution,
  loadUmamiFunnel,
} from "@/lib/analytics/umami-funnel-query";
import type {
  UmamiAttributionSnapshot,
  UmamiFunnelEventRow,
} from "@/lib/analytics/umami-funnel-shared";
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
  let attribution: FunnelAttributionReport | null = null;
  let error: string | null = null;
  let umamiConnected = false;
  let umamiNote: string | null = null;
  let umamiEvents: UmamiFunnelEventRow[] = [];
  let umamiAttribution: UmamiAttributionSnapshot | null = null;
  try {
    const report = await loadProductFunnelWeeks();
    weeks = report.weeks;
    paidStartUnknown = report.paidStartUnknown;
    attribution = report.attribution28d;
    const [umami, umamiAttr] = await Promise.all([
      loadUmamiFunnel(weeks),
      loadUmamiAttribution(28),
    ]);
    weeks = umami.weeks;
    umamiConnected = umami.connected;
    umamiNote = umami.note;
    umamiEvents = umami.events;
    umamiAttribution = umamiAttr;
  } catch {
    error = "Funnel aggregates are unavailable.";
  }

  return (
    <OpsFunnelPanel
      weeks={weeks}
      paidStartUnknown={paidStartUnknown}
      attribution={error ? null : attribution}
      error={error}
      umamiConnected={umamiConnected}
      umamiNote={error ? null : umamiNote}
      umamiEvents={error ? [] : umamiEvents}
      umamiAttribution={error ? null : umamiAttribution}
    />
  );
}

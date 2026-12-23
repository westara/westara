"use client";

import { MARKETING_LOCALES } from "@captain/marketing-shared";
import { Download } from "lucide-react";

import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { Button } from "@/components/ui/button";
import type {
  FunnelAttributionBucket,
  FunnelAttributionReport,
  FunnelWeek,
} from "@/lib/analytics/funnel-shared";
import { funnelWeeksToCsv } from "@/lib/analytics/funnel-shared";
import type {
  UmamiAttributionSnapshot,
  UmamiFunnelEventRow,
  UmamiMetricRow,
} from "@/lib/analytics/umami-funnel-shared";

function blankNumber(value: number | null): string {
  return value == null ? "–" : String(value);
}

function shareLabel(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${Math.round(value * 100)}\u00a0%`;
}

function formatMedianMinutes(minutes: number | null): string {
  if (minutes == null || !Number.isFinite(minutes)) return "–";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  return h > 0 ? `${d}d ${h}h` : `${d}d`;
}

/** Only non-zero locales so empty weeks stay single-line and scannable. */
function activeLocaleLine(week: FunnelWeek): string | null {
  const parts: string[] = [];
  for (const locale of MARKETING_LOCALES) {
    const count = week.signUpsByLocale[locale] ?? 0;
    if (count > 0) parts.push(`${locale} ${count}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function OpsFunnelPanel({
  weeks,
  paidStartUnknown,
  attribution = null,
  error,
  umamiConnected = false,
  umamiNote = null,
  umamiEvents = [],
  umamiAttribution = null,
}: {
  weeks: FunnelWeek[];
  /** Paid SaaS households whose first card payment week is unknown. */
  paidStartUnknown: number;
  /** Rolling 28-day aggregate signup attribution (`utm_source`, `utm_campaign`, `ref`). */
  attribution?: FunnelAttributionReport | null;
  error?: string | null;
  umamiConnected?: boolean;
  umamiNote?: string | null;
  umamiEvents?: UmamiFunnelEventRow[];
  umamiAttribution?: UmamiAttributionSnapshot | null;
}) {
  function download() {
    const csv = funnelWeeksToCsv(
      weeks,
      error ? undefined : { paidStartUnknown },
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "westara-funnel.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="flex w-full flex-col gap-6 text-[var(--ops-fg)]">
      <OpsPageHeader
        title="Funnel"
        description={
          umamiConnected
            ? "Twelve ISO weeks (Europe/Berlin). Product cohorts paired with Umami visits and sign-up clicks."
            : "Twelve ISO weeks (Europe/Berlin). Product cohorts; connect Umami to populate visits and sign-up clicks."
        }
        backHref="/ops"
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={download}
          >
            <Download className="size-3.5" aria-hidden />
            Download CSV
          </Button>
        }
      />

      {!error ? (
        <div className="flex flex-wrap items-center gap-2">
          <OpsMetricChip>
            Paid, start week unknown · {paidStartUnknown}
          </OpsMetricChip>
          <OpsMetricChip>
            Umami · {umamiConnected ? "Connected" : "Not configured"}
          </OpsMetricChip>
          {umamiNote ? (
            <p className="text-xs text-[var(--ops-muted)]" role="status">
              {umamiNote}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-[var(--ops-fg)]" role="status">
          {error}
        </p>
      )}

      <div className="ops-phone-stack overflow-x-auto rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--ops-border)] text-xs text-[var(--ops-muted)]">
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Week
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Visits
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Clicks
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Sign-ups
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Trial starts
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                First imports
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Day-7 returns
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Conversions
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Net worth, 7 days
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                First number, same day
              </th>
              <th className="whitespace-nowrap px-3 py-2.5 font-medium">
                Median minutes
              </th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => {
              const locales = activeLocaleLine(week);
              return (
                <tr
                  key={week.weekStart}
                  className="border-b border-[var(--ops-border)] align-middle last:border-b-0"
                >
                  <th
                    className="whitespace-nowrap px-3 py-2 text-left font-medium"
                    scope="row"
                  >
                    <span className="font-mono text-xs">{week.label}</span>
                    {locales ? (
                      <span className="mt-0.5 block text-xs font-normal text-[var(--ops-muted)]">
                        {locales}
                      </span>
                    ) : null}
                  </th>
                  <td
                    data-label="Visits"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {blankNumber(week.visits)}
                  </td>
                  <td
                    data-label="Sign-up clicks"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {blankNumber(week.signupClicks)}
                  </td>
                  <td
                    data-label="Sign-ups"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {week.signUps}
                  </td>
                  <td
                    data-label="Trial starts"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {week.trialStarts}
                  </td>
                  <td
                    data-label="First imports"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {week.firstImports}
                  </td>
                  <td
                    data-label="Day-7 returns"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {week.day7Returns}
                  </td>
                  <td
                    data-label="Conversions"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {week.conversions}
                  </td>
                  <td
                    data-label="Net worth, 7 days"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {shareLabel(week.firstNetWorthRate)}
                  </td>
                  <td
                    data-label="First number, same day"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {shareLabel(week.firstSessionRealBookRate)}
                  </td>
                  <td
                    data-label="Median minutes"
                    title={
                      week.medianMinutesToRealBook != null
                        ? `${week.medianMinutesToRealBook} min`
                        : undefined
                    }
                    className="whitespace-nowrap px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {formatMedianMinutes(week.medianMinutesToRealBook)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {attribution ? (
        <OpsFunnelAttributionSection
          attribution={attribution}
          umamiAttribution={umamiAttribution}
          umamiConnected={umamiConnected}
          umamiEvents={umamiEvents}
        />
      ) : umamiEvents.length > 0 ? (
        <UmamiEventsBlock umamiEvents={umamiEvents} />
      ) : null}
    </section>
  );
}

type MergedAttributionRow = {
  key: string;
  sessions: number | null;
  signUps: number;
  trialStarts: number;
  firstImports: number;
  day7Returns: number;
  conversions: number;
};

function mergeAttributionWithUmami(
  dbRows: readonly FunnelAttributionBucket[],
  umamiRows: readonly UmamiMetricRow[] | undefined,
  umamiConnected: boolean,
): MergedAttributionRow[] {
  const byKey = new Map<string, MergedAttributionRow>();
  for (const row of dbRows) {
    byKey.set(row.key, {
      key: row.key,
      sessions: umamiConnected ? 0 : null,
      signUps: row.signUps,
      trialStarts: row.trialStarts,
      firstImports: row.firstImports,
      day7Returns: row.day7Returns,
      conversions: row.conversions,
    });
  }
  if (umamiRows) {
    for (const row of umamiRows) {
      const existing = byKey.get(row.value);
      if (existing) {
        existing.sessions = row.count;
      } else {
        byKey.set(row.value, {
          key: row.value,
          sessions: row.count,
          signUps: 0,
          trialStarts: 0,
          firstImports: 0,
          day7Returns: 0,
          conversions: 0,
        });
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      b.signUps - a.signUps ||
      (b.sessions ?? 0) - (a.sessions ?? 0) ||
      a.key.localeCompare(b.key),
  );
}

function OpsFunnelAttributionSection({
  attribution,
  umamiAttribution,
  umamiConnected,
  umamiEvents,
}: {
  attribution: FunnelAttributionReport;
  umamiAttribution: UmamiAttributionSnapshot | null;
  umamiConnected: boolean;
  umamiEvents: UmamiFunnelEventRow[];
}) {
  const sourceRows = mergeAttributionWithUmami(
    attribution.bySource,
    umamiAttribution?.bySource,
    umamiConnected,
  );
  const campaignRows = mergeAttributionWithUmami(
    attribution.byCampaign,
    umamiAttribution?.byCampaign,
    umamiConnected,
  );
  const helpPages = umamiAttribution?.topHelpPages ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight">
          Channel &amp; pillar attribution ({attribution.windowDays} days)
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-[var(--ops-muted)]">
          Rolling {attribution.windowDays}-day aggregate outcomes from signup
          tags (utm_source, utm_campaign, ref), joined to first import, day-7
          return, and paid conversion. Counts only. No user identifiers.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AttributionTable
          title="By channel (utm_source)"
          keyHeading="Channel"
          rows={sourceRows}
          showSessions={umamiConnected}
          emptyMessage="No attributed sign-ups or UTM sessions in this window."
        />
        <AttributionTable
          title="By pillar / campaign (utm_campaign)"
          keyHeading="Pillar / campaign"
          rows={campaignRows}
          showSessions={umamiConnected}
          emptyMessage="No utm_campaign tags recorded yet. Use the UTM builder on Live."
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AttributionTable
          title="By referral code (ref · /e/code)"
          keyHeading="Ref code"
          rows={attribution.byRef.map((row) => ({
            ...row,
            sessions: null,
          }))}
          showSessions={false}
          emptyMessage="No referral-code sign-ups yet. Share westara.io/e/<code> links from Grants."
        />
        {helpPages.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">
              Top Help pages (Umami · {attribution.windowDays}d)
            </h3>
            <div className="ops-phone-stack overflow-x-auto rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)]">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--ops-border)] text-xs text-[var(--ops-muted)]">
                    <th className="px-3 py-2 font-medium">Help article</th>
                    <th className="px-3 py-2 text-right font-medium">Views</th>
                  </tr>
                </thead>
                <tbody>
                  {helpPages.map((page) => (
                    <tr
                      key={page.value}
                      className="border-b border-[var(--ops-border)] last:border-b-0"
                    >
                      <th
                        className="px-3 py-2 text-left font-mono text-xs font-medium"
                        scope="row"
                      >
                        {page.value}
                      </th>
                      <td
                        data-label="Views"
                        className="px-3 py-2 text-right font-mono text-xs tabular-nums"
                      >
                        {page.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : umamiEvents.length > 0 ? (
          <UmamiEventsBlock umamiEvents={umamiEvents} />
        ) : null}
      </div>

      {helpPages.length > 0 && umamiEvents.length > 0 ? (
        <div className="lg:max-w-xl">
          <UmamiEventsBlock umamiEvents={umamiEvents} />
        </div>
      ) : null}
    </div>
  );
}

function UmamiEventsBlock({
  umamiEvents,
}: {
  umamiEvents: UmamiFunnelEventRow[];
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">Umami events</h3>
        <span className="text-xs text-[var(--ops-muted)]">12-week totals</span>
      </div>
      <div className="ops-phone-stack overflow-x-auto rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--ops-border)] text-xs text-[var(--ops-muted)]">
              <th className="px-3 py-2 font-medium">Event</th>
              <th className="px-3 py-2 text-right font-medium">Count</th>
            </tr>
          </thead>
          <tbody>
            {umamiEvents.map((event) => (
              <tr
                key={event.name}
                className="border-b border-[var(--ops-border)] last:border-b-0"
              >
                <th
                  className="px-3 py-2 text-left font-mono text-xs font-medium"
                  scope="row"
                >
                  {event.name}
                </th>
                <td
                  data-label="Count"
                  className="px-3 py-2 text-right font-mono text-xs tabular-nums"
                >
                  {blankNumber(event.count)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AttributionTable({
  title,
  keyHeading,
  rows,
  showSessions,
  emptyMessage,
}: {
  title: string;
  keyHeading: string;
  rows: readonly MergedAttributionRow[];
  showSessions: boolean;
  emptyMessage: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-3 text-sm text-[var(--ops-muted)]">
          {emptyMessage}
        </p>
      ) : (
        <div className="ops-phone-stack overflow-x-auto rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--ops-border)] text-xs text-[var(--ops-muted)]">
                <th className="px-3 py-2 font-medium">{keyHeading}</th>
                {showSessions ? (
                  <th className="px-3 py-2 font-medium">Visits</th>
                ) : null}
                <th className="px-3 py-2 font-medium">Sign-ups</th>
                <th className="px-3 py-2 font-medium">Trials</th>
                <th className="px-3 py-2 font-medium">Imports</th>
                <th className="px-3 py-2 font-medium">D7</th>
                <th className="px-3 py-2 font-medium">Paid</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.key}
                  className="border-b border-[var(--ops-border)] last:border-b-0"
                >
                  <th
                    className="px-3 py-2 text-left font-mono text-xs font-medium"
                    scope="row"
                  >
                    {row.key}
                  </th>
                  {showSessions ? (
                    <td
                      data-label="Visits"
                      className="px-3 py-2 font-mono text-xs tabular-nums"
                    >
                      {blankNumber(row.sessions)}
                    </td>
                  ) : null}
                  <td
                    data-label="Sign-ups"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {row.signUps}
                  </td>
                  <td
                    data-label="Trials"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {row.trialStarts}
                  </td>
                  <td
                    data-label="Imports"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {row.firstImports}
                  </td>
                  <td
                    data-label="D7"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {row.day7Returns}
                  </td>
                  <td
                    data-label="Paid"
                    className="px-3 py-2 font-mono text-xs tabular-nums"
                  >
                    {row.conversions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

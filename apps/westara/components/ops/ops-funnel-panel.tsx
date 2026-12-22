"use client";

import { MARKETING_LOCALES } from "@captain/marketing-shared";
import type { FunnelWeek } from "@/lib/analytics/funnel-shared";
import { funnelWeeksToCsv } from "@/lib/analytics/funnel-shared";
import type { UmamiFunnelEventRow } from "@/lib/analytics/umami-funnel-shared";

function blankNumber(value: number | null): string {
  return value == null ? "—" : String(value);
}

function shareLabel(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}\u00a0%`;
}

function localeLine(week: FunnelWeek): string {
  return MARKETING_LOCALES.map(
    (locale) => `${locale} ${week.signUpsByLocale[locale] ?? 0}`,
  ).join(" · ");
}

export function OpsFunnelPanel({
  weeks,
  paidStartUnknown,
  error,
  umamiConnected = false,
  umamiNote = null,
  umamiEvents = [],
}: {
  weeks: FunnelWeek[];
  /** Paid SaaS households whose first card payment week is unknown. */
  paidStartUnknown: number;
  error?: string | null;
  umamiConnected?: boolean;
  umamiNote?: string | null;
  umamiEvents?: UmamiFunnelEventRow[];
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
    <section className="flex w-full flex-col gap-4 text-[var(--ops-fg)]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Funnel</h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--ops-fg)]">
            Twelve ISO weeks, Europe/Berlin. Sign-ups and the later steps are
            product cohorts.{" "}
            {umamiConnected
              ? "Visits are Umami sessions. Sign-up clicks are signup_click and marketing_cta_click."
              : "Visits and sign-up clicks fill from Umami when UMAMI_API_TOKEN is set."}
          </p>
          {umamiNote ? (
            <p
              className="mt-2 max-w-xl text-sm text-[var(--ops-fg)]"
              role="status"
            >
              {umamiNote}
            </p>
          ) : null}
          {error ? null : (
            <div className="mt-3 max-w-xl text-sm text-[var(--ops-fg)]">
              <p>
                <span className="font-medium">Paid, start week unknown</span>{" "}
                <span className="font-mono tabular-nums">
                  {paidStartUnknown}
                </span>
              </p>
              <p className="mt-1">
                Households on a paid SaaS plan whose first card payment week was
                not recorded.
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={download}
          className="captain-focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 text-sm font-medium text-[var(--ops-fg)] sm:w-auto"
        >
          Download CSV
        </button>
      </header>
      {error ? (
        <p className="text-sm text-[var(--ops-fg)]" role="status">
          {error}
        </p>
      ) : null}
      <div className="ops-phone-stack overflow-x-auto rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--ops-border)] text-[var(--ops-fg)]">
              <th className="px-3 py-2 font-medium">Week</th>
              <th className="px-3 py-2 font-medium">Visits</th>
              <th className="px-3 py-2 font-medium">Sign-up clicks</th>
              <th className="px-3 py-2 font-medium">Sign-ups</th>
              <th className="px-3 py-2 font-medium">First imports</th>
              <th className="px-3 py-2 font-medium">Day-7 returns</th>
              <th className="px-3 py-2 font-medium">Conversions</th>
              <th className="px-3 py-2 font-medium">Net worth, 7 days</th>
              <th className="px-3 py-2 font-medium">First number, same day</th>
              <th className="px-3 py-2 font-medium">Median minutes</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr
                key={week.weekStart}
                className="border-b border-[var(--ops-border)] align-top last:border-b-0"
              >
                <th className="px-3 py-2 text-left font-medium" scope="row">
                  <span className="font-mono">{week.label}</span>
                  <span className="mt-1 block text-sm font-normal leading-relaxed text-[var(--ops-fg)]">
                    {localeLine(week)}
                  </span>
                </th>
                <td
                  data-label="Visits"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {blankNumber(week.visits)}
                </td>
                <td
                  data-label="Sign-up clicks"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {blankNumber(week.signupClicks)}
                </td>
                <td
                  data-label="Sign-ups"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {week.signUps}
                </td>
                <td
                  data-label="First imports"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {week.firstImports}
                </td>
                <td
                  data-label="Day-7 returns"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {week.day7Returns}
                </td>
                <td
                  data-label="Conversions"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {week.conversions}
                </td>
                <td
                  data-label="Net worth, 7 days"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {shareLabel(week.firstNetWorthRate)}
                </td>
                <td
                  data-label="First number, same day"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {shareLabel(week.firstSessionRealBookRate)}
                </td>
                <td
                  data-label="Median minutes"
                  className="px-3 py-2 font-mono tabular-nums"
                >
                  {blankNumber(week.medianMinutesToRealBook)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {umamiEvents.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Umami events</h2>
          <p className="max-w-xl text-sm text-[var(--ops-fg)]">
            Counts for these twelve weeks.
          </p>
          <div className="ops-phone-stack overflow-x-auto rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)]">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--ops-border)] text-[var(--ops-fg)]">
                  <th className="px-3 py-2 font-medium">Event</th>
                  <th className="px-3 py-2 font-medium">Count</th>
                </tr>
              </thead>
              <tbody>
                {umamiEvents.map((event) => (
                  <tr
                    key={event.name}
                    className="border-b border-[var(--ops-border)] last:border-b-0"
                  >
                    <th
                      className="px-3 py-2 text-left font-mono font-medium"
                      scope="row"
                    >
                      {event.name}
                    </th>
                    <td
                      data-label="Count"
                      className="px-3 py-2 font-mono tabular-nums"
                    >
                      {blankNumber(event.count)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}

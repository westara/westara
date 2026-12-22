/**
 * Vertical timeline for a Hilfe & Kontakt ticket.
 * Days are Berlin calendar days. The thread stays oldest first.
 */

import {
  OPS_SUPPORT_TIME_ZONE,
  opsSupportBerlinDay,
} from "@/lib/ops/ops-support-queue-shared";
import {
  type OpsSupportThreadEntry,
  opsSupportMessageLabel,
} from "@/lib/ops/ops-support-ticket-shared";
import { formatOpsRelative, formatOpsWhen } from "@/lib/ops/ops-time-shared";

export type OpsSupportTimelineSide = "start" | "end" | "center";

export type OpsSupportTimelineDay = {
  day: string;
  label: string;
  entries: OpsSupportThreadEntry[];
};

const DAY_LABEL = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

function addCivilDays(yyyyMmDd: string, days: number): string {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatCivilDay(yyyyMmDd: string): string {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, 12));
  return DAY_LABEL.format(date);
}

/** Inbound sits left, outbound right, notes and events stay in their lanes. */
export function opsSupportTimelineSide(kind: string): OpsSupportTimelineSide {
  if (kind === "outbound") return "end";
  if (kind === "event" || kind === "confirmation") return "center";
  return "start";
}

export function opsSupportTimelineDayLabel(day: string, now: Date): string {
  const today = opsSupportBerlinDay(now);
  if (day === today) return "Today";
  if (day === addCivilDays(today, -1)) return "Yesterday";
  return formatCivilDay(day);
}

/**
 * Sticky day groups. `entries` must already be oldest first.
 * The zone is Europe/Berlin (`OPS_SUPPORT_TIME_ZONE`).
 */
export function opsSupportTimelineDays(
  entries: readonly OpsSupportThreadEntry[],
  now: Date,
): OpsSupportTimelineDay[] {
  const days: OpsSupportTimelineDay[] = [];
  for (const entry of entries) {
    const at = new Date(entry.at);
    const day = Number.isNaN(at.getTime())
      ? "unknown"
      : opsSupportBerlinDay(at);
    const label =
      day === "unknown" ? "Unknown day" : opsSupportTimelineDayLabel(day, now);
    const last = days.at(-1);
    if (!last || last.day !== day) {
      days.push({ day, label, entries: [entry] });
    } else {
      last.entries.push(entry);
    }
  }
  return days;
}

export function opsSupportTimelineByline(input: {
  kind: string;
  name: string;
  at: string;
  now: Date;
}): { text: string; title: string } {
  const kind =
    input.kind === "confirmation"
      ? "History"
      : opsSupportMessageLabel(input.kind);
  const relative = formatOpsRelative(input.at, input.now.getTime());
  return {
    text: `${kind} · ${input.name} · ${relative}`,
    title: formatOpsWhen(input.at),
  };
}

export { OPS_SUPPORT_TIME_ZONE };

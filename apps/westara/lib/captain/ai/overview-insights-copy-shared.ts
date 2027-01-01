/**
 * Number strings, dates and sentence assembly for Übersicht facts (P3).
 * Client-safe. Card, B1 lines, inbox and the model payload all use these, so
 * a number is formatted exactly one way.
 */

import type {
  OverviewFact,
  OverviewFactKind,
} from "@/lib/captain/ai/overview-insights-shared";
import {
  formatDateDayMonth,
  formatSignedMoney,
  protectNumericDisplay,
} from "@/lib/captain/core/formatters";
import { numberFormatLocale } from "@/lib/i18n/config";

/** The one number each template carries. */
export function overviewFactNumberKey(
  kind: OverviewFactKind,
): "amount" | "pct" {
  return kind === "week_spend_composition" ? "pct" : "amount";
}

export function formatOverviewPct(value: number, formatLocale: string): string {
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value / 100),
  );
}

/** more/less select for the week line: the sign of the change. */
export function overviewWeekSpendDirection(
  fact: Pick<OverviewFact, "values">,
): "more" | "less" {
  return (fact.values.pct ?? 0) < 0 ? "less" : "more";
}

/** Display string for the fact's number (base currency / one-decimal %). */
export function formatOverviewFactNumber(
  fact: Pick<OverviewFact, "kind" | "values">,
  options: { currency: string; formatLocale: string },
): string {
  if (fact.kind === "week_spend_composition") {
    // The sentence says more/less, so the number is the size of the change.
    return formatOverviewPct(
      Math.abs(fact.values.pct ?? 0),
      options.formatLocale,
    );
  }
  const amount = fact.values.amount ?? 0;
  if (
    fact.kind === "category_over_plan" ||
    fact.kind === "category_pace_soft_cap" ||
    fact.kind === "price_move_30d"
  ) {
    return formatSignedMoney(amount, options.currency, options.formatLocale);
  }
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(options.formatLocale), {
      style: "currency",
      currency: options.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount),
  );
}

/**
 * Plain form of a number string for the model and the validator: regular
 * spaces, ASCII minus, no word joiners.
 */
export function normalizeOverviewNumberText(text: string): string {
  return text
    .replace(/\u2060/g, "")
    .replace(/[\u00A0\u202F\u2009\u2007]/g, " ")
    .replace(/\u2212/g, "-");
}

export function formatOverviewMonth(
  period: { year: number; month: number },
  formatLocale: string,
): string {
  return new Date(Date.UTC(period.year, period.month - 1, 15)).toLocaleString(
    formatLocale,
    { month: "long", timeZone: "UTC" },
  );
}

/** `28.12.` (EN `28 Dec`) from an ISO date or timestamp; null when unparseable. */
export function formatOverviewDayMonth(
  iso: string | null,
  formatLocale: string,
): string | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return null;
  return formatDateDayMonth(match[0], formatLocale);
}

/** "today" | "yesterday" | day + month for an inbox row, in the given zone. */
export function overviewInboxDay(
  firstSeenAt: string | null,
  nowMs: number,
  timeZone: string,
  formatLocale: string,
): { kind: "today" | "yesterday" } | { kind: "date"; label: string } {
  if (!firstSeenAt) return { kind: "today" };
  const seen = Date.parse(firstSeenAt);
  if (!Number.isFinite(seen)) return { kind: "today" };
  const ymd = (ms: number) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  const seenDay = ymd(seen);
  if (seenDay === ymd(nowMs)) return { kind: "today" };
  if (seenDay === ymd(nowMs - 24 * 60 * 60 * 1000)) {
    return { kind: "yesterday" };
  }
  return {
    kind: "date",
    label: formatOverviewDayMonth(seenDay, formatLocale) ?? seenDay,
  };
}

/** Marker used to split a translated template around its number. */
export const OVERVIEW_NUMBER_SLOT = "\u0000n\u0000";

export type OverviewSentenceParts = {
  before: string;
  number: string;
  after: string;
};

/** Split a sentence around the first occurrence of its number string. */
export function splitOverviewSentence(
  sentence: string,
  number: string,
): OverviewSentenceParts | null {
  const slot = sentence.indexOf(OVERVIEW_NUMBER_SLOT);
  if (slot >= 0) {
    return {
      before: sentence.slice(0, slot),
      number,
      after: sentence.slice(slot + OVERVIEW_NUMBER_SLOT.length),
    };
  }
  const plainSentence = normalizeOverviewNumberText(sentence);
  const plainNumber = normalizeOverviewNumberText(number);
  const at = plainSentence.indexOf(plainNumber);
  if (at < 0 || !plainNumber) return null;
  // Map the plain index back: the plain form only drops U+2060 joiners.
  let rawIndex = 0;
  let plainIndex = 0;
  while (plainIndex < at && rawIndex < sentence.length) {
    if (sentence[rawIndex] !== "\u2060") plainIndex += 1;
    rawIndex += 1;
  }
  let end = rawIndex;
  let consumed = 0;
  while (consumed < plainNumber.length && end < sentence.length) {
    if (sentence[end] !== "\u2060") consumed += 1;
    end += 1;
  }
  return {
    before: sentence.slice(0, rawIndex),
    number,
    after: sentence.slice(end),
  };
}

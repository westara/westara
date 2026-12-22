import { usesEuropeanDateOrder } from "@/lib/i18n/config";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CALENDAR_GRID_DAYS = 42;

export type CalendarMonth = {
  year: number;
  month: number;
};

export type CalendarGridDay = {
  iso: string;
  day: number;
  inMonth: boolean;
};

export function isoDateFromParts(
  year: number,
  month: number,
  day: number,
): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isoDateToday(now = new Date()): string {
  return isoDateFromParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parseIsoCalendarDate(iso: string): CalendarMonth | null {
  if (!ISO_DATE_RE.test(iso)) return null;
  const year = Number.parseInt(iso.slice(0, 4), 10);
  const month = Number.parseInt(iso.slice(5, 7), 10);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    month < 1 ||
    month > 12
  ) {
    return null;
  }
  return { year, month };
}

export function calendarMonthFromIso(
  iso: string,
  now = new Date(),
): CalendarMonth {
  return (
    parseIsoCalendarDate(iso) ?? {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    }
  );
}

export function shiftCalendarMonth(
  month: CalendarMonth,
  delta: number,
): CalendarMonth {
  const index = month.year * 12 + (month.month - 1) + delta;
  const year = Math.floor(index / 12);
  const monthIndex = ((index % 12) + 12) % 12;
  return { year, month: monthIndex + 1 };
}

/** Monday for European product locales; Sunday otherwise. */
export function calendarWeekStartsOn(formatLocale: string): 0 | 1 {
  return usesEuropeanDateOrder(formatLocale) ? 1 : 0;
}

export function buildCalendarMonthGrid(
  month: CalendarMonth,
  weekStartsOn: 0 | 1,
): CalendarGridDay[] {
  const first = new Date(month.year, month.month - 1, 1);
  const weekday = first.getDay();
  const leading = (weekday - weekStartsOn + 7) % 7;
  const days: CalendarGridDay[] = [];

  for (let index = 0; index < CALENDAR_GRID_DAYS; index += 1) {
    const cell = new Date(month.year, month.month - 1, 1 - leading + index);
    const year = cell.getFullYear();
    const cellMonth = cell.getMonth() + 1;
    const day = cell.getDate();
    days.push({
      iso: isoDateFromParts(year, cellMonth, day),
      day,
      inMonth: year === month.year && cellMonth === month.month,
    });
  }

  return days;
}

function calendarIntlLocale(formatLocale: string): string {
  const tag = formatLocale.trim().toLowerCase();
  if (tag.startsWith("en")) return "en-GB";
  return formatLocale.trim() || "de-DE";
}

export function calendarMonthTitle(
  month: CalendarMonth,
  formatLocale: string,
): string {
  return new Intl.DateTimeFormat(calendarIntlLocale(formatLocale), {
    month: "short",
    year: "numeric",
  }).format(new Date(month.year, month.month - 1, 1));
}

export function calendarWeekdayLabels(
  formatLocale: string,
  weekStartsOn: 0 | 1,
): string[] {
  const labels: string[] = [];
  // 2026-08-02 is a Sunday — offset by weekStartsOn for the first column.
  for (let index = 0; index < 7; index += 1) {
    const date = new Date(2026, 7, 2 + weekStartsOn + index);
    const raw = new Intl.DateTimeFormat(calendarIntlLocale(formatLocale), {
      weekday: "short",
    }).format(date);
    labels.push(raw.replace(/\./g, "").slice(0, 2));
  }
  return labels;
}

/**
 * Additive from/to range mode for `spending_by_category` (MCP A addendum §4).
 * Legacy year/month mode stays unchanged and mutually exclusive with range.
 */

import { MCP_MONEY_DATE_TIMEZONE } from "@/lib/captain/mcp/mcp-money-shared";

export const MCP_SPENDING_RANGE_ERROR =
  "spending_by_category: use year with optional month, or both from/to within one year; do not mix modes.";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type McpSpendingLegacyInput = {
  mode: "legacy";
  year: number;
  month: number | null;
  group: "category" | "merchant" | "month";
};

export type McpSpendingRangeInput = {
  mode: "range";
  from: string;
  to: string;
  year: number;
  month: number | null;
  group: "category" | "merchant" | "month";
  period: {
    mode: "range";
    from: string;
    to: string;
    timeZone: typeof MCP_MONEY_DATE_TIMEZONE;
    startInclusive: string;
    endExclusive: string;
  };
  /** Inclusive from / exclusive day-after-to, as YYYY-MM-DD for date columns. */
  queryFrom: string;
  queryToExclusive: string;
};

export type McpSpendingParsedInput =
  | McpSpendingLegacyInput
  | McpSpendingRangeInput;

export type McpSpendingParseResult =
  | { ok: true; value: McpSpendingParsedInput }
  | { ok: false; error: string };

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.hasOwn(obj, key);
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

/** Real Gregorian YYYY-MM-DD, or null. */
export function parseMcpCalendarDate(
  raw: unknown,
): { year: number; month: number; day: number; iso: string } | null {
  if (typeof raw !== "string") return null;
  const match = DATE_RE.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1990 || year > 2100) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day, iso: raw };
}

/** Add one calendar day in civil Gregorian reckoning. */
export function mcpNextCalendarDay(iso: string): string {
  const parsed = parseMcpCalendarDate(iso);
  if (!parsed) throw new Error(`invalid calendar date: ${iso}`);
  let { year, month, day } = parsed;
  day += 1;
  if (day > daysInMonth(year, month)) {
    day = 1;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function berlinOffsetMinutes(instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MCP_MONEY_DATE_TIMEZONE,
    timeZoneName: "shortOffset",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const offsetRaw =
    parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-]\d{1,2})(?::?(\d{2}))?/.exec(offsetRaw);
  if (!match) return 0;
  const hours = Number(match[1]);
  const mins = Number(match[2] ?? "0");
  if (hours === 0) {
    return offsetRaw.includes("-") ? -mins : mins;
  }
  return hours * 60 + Math.sign(hours) * mins;
}

/**
 * Midnight Europe/Berlin for a calendar date, as a UTC instant with ms.
 * Resolves the offset at local midnight (not noon) so spring-forward days
 * keep CET for 00:00 before the 02:00 jump.
 */
export function mcpBerlinDayStartUtc(iso: string): string {
  const parsed = parseMcpCalendarDate(iso);
  if (!parsed) throw new Error(`invalid calendar date: ${iso}`);
  // Civil local midnight expressed as if it were UTC, then subtract Berlin offset.
  const asUtc = Date.UTC(parsed.year, parsed.month - 1, parsed.day, 0, 0, 0, 0);
  let utcMillis = asUtc - berlinOffsetMinutes(new Date(asUtc)) * 60_000;
  // One refinement pass: offset at the candidate instant may differ near DST.
  utcMillis = asUtc - berlinOffsetMinutes(new Date(utcMillis)) * 60_000;
  return new Date(utcMillis).toISOString();
}

function wholeCalendarMonth(from: string, to: string): number | null {
  const start = parseMcpCalendarDate(from);
  const end = parseMcpCalendarDate(to);
  if (!start || !end) return null;
  if (start.year !== end.year || start.month !== end.month) return null;
  if (start.day !== 1) return null;
  if (end.day !== daysInMonth(end.year, end.month)) return null;
  return start.month;
}

/**
 * Parse spending_by_category args into legacy or range mode.
 * Rejects mixed modes and invalid calendars with the fixed error text.
 */
export function parseMcpSpendingInput(raw: unknown): McpSpendingParseResult {
  const input =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const group = input.group;
  if (group !== "category" && group !== "merchant" && group !== "month") {
    return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
  }

  const hasFrom = hasOwn(input, "from");
  const hasTo = hasOwn(input, "to");
  const hasYear = hasOwn(input, "year");
  const hasMonth = hasOwn(input, "month");
  const rangeMode = hasFrom || hasTo;

  if (rangeMode) {
    if (hasYear || hasMonth) {
      return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
    }
    if (!hasFrom || !hasTo) {
      return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
    }
    if (input.from == null || input.to == null) {
      return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
    }
    const from = parseMcpCalendarDate(input.from);
    const to = parseMcpCalendarDate(input.to);
    if (!from || !to) {
      return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
    }
    if (from.iso > to.iso) {
      return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
    }
    if (from.year !== to.year) {
      return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
    }
    const queryToExclusive = mcpNextCalendarDay(to.iso);
    const month = wholeCalendarMonth(from.iso, to.iso);
    return {
      ok: true,
      value: {
        mode: "range",
        from: from.iso,
        to: to.iso,
        year: from.year,
        month,
        group,
        queryFrom: from.iso,
        queryToExclusive,
        period: {
          mode: "range",
          from: from.iso,
          to: to.iso,
          timeZone: MCP_MONEY_DATE_TIMEZONE,
          startInclusive: mcpBerlinDayStartUtc(from.iso),
          endExclusive: mcpBerlinDayStartUtc(queryToExclusive),
        },
      },
    };
  }

  // Legacy mode: year required, month optional/null.
  if (typeof input.year !== "number" || !Number.isInteger(input.year)) {
    return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
  }
  if (input.year < 1990 || input.year > 2100) {
    return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
  }
  let month: number | null = null;
  if (hasMonth && input.month != null) {
    if (
      typeof input.month !== "number" ||
      !Number.isInteger(input.month) ||
      input.month < 1 ||
      input.month > 12
    ) {
      return { ok: false, error: MCP_SPENDING_RANGE_ERROR };
    }
    month = input.month;
  }
  return {
    ok: true,
    value: {
      mode: "legacy",
      year: input.year,
      month,
      group,
    },
  };
}

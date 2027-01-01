/**
 * Map Umami aggregate payloads onto the ops funnel weeks.
 * Counts and event names only. No session rows, properties, or identifiers.
 */

import {
  berlinCalendarDate,
  FUNNEL_TIME_ZONE,
  type FunnelWeek,
  isoWeekOfCivilDate,
} from "@/lib/analytics/funnel-shared";

/** Names the product and the marketing tracker actually send. */
export const UMAMI_FUNNEL_EVENT_NAMES = [
  "signup_click",
  "marketing_cta_click",
  "ais_holen_start",
  "ais_holen_success",
  "ais_holen_failure",
  "import_complete",
  "fleet_price_refresh",
  "login",
  "bank-connect",
  "budget-created",
] as const;

/**
 * Column "Sign-up clicks" counts `signup_click` only.
 * The tracker fires `marketing_cta_click` beside `signup_click` for CTA
 * placement reporting, so summing both would count every click twice.
 */
export const UMAMI_SIGNUP_CLICK_EVENTS = ["signup_click"] as const;

export const UMAMI_API_TOKEN_ENV = "UMAMI_API_TOKEN";
export const UMAMI_API_KEY_ENV = "UMAMI_API_KEY";
export const UMAMI_WEBSITE_IDS_ENV = "UMAMI_WEBSITE_IDS";
export const UMAMI_WEBSITE_ID_ENV = "NEXT_PUBLIC_UMAMI_WEBSITE_ID";
export const UMAMI_HOST_ENV = "NEXT_PUBLIC_UMAMI_HOST";
export const UMAMI_DEFAULT_HOST = "https://stats.westara.io";

const EVENT_NAME = /^[a-z0-9_-]{1,48}$/;
const WEBSITE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NAIVE_DAY = /^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)?$/;
const HAS_ZONE = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

const DENIED_EVENT_NAMES = new Set([
  "account",
  "amount",
  "balance",
  "email",
  "household",
  "iban",
  "name",
  "user",
  "userid",
]);

const SIGNUP_CLICKS = new Set<string>(UMAMI_SIGNUP_CLICK_EVENTS);

export type UmamiDayCount = {
  day: string;
  count: number;
};

export type UmamiNamedCount = {
  name: string;
  day: string;
  count: number;
};

export type UmamiFunnelEventRow = {
  name: string;
  count: number | null;
};

export type UmamiFunnelConfig = {
  host: string;
  websiteIds: string[];
  token: string;
};

export type UmamiFunnelMeasurement = {
  visitDays: UmamiDayCount[];
  events: UmamiNamedCount[];
};

export const UMAMI_FUNNEL_DISCONNECTED_NOTE =
  "Set UMAMI_API_TOKEN and NEXT_PUBLIC_UMAMI_WEBSITE_ID or UMAMI_WEBSITE_IDS. The token stays on the server.";

export const UMAMI_FUNNEL_UNAVAILABLE_NOTE =
  "Umami aggregates are unavailable.";

export function blankUmamiEvents(): UmamiFunnelEventRow[] {
  return UMAMI_FUNNEL_EVENT_NAMES.map((name) => ({ name, count: null }));
}

/** Monday 00:00 Europe/Berlin for a civil date, as UTC milliseconds. */
export function berlinMidnightUtcMs(yyyyMmDd: string): number {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  const utcGuess = Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
  const offset = timeZoneOffsetMs(new Date(utcGuess), FUNNEL_TIME_ZONE);
  return utcGuess - offset;
}

/**
 * Bucket label from Umami. A naive `YYYY-MM-DD HH:mm:ss` is already in the
 * requested timezone. An instant with a zone is converted to Berlin.
 */
export function umamiBucketDay(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return berlinCalendarDate(new Date(value));
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (HAS_ZONE.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (!Number.isFinite(parsed)) return null;
    return berlinCalendarDate(new Date(parsed));
  }
  const naive = NAIVE_DAY.exec(trimmed);
  if (naive?.[1]) return naive[1];
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return berlinCalendarDate(new Date(parsed));
}

export function parseUmamiFunnelConfig(
  env: Record<string, string | undefined>,
): UmamiFunnelConfig | null {
  const token = firstSet(env[UMAMI_API_TOKEN_ENV], env[UMAMI_API_KEY_ENV]);
  if (!token || token.length > 500 || /\s/.test(token)) return null;

  const hostRaw = env[UMAMI_HOST_ENV]?.trim();
  const host = hostOrigin(hostRaw || UMAMI_DEFAULT_HOST);
  if (!host) return null;

  const idRaw =
    env[UMAMI_WEBSITE_IDS_ENV]?.trim() ||
    env[UMAMI_WEBSITE_ID_ENV]?.trim() ||
    "";
  if (!idRaw) return null;
  const websiteIds = idRaw.split(/[,\s]+/).filter(Boolean);
  if (
    websiteIds.length === 0 ||
    websiteIds.some((id) => !WEBSITE_ID.test(id))
  ) {
    return null;
  }
  return { host, websiteIds, token };
}

export function readUmamiMeasurement(
  pageviewsBody: unknown,
  eventsBody: unknown,
): UmamiFunnelMeasurement | null {
  const visitDays = readVisitDays(pageviewsBody);
  const events = readEventSeries(eventsBody);
  if (!visitDays || !events) return null;
  return { visitDays, events };
}

export function applyUmamiMeasurement(
  weeks: readonly FunnelWeek[],
  measurement: UmamiFunnelMeasurement,
): FunnelWeek[] {
  const byStart = new Map(
    weeks.map((week) => [
      week.weekStart,
      { ...week, visits: 0, signupClicks: 0 },
    ]),
  );
  for (const point of measurement.visitDays)
    addDay(byStart, point.day, "visits", point.count);
  for (const point of measurement.events) {
    if (!SIGNUP_CLICKS.has(point.name)) continue;
    addDay(byStart, point.day, "signupClicks", point.count);
  }
  return weeks.map((week) => byStart.get(week.weekStart) ?? week);
}

export function umamiEventRows(
  events: readonly UmamiNamedCount[],
  connected: boolean,
): UmamiFunnelEventRow[] {
  if (!connected) return blankUmamiEvents();
  const totals = new Map<string, number>();
  for (const point of events) {
    if (!acceptEventName(point.name)) continue;
    totals.set(point.name, (totals.get(point.name) ?? 0) + point.count);
  }
  const rows: UmamiFunnelEventRow[] = UMAMI_FUNNEL_EVENT_NAMES.map((name) => ({
    name,
    count: totals.get(name) ?? 0,
  }));
  const known = new Set<string>(UMAMI_FUNNEL_EVENT_NAMES);
  const extras = [...totals.keys()]
    .filter((name) => !known.has(name))
    .sort()
    .slice(0, 16)
    .map((name) => ({ name, count: totals.get(name) ?? 0 }));
  return [...rows, ...extras];
}

function addDay(
  byStart: Map<string, FunnelWeek>,
  day: string,
  key: "visits" | "signupClicks",
  count: number,
): void {
  const week = byStart.get(isoWeekOfCivilDate(day).weekStart);
  if (!week) return;
  const current = week[key] ?? 0;
  week[key] = current + count;
}

function readVisitDays(body: unknown): UmamiDayCount[] | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const sessions = asArray(record.sessions);
  const pageviews = asArray(record.pageviews);
  if (!sessions && !pageviews) return null;
  const series =
    sessions && sessions.length > 0 ? sessions : (pageviews ?? sessions ?? []);
  const days: UmamiDayCount[] = [];
  for (const row of series) {
    const point = readPoint(row);
    if (!point) continue;
    const day = umamiBucketDay(point.time);
    if (!day || point.count == null) continue;
    days.push({ day, count: point.count });
  }
  return days;
}

function readEventSeries(body: unknown): UmamiNamedCount[] | null {
  const rows = Array.isArray(body)
    ? body
    : body &&
        typeof body === "object" &&
        Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : null;
  if (!rows) return null;
  const events: UmamiNamedCount[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const name = typeof record.x === "string" ? record.x.trim() : "";
    if (!acceptEventName(name)) continue;
    const day = umamiBucketDay(record.t ?? record.x);
    const count = readCount(record.y);
    if (!day || count == null) continue;
    events.push({ name, day, count });
  }
  return events;
}

function readPoint(
  row: unknown,
): { time: unknown; count: number | null } | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  return { time: record.x ?? record.t, count: readCount(record.y) };
}

function readCount(value: unknown): number | null {
  const count =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(count) || count < 0) return null;
  return Math.round(count);
}

function acceptEventName(name: string): boolean {
  return EVENT_NAME.test(name) && !DENIED_EVENT_NAMES.has(name);
}

function asArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null;
}

function firstSet(...values: (string | undefined)[]): string {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

function hostOrigin(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  return url.origin;
}

function timeZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const pick = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(
    pick("year"),
    pick("month") - 1,
    pick("day"),
    pick("hour") % 24,
    pick("minute"),
    pick("second"),
  );
  return asUtc - instant.getTime();
}

export type UmamiMetricRow = {
  value: string;
  count: number;
};

export type UmamiAttributionSnapshot = {
  windowDays: number;
  bySource: UmamiMetricRow[];
  byCampaign: UmamiMetricRow[];
  topHelpPages: UmamiMetricRow[];
};

const SAFE_UTM_METRIC = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const SAFE_HELP_PATH = /^\/help\/[a-z0-9][a-z0-9-]{0,79}$/;

/**
 * Sanitize Umami `/metrics` rows for UTM dimensions or `/help/<slug>` pages.
 * Drops anything with `@`, query strings, or non-allowlisted characters.
 */
export function readUmamiMetricRows(
  body: unknown,
  kind: "utm" | "helpPath",
): UmamiMetricRow[] {
  const rows = Array.isArray(body)
    ? body
    : body &&
        typeof body === "object" &&
        Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : null;
  if (!rows) return [];

  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const raw = typeof record.x === "string" ? record.x.trim() : "";
    const count = readCount(record.y);
    if (!raw || count == null || count <= 0 || raw.includes("@")) continue;

    let normalized: string | null = null;
    if (kind === "utm") {
      const lower = raw.toLowerCase();
      if (SAFE_UTM_METRIC.test(lower)) normalized = lower;
    } else {
      const pathOnly = raw.split("?")[0]?.split("#")[0]?.replace(/\/+$/, "");
      const lower = pathOnly?.toLowerCase() ?? "";
      if (SAFE_HELP_PATH.test(lower)) normalized = lower;
    }
    if (!normalized) continue;
    totals.set(normalized, (totals.get(normalized) ?? 0) + count);
  }

  return [...totals.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function mergeUmamiMetricRows(
  lists: readonly UmamiMetricRow[][],
  limit = 12,
): UmamiMetricRow[] {
  const totals = new Map<string, number>();
  for (const list of lists) {
    for (const row of list) {
      totals.set(row.value, (totals.get(row.value) ?? 0) + row.count);
    }
  }
  return [...totals.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, Math.max(1, limit));
}

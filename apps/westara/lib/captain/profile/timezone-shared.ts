/** Client-safe IANA timezone helpers for profile + onboarding. */

export const DEFAULT_CAPTAIN_TIMEZONE = "Europe/Berlin";

/** Curated fallback when Intl.supportedValuesOf is unavailable. */
export const FALLBACK_IANA_TIMEZONES = [
  "Africa/Cairo",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/New_York",
  "America/Sao_Paulo",
  "America/Toronto",
  "America/Vancouver",
  "Asia/Dubai",
  "Asia/Hong_Kong",
  "Asia/Kolkata",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Melbourne",
  "Australia/Sydney",
  "Europe/Amsterdam",
  "Europe/Berlin",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Madrid",
  "Europe/Paris",
  "Europe/Rome",
  "Europe/Stockholm",
  "Europe/Vienna",
  "Europe/Warsaw",
  "Europe/Zurich",
  "Pacific/Auckland",
  "UTC",
] as const;

let cachedTimezoneIds: readonly string[] | null = null;

export function getSupportedIanaTimezones(): readonly string[] {
  if (cachedTimezoneIds) return cachedTimezoneIds;

  if (typeof Intl !== "undefined" && "supportedValuesOf" in Intl) {
    try {
      // Fixed locale so sort order is stable within a runtime (Node vs browser
      // catalogs still differ — UI must not SSR the full Intl list).
      cachedTimezoneIds = Intl.supportedValuesOf("timeZone").sort((a, b) =>
        a.localeCompare(b, "en"),
      );
      return cachedTimezoneIds;
    } catch {
      // Fall through to curated list.
    }
  }

  cachedTimezoneIds = [...FALLBACK_IANA_TIMEZONES];
  return cachedTimezoneIds;
}

const timezoneIdSet = (): ReadonlySet<string> =>
  new Set(getSupportedIanaTimezones());

export function isValidIanaTimezone(value: string | null | undefined): boolean {
  const normalized = value?.trim();
  if (!normalized || normalized.length > 64) return false;
  return timezoneIdSet().has(normalized);
}

export function resolveDefaultCaptainTimezone(): string {
  if (typeof Intl !== "undefined") {
    try {
      const browser = Intl.DateTimeFormat().resolvedOptions().timeZone?.trim();
      if (browser && isValidIanaTimezone(browser)) return browser;
    } catch {
      // Ignore and use product default.
    }
  }
  return DEFAULT_CAPTAIN_TIMEZONE;
}

export type CalendarDateParts = {
  year: number;
  month: number; // 1–12
  day: number;
};

function calendarDatePartsFromLocalDate(now: Date): CalendarDateParts {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

/**
 * Calendar Y/M/D in an IANA zone (server-safe).
 * Invalid zones fall back to {@link DEFAULT_CAPTAIN_TIMEZONE}, then host local.
 */
export function calendarDatePartsInTimeZone(
  timeZone: string | null | undefined,
  now: Date = new Date(),
): CalendarDateParts {
  const tz =
    timeZone && isValidIanaTimezone(timeZone)
      ? timeZone.trim()
      : DEFAULT_CAPTAIN_TIMEZONE;

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(now);

    const year = Number(parts.find((p) => p.type === "year")?.value);
    const month = Number(parts.find((p) => p.type === "month")?.value);
    const day = Number(parts.find((p) => p.type === "day")?.value);

    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      !Number.isInteger(day) ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31
    ) {
      return calendarDatePartsFromLocalDate(now);
    }

    return { year, month, day };
  } catch {
    return calendarDatePartsFromLocalDate(now);
  }
}

/** `YYYY-MM-DD` calendar day in an IANA zone. */
export function calendarDayYmdInTimeZone(
  timeZone: string | null | undefined,
  now: Date = new Date(),
): string {
  const { year, month, day } = calendarDatePartsInTimeZone(timeZone, now);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Year + month (1–12) in an IANA zone — budget “current period” math. */
export function calendarPeriodInTimeZone(
  timeZone: string | null | undefined,
  now: Date = new Date(),
): { year: number; month: number } {
  const { year, month } = calendarDatePartsInTimeZone(timeZone, now);
  return { year, month };
}

export type TimezoneRegionGroup = {
  region: string;
  zones: string[];
};

export function groupTimezonesByRegion(
  zones: readonly string[],
): TimezoneRegionGroup[] {
  const byRegion = new Map<string, string[]>();

  for (const zone of zones) {
    const slash = zone.indexOf("/");
    const region = slash > 0 ? zone.slice(0, slash) : "Other";
    const bucket = byRegion.get(region);
    if (bucket) bucket.push(zone);
    else byRegion.set(region, [zone]);
  }

  return [...byRegion.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([region, regionZones]) => ({
      region,
      zones: regionZones.sort((a, b) => a.localeCompare(b, "en")),
    }));
}

/** Ensures select can display legacy/free-text values saved before validation. */
export function timezoneSelectOptions(
  value: string,
  zones: readonly string[] = getSupportedIanaTimezones(),
): string[] {
  const normalized = value.trim();
  if (!normalized) return [...zones];
  if (zones.includes(normalized)) return [...zones];
  return [normalized, ...zones];
}

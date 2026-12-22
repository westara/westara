import { describe, expect, it } from "vitest";

import {
  calendarDatePartsInTimeZone,
  calendarDayYmdInTimeZone,
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
  FALLBACK_IANA_TIMEZONES,
  getSupportedIanaTimezones,
  groupTimezonesByRegion,
  isValidIanaTimezone,
  timezoneSelectOptions,
} from "@/lib/captain/profile/timezone-shared";

describe("timezone-shared", () => {
  it("accepts known IANA ids", () => {
    expect(isValidIanaTimezone("Europe/Berlin")).toBe(true);
    expect(isValidIanaTimezone("America/New_York")).toBe(true);
  });

  it("resolves calendar Y/M/D in Europe/Berlin near UTC month boundary", () => {
    // 2026-04-01 01:30 UTC = still 2026-04-01 03:30 in Berlin (CEST)
    const utcMorning = new Date("2026-04-01T01:30:00.000Z");
    expect(calendarPeriodInTimeZone("Europe/Berlin", utcMorning)).toEqual({
      year: 2026,
      month: 4,
    });

    // 2026-03-31 23:30 UTC = 2026-04-01 01:30 Berlin — already April in Berlin
    const lateUtcMarch = new Date("2026-03-31T23:30:00.000Z");
    expect(calendarPeriodInTimeZone("Europe/Berlin", lateUtcMarch)).toEqual({
      year: 2026,
      month: 4,
    });

    // Same instant is still March 31 in America/Los_Angeles (UTC-7)
    expect(
      calendarDatePartsInTimeZone("America/Los_Angeles", lateUtcMarch),
    ).toMatchObject({ year: 2026, month: 3, day: 31 });

    expect(calendarDayYmdInTimeZone("Europe/Berlin", lateUtcMarch)).toBe(
      "2026-04-01",
    );
    expect(calendarDayYmdInTimeZone("America/Los_Angeles", lateUtcMarch)).toBe(
      "2026-03-31",
    );
  });

  it("rejects empty or unknown zones", () => {
    expect(isValidIanaTimezone("")).toBe(false);
    expect(isValidIanaTimezone("Not/A_Real_Zone")).toBe(false);
    expect(isValidIanaTimezone("a".repeat(65))).toBe(false);
  });

  it("groups zones by region prefix", () => {
    const groups = groupTimezonesByRegion([
      "Europe/Berlin",
      "America/New_York",
      "Europe/London",
    ]);
    expect(groups).toEqual([
      { region: "America", zones: ["America/New_York"] },
      { region: "Europe", zones: ["Europe/Berlin", "Europe/London"] },
    ]);
  });

  it("prepends legacy value when not in supported list", () => {
    expect(timezoneSelectOptions("Custom/TZ", ["Europe/Berlin"])).toEqual([
      "Custom/TZ",
      "Europe/Berlin",
    ]);
  });

  it("exposes fallback list when Intl is unavailable", () => {
    const zones = getSupportedIanaTimezones();
    expect(zones.length).toBeGreaterThan(0);
    expect(zones).toContain(DEFAULT_CAPTAIN_TIMEZONE);
    expect(FALLBACK_IANA_TIMEZONES).toContain("Europe/Berlin");
  });
});

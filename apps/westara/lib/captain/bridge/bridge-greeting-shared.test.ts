import { describe, expect, it } from "vitest";

import {
  bridgeGreetingPart,
  bridgeGreetingShowsHousehold,
  bridgePageGreeting,
  clockHourInTimeZone,
  composeBridgeGreeting,
} from "@/lib/captain/bridge/bridge-greeting-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

const PHRASES = {
  morning: "Guten Morgen",
  day: "Guten Tag",
  evening: "Guten Abend",
  night: "Gute Nacht",
};

const GREETING_COPY = {
  ...EN_FAMILY_WEALTH_COPY_EXPORT,
  greetingMorning: PHRASES.morning,
  greetingDay: PHRASES.day,
  greetingEvening: PHRASES.evening,
  greetingNight: PHRASES.night,
  greetingNamed: "{greeting}, {name}",
  greetingHousehold: "Haushalt „{name}“",
};

describe("bridge greeting", () => {
  it("splits the day into morning, day, evening, and night", () => {
    expect(bridgeGreetingPart(4)).toBe("night");
    expect(bridgeGreetingPart(5)).toBe("morning");
    expect(bridgeGreetingPart(11)).toBe("morning");
    expect(bridgeGreetingPart(12)).toBe("day");
    expect(bridgeGreetingPart(17)).toBe("day");
    expect(bridgeGreetingPart(18)).toBe("evening");
    expect(bridgeGreetingPart(21)).toBe("evening");
    expect(bridgeGreetingPart(22)).toBe("night");
    expect(bridgeGreetingPart(0)).toBe("night");
  });

  it("reads the hour in the profile timezone", () => {
    const evening = new Date("2026-11-04T18:20:00.000Z");
    expect(clockHourInTimeZone("Europe/Berlin", evening)).toBe(19);
  });

  it("greets with the given name", () => {
    const evening = new Date("2026-11-04T18:20:00.000Z");
    expect(
      composeBridgeGreeting({
        timeZone: "Europe/Berlin",
        now: evening,
        givenName: "Anna",
        phrases: PHRASES,
        namedTemplate: "{greeting}, {name}",
      }),
    ).toBe("Guten Abend, Anna");
  });

  it("omits the name when it is blank", () => {
    const morning = new Date("2026-11-04T07:00:00.000Z");
    expect(
      composeBridgeGreeting({
        timeZone: "Europe/Berlin",
        now: morning,
        givenName: "  ",
        phrases: PHRASES,
        namedTemplate: "{greeting}, {name}",
      }),
    ).toBe("Guten Morgen");
  });

  it("prints the household name only when the book is shared", () => {
    expect(
      bridgeGreetingShowsHousehold({ memberCount: 1, pendingInviteCount: 0 }),
    ).toBe(false);
    expect(
      bridgeGreetingShowsHousehold({ memberCount: 2, pendingInviteCount: 0 }),
    ).toBe(true);
    expect(
      bridgeGreetingShowsHousehold({ memberCount: 1, pendingInviteCount: 1 }),
    ).toBe(true);
  });

  it("uses the first name and leaves a solo book without a subtitle", () => {
    const evening = new Date("2026-11-04T18:20:00.000Z");
    expect(
      bridgePageGreeting({
        timeZone: "Europe/Berlin",
        now: evening,
        displayName: "Anna Beispiel",
        householdName: "Familie Beispiel",
        showHousehold: false,
        copy: GREETING_COPY,
      }),
    ).toEqual({
      title: "Guten Abend, Anna",
      context: "",
    });
  });

  it("names a shared book under the greeting", () => {
    const evening = new Date("2026-11-04T18:20:00.000Z");
    expect(
      bridgePageGreeting({
        timeZone: "Europe/Berlin",
        now: evening,
        displayName: "Anna Beispiel",
        householdName: "Familie Beispiel",
        showHousehold: true,
        copy: GREETING_COPY,
      }),
    ).toEqual({
      title: "Guten Abend, Anna",
      context: "Haushalt „Familie Beispiel“",
    });
  });

  it("shows an automatic household name once", () => {
    const evening = new Date("2026-11-04T18:20:00.000Z");
    expect(
      bridgePageGreeting({
        timeZone: "Europe/Berlin",
        now: evening,
        displayName: "Anna Beispiel",
        householdName: "Household of Anna Beispiel",
        showHousehold: true,
        copy: {
          ...GREETING_COPY,
          greetingHousehold: "Household “{name}”",
        },
      }).context,
    ).toBe("Household of Anna Beispiel");
  });

  it("drops a bare household label", () => {
    const evening = new Date("2026-11-04T18:20:00.000Z");
    expect(
      bridgePageGreeting({
        timeZone: "Europe/Berlin",
        now: evening,
        displayName: "Anna Beispiel",
        householdName: "Household",
        showHousehold: true,
        copy: {
          ...GREETING_COPY,
          greetingHousehold: "Household “{name}”",
        },
      }).context,
    ).toBe("");
  });
});

/**
 * Übersicht header: time-of-day greeting.
 * A shared book prints the household name under it. A solo book does not.
 * Mark age lives on the refresh row, not on this line.
 */

import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import {
  HOUSEHOLD_NAME_UNNAMED,
  isAutoWrittenHouseholdName,
  ONBOARDING_HOUSEHOLD_NAME_DEFAULTS,
} from "@/lib/captain/core/household-name-shared";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import {
  DEFAULT_CAPTAIN_TIMEZONE,
  isValidIanaTimezone,
} from "@/lib/captain/profile/timezone-shared";
import { householdGivenName } from "@/lib/household/household-shared";

export type BridgeGreetingPart = "morning" | "day" | "evening" | "night";

export type BridgeGreetingPhrases = Record<BridgeGreetingPart, string>;

/** 05–11 morning, 12–17 day, 18–21 evening, 22–04 night. */
export function bridgeGreetingPart(hour: number): BridgeGreetingPart {
  const h = Math.floor(hour);
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 18) return "day";
  if (h >= 18 && h < 22) return "evening";
  return "night";
}

function resolveZone(timeZone: string | null | undefined): string {
  const trimmed = timeZone?.trim();
  if (trimmed && isValidIanaTimezone(trimmed)) return trimmed;
  return DEFAULT_CAPTAIN_TIMEZONE;
}

/** Hour 0–23 in an IANA zone. Falls back to the runtime local hour. */
export function clockHourInTimeZone(
  timeZone: string | null | undefined,
  now: Date = new Date(),
): number {
  const tz = resolveZone(timeZone);
  try {
    const raw = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        hour: "numeric",
        hourCycle: "h23",
      })
        .formatToParts(now)
        .find((part) => part.type === "hour")?.value,
    );
    if (!Number.isInteger(raw)) return now.getHours();
    if (raw === 24) return 0;
    return raw;
  } catch {
    return now.getHours();
  }
}

/** `Guten Abend, Anna`. The name is omitted when blank. */
export function composeBridgeGreeting(input: {
  timeZone: string | null | undefined;
  now?: Date;
  givenName: string;
  phrases: BridgeGreetingPhrases;
  namedTemplate: string;
}): string {
  const part = bridgeGreetingPart(
    clockHourInTimeZone(input.timeZone, input.now),
  );
  const greeting = input.phrases[part].trim();
  const name = input.givenName.trim();
  if (!name) return greeting;
  return formatFamilyWealthMessage(input.namedTemplate, {
    greeting,
    name,
  }).trim();
}

const BARE_HOUSEHOLD_LABELS = new Set<string>([
  ...Object.values(HOUSEHOLD_NAME_UNNAMED),
  ...ONBOARDING_HOUSEHOLD_NAME_DEFAULTS,
]);

/**
 * A chosen name is `Haushalt „Familie Beispiel“`.
 * An automatic name already says household (`Household of Anna Beispiel`) and is
 * shown once. A bare “Household” adds nothing under the greeting.
 */
function greetingHouseholdLabel(name: string, template: string): string {
  const trimmed = name.trim();
  if (!trimmed || BARE_HOUSEHOLD_LABELS.has(trimmed)) return "";
  if (isAutoWrittenHouseholdName({ householdName: trimmed })) return trimmed;
  return formatFamilyWealthMessage(template, { name: trimmed }).trim();
}

/** Another member, or an invite still out. A solo book has no subtitle. */
export function bridgeGreetingShowsHousehold(input: {
  memberCount: number;
  pendingInviteCount: number;
}): boolean {
  return input.memberCount > 1 || input.pendingInviteCount > 0;
}

/** Page header for Übersicht. `context` is empty unless the book is shared. */
export function bridgePageGreeting(input: {
  timeZone: string | null | undefined;
  now?: Date;
  displayName: string;
  householdName: string;
  showHousehold: boolean;
  copy: FamilyWealthCopy;
}): { title: string; context: string } {
  const now = input.now ?? new Date();
  return {
    title: composeBridgeGreeting({
      timeZone: input.timeZone,
      now,
      givenName: householdGivenName(givenDisplayName(input.displayName)),
      phrases: {
        morning: input.copy.greetingMorning,
        day: input.copy.greetingDay,
        evening: input.copy.greetingEvening,
        night: input.copy.greetingNight,
      },
      namedTemplate: input.copy.greetingNamed,
    }),
    context: input.showHousehold
      ? greetingHouseholdLabel(
          input.householdName,
          input.copy.greetingHousehold,
        )
      : "",
  };
}

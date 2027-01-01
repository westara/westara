/**
 * Übersicht without its own page (2026-12-21). „Übersicht“ is the
 * sidebar group and the first phone tab; `/bridge` opens one of its two
 * dashboards: the only one a focus shows, else the one pinned on this
 * device (Einstellungen → Startseite), else the one used last here.
 */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";

export const BRIDGE_WEALTH_DASHBOARD_PATH = "/bridge/wealth";
export const BRIDGE_HOUSEHOLD_DASHBOARD_PATH = "/bridge/household";

export type BridgeDashboard = "wealth" | "household";

/** Startseite on this device: the last dashboard opened, or a fixed one. */
export type BridgeHomeChoice = "last" | BridgeDashboard;

export const BRIDGE_HOME_CHOICES: readonly BridgeHomeChoice[] = [
  "last",
  "wealth",
  "household",
];

/** Device cookies (not account data): the pinned start page and the last one. */
export const BRIDGE_HOME_PIN_COOKIE = "captain_bridge_home";
export const BRIDGE_HOME_LAST_COOKIE = "captain_bridge_last";

/** A year; refreshed on every dashboard visit. */
export const BRIDGE_HOME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function parseBridgeDashboard(
  value: string | null | undefined,
): BridgeDashboard | null {
  return value === "wealth" || value === "household" ? value : null;
}

export function parseBridgeHomeChoice(
  value: string | null | undefined,
): BridgeHomeChoice {
  return parseBridgeDashboard(value) ?? "last";
}

/** A single focus has its own dashboard only; „Alles“ has both. */
export function bridgeDashboardsForFocus(
  focus: CaptainFocus,
): readonly BridgeDashboard[] {
  if (focus === "portfolio") return ["wealth"];
  if (focus === "household") return ["household"];
  return ["wealth", "household"];
}

/** Two dashboards: the phone switch and the Startseite setting make sense. */
export function hasBothBridgeDashboards(focus: CaptainFocus): boolean {
  return bridgeDashboardsForFocus(focus).length > 1;
}

/**
 * Which dashboard `/bridge` opens. Household focus starts on Haushalt and
 * portfolio focus on Vermögen; with both in play the device's pin wins,
 * then the last one opened, then Vermögen (as Übersicht led with it).
 */
export function resolveBridgeHome(input: {
  focus: CaptainFocus;
  pinned?: string | null;
  last?: string | null;
}): BridgeDashboard {
  const [only, other] = bridgeDashboardsForFocus(input.focus);
  if (only && !other) return only;
  const pinned = parseBridgeDashboard(input.pinned);
  if (pinned) return pinned;
  return parseBridgeDashboard(input.last) ?? "wealth";
}

export function bridgeDashboardPath(dashboard: BridgeDashboard): string {
  return dashboard === "household"
    ? BRIDGE_HOUSEHOLD_DASHBOARD_PATH
    : BRIDGE_WEALTH_DASHBOARD_PATH;
}

/** The dashboard path with `/bridge`'s query kept (`?person=`, `?setup=1`). */
export function bridgeHomeHref(
  dashboard: BridgeDashboard,
  searchParams: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (value == null) continue;
    for (const one of Array.isArray(value) ? value : [value]) {
      query.append(key, one);
    }
  }
  const qs = query.toString();
  const path = bridgeDashboardPath(dashboard);
  return qs ? `${path}?${qs}` : path;
}

/** `document.cookie` line for a device cookie of the start page. */
export function bridgeHomeCookieLine(name: string, value: string): string {
  return `${name}=${encodeURIComponent(value)}; path=/; max-age=${BRIDGE_HOME_COOKIE_MAX_AGE}; samesite=lax`;
}

/** One cookie's value from a `document.cookie` line; null when absent. */
function readCookieValue(
  cookie: string | null | undefined,
  name: string,
): string | null {
  for (const part of (cookie ?? "").split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName !== name) continue;
    try {
      return decodeURIComponent(rest.join("="));
    } catch {
      return null;
    }
  }
  return null;
}

/** The start page pinned on this device, read from `document.cookie`. */
export function readBridgeHomeChoiceFromCookie(
  cookie: string | null | undefined,
): BridgeHomeChoice {
  return parseBridgeHomeChoice(readCookieValue(cookie, BRIDGE_HOME_PIN_COOKIE));
}

/** Both start-page device cookies, read from `document.cookie`. */
export function readBridgeHomeCookies(cookie: string | null | undefined): {
  pinned: string | null;
  last: string | null;
} {
  return {
    pinned: readCookieValue(cookie, BRIDGE_HOME_PIN_COOKIE),
    last: readCookieValue(cookie, BRIDGE_HOME_LAST_COOKIE),
  };
}

/**
 * Where Übersicht links (phone tab, logo, phone Back) go on this device:
 * straight to the dashboard `/bridge` would open, `?person=` kept, so a tap
 * skips the redirect round trip (2026-12-22). `cookie` is null while it
 * cannot be read (the server render): with both dashboards in play only
 * `/bridge` knows the device's choice, so the link stays there until the
 * browser takes over.
 */
export function bridgeHomeLinkHref(input: {
  focus: CaptainFocus;
  cookie: string | null;
  person?: string | null;
}): string {
  const query = input.person ? { person: input.person } : {};
  if (input.cookie == null && hasBothBridgeDashboards(input.focus)) {
    return input.person
      ? `/bridge?${new URLSearchParams({ person: input.person }).toString()}`
      : "/bridge";
  }
  const dashboard = resolveBridgeHome({
    focus: input.focus,
    ...readBridgeHomeCookies(input.cookie),
  });
  return bridgeHomeHref(dashboard, query);
}

function isUnderPath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * The dashboard whose skeleton Übersicht's loading state draws: the one in
 * the address, else the one `/bridge` is about to open. A dashboard the
 * focus hides leaves for the other one, so that one is drawn.
 */
export function bridgeLoadingDashboard(input: {
  pathname: string | null;
  focus: CaptainFocus;
  cookie: string | null;
}): BridgeDashboard {
  const pathname = input.pathname ?? "";
  const shown = bridgeDashboardsForFocus(input.focus);
  for (const dashboard of ["wealth", "household"] as const) {
    if (
      isUnderPath(pathname, bridgeDashboardPath(dashboard)) &&
      shown.includes(dashboard)
    ) {
      return dashboard;
    }
  }
  return resolveBridgeHome({
    focus: input.focus,
    ...readBridgeHomeCookies(input.cookie),
  });
}

/**
 * Client-safe market session helpers.
 * Approximate venue calendars for UI labels + feed delayed/live classification —
 * not a full holiday calendar.
 */

import { detectMarket } from "@/lib/captain/pricing/pricing-ticker-shared";

export const EU_EQUITY_SESSION_TIMEZONE = "Europe/Berlin";

/** Extended Frankfurt window for active EU quote labeling (pre/post included). */
export const EU_EQUITY_SESSION_START_HOUR = 8;
export const EU_EQUITY_SESSION_END_HOUR = 20;

export const US_EQUITY_SESSION_TIMEZONE = "America/New_York";

/** Regular US cash equity session (no pre/after market in this model). */
export const US_EQUITY_SESSION_START_MINUTES = 9 * 60 + 30;
export const US_EQUITY_SESSION_END_MINUTES = 16 * 60;

export type MarketSessionKind = "us_equity" | "eu_equity" | "crypto" | "none";

export type MarketSessionStatus = "open" | "closed" | "always_open" | "none";

type ZonedParts = {
  hour: number;
  minute: number;
  weekday: number;
};

function zonedParts(at: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hour12: false,
  });
  const parts = formatter.formatToParts(at);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const weekdayLabel = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 0,
  };
  return { hour, minute, weekday: weekdayMap[weekdayLabel] ?? 1 };
}

function isWeekday(weekday: number): boolean {
  return weekday >= 1 && weekday <= 5;
}

/** True during weekday Frankfurt extended hours (08:00–20:00 Europe/Berlin). */
export function isEuEquitySessionOpen(at: Date = new Date()): boolean {
  const { hour, minute, weekday } = zonedParts(at, EU_EQUITY_SESSION_TIMEZONE);
  if (!isWeekday(weekday)) return false;

  const minutes = hour * 60 + minute;
  const start = EU_EQUITY_SESSION_START_HOUR * 60;
  const end = EU_EQUITY_SESSION_END_HOUR * 60;
  return minutes >= start && minutes < end;
}

/** True during weekday NYSE/Nasdaq regular hours (09:30–16:00 America/New_York). */
export function isUsEquitySessionOpen(at: Date = new Date()): boolean {
  const { hour, minute, weekday } = zonedParts(at, US_EQUITY_SESSION_TIMEZONE);
  if (!isWeekday(weekday)) return false;

  const minutes = hour * 60 + minute;
  return (
    minutes >= US_EQUITY_SESSION_START_MINUTES &&
    minutes < US_EQUITY_SESSION_END_MINUTES
  );
}

/**
 * Resolve which session calendar applies for a holding/instrument.
 * Cash and non-quoted classes → none; BTC → always-open crypto.
 */
export function resolveMarketSessionKind(
  assetClass: string,
  pricingTicker?: string | null,
): MarketSessionKind {
  if (assetClass === "cash" || assetClass === "other") return "none";
  if (assetClass === "bitcoin") return "crypto";

  const market = detectMarket(pricingTicker ?? "", assetClass);
  if (market === "CRYPTO") return "crypto";
  if (market === "EU") return "eu_equity";
  return "us_equity";
}

export function isMarketSessionOpen(
  kind: MarketSessionKind,
  at: Date = new Date(),
): boolean | null {
  switch (kind) {
    case "none":
      return null;
    case "crypto":
      return true;
    case "eu_equity":
      return isEuEquitySessionOpen(at);
    case "us_equity":
      return isUsEquitySessionOpen(at);
  }
}

export function resolveMarketSessionStatus(
  assetClass: string,
  pricingTicker?: string | null,
  at: Date = new Date(),
): MarketSessionStatus {
  const kind = resolveMarketSessionKind(assetClass, pricingTicker);
  if (kind === "none") return "none";
  if (kind === "crypto") return "always_open";
  return isMarketSessionOpen(kind, at) ? "open" : "closed";
}

/**
 * Equity venues outside their session → delayed (fresh mark, not live tape).
 * Crypto never delayed for session; cash/none ignore session.
 */
export function isEquitySessionClosedForFeed(
  assetClass: string,
  pricingTicker?: string | null,
  at: Date = new Date(),
): boolean {
  const kind = resolveMarketSessionKind(assetClass, pricingTicker);
  if (kind !== "eu_equity" && kind !== "us_equity") return false;
  return isMarketSessionOpen(kind, at) === false;
}

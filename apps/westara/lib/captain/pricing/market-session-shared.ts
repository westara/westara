/**
 * Client-safe market session helpers.
 * Approximate venue calendars for UI labels + feed delayed/live classification —
 * not a full holiday calendar.
 */

import { detectMarket } from "@/lib/captain/pricing/pricing-ticker-shared";
import { calendarDayYmdInTimeZone } from "@/lib/captain/profile/timezone-shared";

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

/** Xetra trading hours. The day % moves here, not in the wider label window. */
const EU_EQUITY_TRADING_START_MINUTES = 9 * 60;
const EU_EQUITY_TRADING_END_MINUTES = 17 * 60 + 30;

/** Free quotes run about a quarter of an hour behind the tape. */
const VENDOR_QUOTE_DELAY_MINUTES = 15;

/**
 * Last moment a quote fetched `at` can reflect: `at` itself while the market
 * trades, else the previous weekday close. Public holidays are not known here.
 */
export function lastEquityTradeAt(
  kind: "us_equity" | "eu_equity",
  at: Date,
): Date {
  const us = kind === "us_equity";
  const start =
    (us ? US_EQUITY_SESSION_START_MINUTES : EU_EQUITY_TRADING_START_MINUTES) +
    VENDOR_QUOTE_DELAY_MINUTES;
  const end = us
    ? US_EQUITY_SESSION_END_MINUTES
    : EU_EQUITY_TRADING_END_MINUTES;
  const { hour, minute, weekday } = zonedParts(
    at,
    us ? US_EQUITY_SESSION_TIMEZONE : EU_EQUITY_SESSION_TIMEZONE,
  );
  // en-GB prints midnight as 24 on some ICU builds.
  const minutes = (hour % 24) * 60 + minute;
  const minutesAgo = (ago: number) => new Date(at.getTime() - ago * 60_000);

  if (isWeekday(weekday) && minutes >= start) {
    return minutes < end ? at : minutesAgo(minutes - end);
  }
  const daysBack = weekday === 1 ? 3 : weekday === 0 ? 2 : 1;
  return minutesAgo(daysBack * 24 * 60 + minutes - end);
}

/**
 * A vendor's trade time (Unix seconds). Null when it is missing or lies ahead
 * of the clock, which no trade can.
 */
export function vendorMarketTime(
  seconds: unknown,
  now: Date = new Date(),
): Date | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return null;
  const ms = seconds * 1000;
  return ms > 0 && ms <= now.getTime() + 60_000 ? new Date(ms) : null;
}

/**
 * Did this instrument's market trade on `now`'s calendar day in the captain's
 * zone? Coins trade around the clock. The vendor's trade time decides, public
 * holidays included; opening hours stand in where it is missing. A session
 * that runs past the captain's midnight counts for the day it ends on.
 */
export function hasMarketTradedOnDayOf(input: {
  assetClass: string;
  pricingTicker?: string | null;
  /** When the quote was fetched. */
  quotedAt: Date;
  /** When the listing last traded, per the vendor. */
  marketTime?: string | null;
  timeZone: string | null | undefined;
  now: Date;
}): boolean {
  const kind = resolveMarketSessionKind(input.assetClass, input.pricingTicker);
  if (kind === "none" || kind === "crypto") return true;
  const stated = input.marketTime ? new Date(input.marketTime) : null;
  const tradedAt =
    stated && Number.isFinite(stated.getTime())
      ? stated
      : lastEquityTradeAt(kind, input.quotedAt);
  return (
    calendarDayYmdInTimeZone(input.timeZone, tradedAt) ===
    calendarDayYmdInTimeZone(input.timeZone, input.now)
  );
}

/**
 * Per-position price mark freshness — pure helpers for fleet last-price UI.
 * "Mark" = when Captain last wrote a price for the holding (not exchange tape time).
 */

import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";
import type { PriceFeedStatus } from "@/lib/captain/pricing/instrument-shared";
import {
  formatMarketPriceClock,
  formatMarketPriceRelativeLocalized,
  type MarketFreshnessTranslator,
} from "@/lib/captain/pricing/market-freshness-copy-shared";
import {
  type MarketSessionStatus,
  resolveMarketSessionStatus,
} from "@/lib/captain/pricing/market-session-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

export type PriceMarkLabels = {
  lastMarkedRelative: (time: string) => string;
  lastMarkedClock: (time: string) => string;
  lastMarkedRelativeClock: (time: string, clock: string) => string;
  noMarkYet: string;
  /** Bare feed status token, e.g. "Live". */
  feedLine: (status: string) => string;
  /** Bare listing ticker, e.g. "60D.F". */
  listingLine: (ticker: string) => string;
  sessionOpen: string;
  sessionClosed: string;
  sessionAlwaysOpen: string;
};

export type PriceMarkPresentation = {
  /** False for cash / N/A rows — no mark UI. */
  applicable: boolean;
  needsAttention: boolean;
  /** Primary mark line, e.g. "3m ago (16:32)". */
  markLine: string;
  /** Feed status token when a status label exists. */
  feedLine: string | null;
  /** Configured pricing ticker when known. */
  listingLine: string | null;
  /** Venue session token when applicable (open / closed / 24h). */
  sessionLine: string | null;
  sessionStatus: MarketSessionStatus;
  /**
   * Secondary meta: listing · feed · session (no mark age).
   * Empty when nothing beyond the mark line.
   */
  metaLine: string | null;
  /** Full single-line detail (aria / title). */
  detailTitle: string;
  relativeLabel: string | null;
  clockLabel: string | null;
};

export function priceMarkIsApplicable(status: PriceFeedStatus): boolean {
  return status !== "na";
}

export function priceMarkNeedsAttention(status: PriceFeedStatus): boolean {
  return status === "stale" || status === "unresolved";
}

function sessionLineForStatus(
  status: MarketSessionStatus,
  labels: PriceMarkLabels,
): string | null {
  switch (status) {
    case "open":
      return labels.sessionOpen;
    case "closed":
      return labels.sessionClosed;
    case "always_open":
      return labels.sessionAlwaysOpen;
    default:
      return null;
  }
}

export function buildPriceMarkPresentation(input: {
  priceUpdatedAt: string | null | undefined;
  priceFeedStatus: PriceFeedStatus;
  feedStatusLabel: string;
  labels: PriceMarkLabels;
  relativeLabel: string | null;
  clockLabel: string | null;
  sessionStatus?: MarketSessionStatus;
  pricingTicker?: string | null;
}): PriceMarkPresentation {
  const applicable = priceMarkIsApplicable(input.priceFeedStatus);
  if (!applicable) {
    return {
      applicable: false,
      needsAttention: false,
      markLine: "",
      feedLine: null,
      listingLine: null,
      sessionLine: null,
      sessionStatus: "none",
      metaLine: null,
      detailTitle: "",
      relativeLabel: null,
      clockLabel: null,
    };
  }

  const needsAttention = priceMarkNeedsAttention(input.priceFeedStatus);
  const { relativeLabel, clockLabel } = input;
  const sessionStatus = input.sessionStatus ?? "none";

  let markLine: string;
  if (relativeLabel && clockLabel) {
    markLine = input.labels.lastMarkedRelativeClock(relativeLabel, clockLabel);
  } else if (relativeLabel) {
    markLine = input.labels.lastMarkedRelative(relativeLabel);
  } else if (clockLabel) {
    markLine = input.labels.lastMarkedClock(clockLabel);
  } else {
    markLine = input.labels.noMarkYet;
  }

  const feedLine = input.feedStatusLabel
    ? input.labels.feedLine(input.feedStatusLabel)
    : null;
  const listingTicker = input.pricingTicker?.trim().toUpperCase() || "";
  const listingLine = listingTicker
    ? input.labels.listingLine(listingTicker)
    : null;
  const sessionLine = sessionLineForStatus(sessionStatus, input.labels);

  // Compact meta: ticker always; feed only when not the calm "live" default;
  // session only when closed / 24h / delayed (skip "Open" noise).
  const metaParts: string[] = [];
  if (listingLine) metaParts.push(listingLine);
  if (feedLine && input.priceFeedStatus !== "live") {
    metaParts.push(feedLine);
  }
  if (
    sessionLine &&
    (sessionStatus === "closed" ||
      sessionStatus === "always_open" ||
      input.priceFeedStatus === "delayed")
  ) {
    metaParts.push(sessionLine);
  }

  const metaLine = metaParts.length > 0 ? metaParts.join(" · ") : null;
  const detailParts = [markLine];
  if (metaLine) detailParts.push(metaLine);

  return {
    applicable: true,
    needsAttention,
    markLine,
    feedLine,
    listingLine,
    sessionLine,
    sessionStatus,
    metaLine,
    detailTitle: detailParts.join(" · "),
    relativeLabel,
    clockLabel,
  };
}

/** Short mark for a tight value column — age only; listing/clock stay on detailTitle. */
export function priceMarkCompactLine(
  presentation: PriceMarkPresentation,
): string {
  if (!presentation.applicable) return "";
  const age =
    presentation.relativeLabel ??
    presentation.clockLabel ??
    presentation.markLine;
  const parts: string[] = [];
  if (age) parts.push(age);
  if (presentation.needsAttention && presentation.feedLine) {
    parts.push(presentation.feedLine);
  }
  return parts.length > 0 ? parts.join(" · ") : presentation.markLine;
}

/** Status-dot tone for a last-price hint (live = emerald; stale = amber). */
export function priceMarkStatusTone(
  presentation: Pick<
    PriceMarkPresentation,
    "applicable" | "needsAttention" | "sessionStatus"
  >,
  feedStatus: PriceFeedStatus,
): CaptainStatusTone {
  if (!presentation.applicable || feedStatus === "na") return "muted";
  if (feedStatus === "unresolved") return "error";
  if (presentation.needsAttention || feedStatus === "stale") return "warn";
  if (feedStatus === "delayed" || presentation.sessionStatus === "closed") {
    return "idle";
  }
  return "ok";
}

/** Client/server helper: relative + clock from a mark ISO timestamp. */
export function resolvePriceMarkTimestamps(
  priceUpdatedAt: string | null | undefined,
  t: MarketFreshnessTranslator,
  uiLocale: CaptainLocale,
  now = Date.now(),
): { relativeLabel: string | null; clockLabel: string | null } {
  const iso = priceUpdatedAt ?? null;
  const formatLocale = formatLocaleForUiLocale(uiLocale);
  return {
    relativeLabel: formatMarketPriceRelativeLocalized(
      iso,
      now,
      t,
      formatLocale,
    ),
    clockLabel: formatMarketPriceClock(iso, formatLocale),
  };
}

export function resolvePriceMarkSessionStatus(
  assetClass: string,
  pricingTicker?: string | null,
  at: Date = new Date(),
): MarketSessionStatus {
  return resolveMarketSessionStatus(assetClass, pricingTicker, at);
}

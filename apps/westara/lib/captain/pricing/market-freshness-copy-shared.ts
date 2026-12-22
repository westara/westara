/** Client-safe market freshness labels — locale-aware presentation. */

import { formatFleetFxTimestamp } from "@/lib/captain/fleet/market-value-fx-shared";
import type { PriceFeedStatus } from "@/lib/captain/pricing/instrument-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

export type MarketFreshnessRow = {
  priceUpdatedAt: string | null;
  priceFeedStatus: PriceFeedStatus;
};

export type MarketFreshnessOptions = {
  fxAsOf?: string | null;
  fxStale?: boolean;
  /** ECB reference-rate observation date (ISO), when FX is a daily reference. */
  fxReferenceDate?: string | null;
  now?: number;
  /** Show an FX chrome segment even when no rate timestamp is cached. */
  hasFxPairs?: boolean;
};

export type MarketFreshnessSummary = {
  pricesAsOf: string | null;
  pricesAsOfMs: number | null;
  /** Oldest non-N/A mark across the book (null when none or same as newest). */
  oldestPricesAsOf: string | null;
  oldestPricesAsOfMs: number | null;
  needsFeedCount: number;
  fxLabel: string | null;
  fxStale: boolean;
  fxReferenceDate: string | null;
  priceClockLabel: string | null;
  priceRelativeLabel: string | null;
  oldestPriceRelativeLabel: string | null;
  metaSegments: string[];
  metaCompactSegments: string[];
  /** H1 chrome — clock + FX token; full FX timestamp stays in the tooltip. */
  metaChromeSegments: string[];
  detailTitle: string;
  needsFeedMetaIndex: number | null;
  needsFeedCompactIndex: number | null;
  needsFeedChromeIndex: number | null;
  fxMetaIndex: number | null;
  fxCompactIndex: number | null;
  fxChromeIndex: number | null;
};

export type MarketFreshnessFacts = {
  now: number;
  pricesAsOf: string | null;
  pricesAsOfMs: number | null;
  oldestPricesAsOf: string | null;
  oldestPricesAsOfMs: number | null;
  needsFeedCount: number;
  fxLabel: string | null;
  fxStale: boolean;
  fxReferenceDate: string | null;
};

const FEED_ATTENTION_STATUSES = new Set<PriceFeedStatus>([
  "stale",
  "unresolved",
]);

function parseTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const ts = Date.parse(value);
  return Number.isFinite(ts) ? ts : null;
}

export function formatMarketPriceClock(
  value: string | null,
  locale = "de-DE",
): string | null {
  const ts = parseTimestamp(value);
  if (ts == null) return null;
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function newestPriceTimestamp(rows: MarketFreshnessRow[]): string | null {
  let newestMs = 0;
  let newestIso: string | null = null;

  for (const row of rows) {
    if (row.priceFeedStatus === "na") continue;
    const ts = parseTimestamp(row.priceUpdatedAt);
    if (ts == null || ts <= newestMs) continue;
    newestMs = ts;
    newestIso = row.priceUpdatedAt;
  }

  return newestIso;
}

function oldestPriceTimestamp(rows: MarketFreshnessRow[]): string | null {
  let oldestMs = Number.POSITIVE_INFINITY;
  let oldestIso: string | null = null;

  for (const row of rows) {
    if (row.priceFeedStatus === "na") continue;
    const ts = parseTimestamp(row.priceUpdatedAt);
    if (ts == null || ts >= oldestMs) continue;
    oldestMs = ts;
    oldestIso = row.priceUpdatedAt;
  }

  return oldestIso;
}

export function countMarketFeedAttention(rows: MarketFreshnessRow[]): number {
  return rows.reduce(
    (count, row) =>
      FEED_ATTENTION_STATUSES.has(row.priceFeedStatus) ? count + 1 : count,
    0,
  );
}

export function gatherMarketFreshnessFacts(
  rows: MarketFreshnessRow[],
  options: MarketFreshnessOptions = {},
  formatLocale: string = formatLocaleForUiLocale("en"),
): MarketFreshnessFacts {
  const now = options.now ?? Date.now();
  const fxStale = options.fxStale ?? false;
  const fxLabel = formatFleetFxTimestamp(options.fxAsOf, formatLocale);
  const pricesAsOf = newestPriceTimestamp(rows);
  const oldestPricesAsOf = oldestPriceTimestamp(rows);
  const needsFeedCount = countMarketFeedAttention(rows);

  return {
    now,
    pricesAsOf,
    pricesAsOfMs: parseTimestamp(pricesAsOf),
    oldestPricesAsOf,
    oldestPricesAsOfMs: parseTimestamp(oldestPricesAsOf),
    needsFeedCount,
    fxLabel,
    fxStale,
    fxReferenceDate: options.fxReferenceDate ?? null,
  };
}

export const MARKET_FRESHNESS_COPY_KEYS = [
  "pricesClock",
  "pricesDash",
  "pricesRelative",
  "fxWithLabel",
  "fxStaleWithLabel",
  "fxStaleShort",
  "fxBare",
  "needFeedShort",
  "detailPricesUpdatedRelative",
  "detailPricesUpdatedClock",
  "detailPricesRangeRelative",
  "detailNoLivePrices",
  "detailFxStale",
  "detailFxRates",
  "detailNeedFeed",
  "relativeJustNow",
  "relativeOneMinute",
  "relativeMinutes",
  "relativeOneHour",
  "relativeHours",
  "relativeOneDay",
  "relativeDays",
] as const;

export type MarketFreshnessCopyKey =
  (typeof MARKET_FRESHNESS_COPY_KEYS)[number];

export type MarketFreshnessTranslator = (
  key: MarketFreshnessCopyKey,
  values?: Record<string, string | number>,
) => string;

function getNestedMessage(
  messages: Record<string, unknown>,
  key: string,
): string | undefined {
  const parts = key.split(".");
  let current: unknown = messages;
  for (const part of parts) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

function formatIcuPlural(
  template: string,
  values: Record<string, string | number>,
): string {
  const withPlurals = template.replace(
    /\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}/g,
    (_, varName: string, one: string, other: string) => {
      const count = Number(values[varName] ?? 0);
      const branch = count === 1 ? one : other;
      return branch.replaceAll("#", String(count));
    },
  );
  return formatMessage(withPlurals, values);
}

const DEFAULT_EN_MARKET_FRESHNESS: Record<MarketFreshnessCopyKey, string> = {
  pricesClock: "Prices {time}",
  pricesDash: "Prices —",
  pricesRelative: "Prices {time}",
  fxWithLabel: "FX {label}",
  fxStaleWithLabel: "FX {label} · stale",
  fxStaleShort: "FX stale",
  fxBare: "FX",
  needFeedShort: "{count} need feed",
  detailPricesUpdatedRelative: "Prices marked {time}",
  detailPricesUpdatedClock: "Prices marked {time}",
  detailPricesRangeRelative: "Freshest mark {newest} · oldest {oldest}",
  detailNoLivePrices: "No price marks yet",
  detailFxStale: "FX rates stale ({label})",
  detailFxRates: "FX rates {label}",
  detailNeedFeed:
    "{count, plural, one {# position needs feed} other {# positions need feed}}",
  relativeJustNow: "just now",
  relativeOneMinute: "1m ago",
  relativeMinutes: "{count}m ago",
  relativeOneHour: "1h ago",
  relativeHours: "{count}h ago",
  relativeOneDay: "1d ago",
  relativeDays: "{count}d ago",
};

export function defaultMarketFreshnessTranslator(): MarketFreshnessTranslator {
  return (key, values) => {
    const template = DEFAULT_EN_MARKET_FRESHNESS[key];
    if (!values) return template;
    return formatIcuPlural(template, values);
  };
}

export function createMarketFreshnessTranslator(
  messages: Record<string, unknown>,
  namespace = "fleet.marketFreshness",
): MarketFreshnessTranslator {
  return (key, values) => {
    const template = getNestedMessage(messages, `${namespace}.${key}`);
    if (!template) return key;
    if (!values) return template;
    return formatIcuPlural(template, values);
  };
}

export function formatMarketPriceRelativeLocalized(
  value: string | null,
  now: number,
  t: MarketFreshnessTranslator,
  formatLocale: string,
): string | null {
  if (!value) return null;
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) return null;

  const deltaMs = Math.max(0, now - ts);
  const deltaSec = Math.floor(deltaMs / 1000);
  if (deltaSec < 45) return t("relativeJustNow");

  const deltaMin = Math.floor(deltaSec / 60);
  if (deltaMin < 60) {
    return deltaMin <= 1
      ? t("relativeOneMinute")
      : t("relativeMinutes", { count: deltaMin });
  }

  const deltaHours = Math.floor(deltaMin / 60);
  if (deltaHours < 24) {
    return deltaHours === 1
      ? t("relativeOneHour")
      : t("relativeHours", { count: deltaHours });
  }

  const deltaDays = Math.floor(deltaHours / 24);
  if (deltaDays < 7) {
    return deltaDays === 1
      ? t("relativeOneDay")
      : t("relativeDays", { count: deltaDays });
  }

  return new Intl.DateTimeFormat(formatLocale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ts));
}

export function presentMarketFreshness(
  rows: MarketFreshnessRow[],
  options: MarketFreshnessOptions,
  t: MarketFreshnessTranslator,
  uiLocale: CaptainLocale = "en",
): MarketFreshnessSummary {
  const formatLocale = formatLocaleForUiLocale(uiLocale);
  const facts = gatherMarketFreshnessFacts(rows, options, formatLocale);
  const priceRelativeLabel = formatMarketPriceRelativeLocalized(
    facts.pricesAsOf,
    facts.now,
    t,
    formatLocale,
  );
  const priceClockLabel = formatMarketPriceClock(
    facts.pricesAsOf,
    formatLocale,
  );
  const oldestDiffers =
    facts.oldestPricesAsOf != null &&
    facts.pricesAsOf != null &&
    facts.oldestPricesAsOf !== facts.pricesAsOf;
  const oldestPriceRelativeLabel = oldestDiffers
    ? formatMarketPriceRelativeLocalized(
        facts.oldestPricesAsOf,
        facts.now,
        t,
        formatLocale,
      )
    : null;

  const metaSegments: string[] = [];
  let needsFeedMetaIndex: number | null = null;
  let fxMetaIndex: number | null = null;

  if (priceClockLabel) {
    metaSegments.push(t("pricesClock", { time: priceClockLabel }));
  } else {
    metaSegments.push(t("pricesDash"));
  }

  if (facts.fxLabel) {
    fxMetaIndex = metaSegments.length;
    metaSegments.push(
      facts.fxStale
        ? t("fxStaleWithLabel", { label: facts.fxLabel })
        : t("fxWithLabel", { label: facts.fxLabel }),
    );
  } else if (options.hasFxPairs) {
    fxMetaIndex = metaSegments.length;
    metaSegments.push(t("fxBare"));
  }

  if (facts.needsFeedCount > 0) {
    needsFeedMetaIndex = metaSegments.length;
    metaSegments.push(t("needFeedShort", { count: facts.needsFeedCount }));
  }

  const metaCompactSegments: string[] = [];
  let needsFeedCompactIndex: number | null = null;
  let fxCompactIndex: number | null = null;

  if (priceRelativeLabel) {
    metaCompactSegments.push(t("pricesRelative", { time: priceRelativeLabel }));
  } else if (priceClockLabel) {
    metaCompactSegments.push(t("pricesClock", { time: priceClockLabel }));
  } else {
    metaCompactSegments.push(t("pricesDash"));
  }

  if (facts.fxStale) {
    fxCompactIndex = metaCompactSegments.length;
    metaCompactSegments.push(t("fxStaleShort"));
  }

  if (facts.needsFeedCount > 0) {
    needsFeedCompactIndex = metaCompactSegments.length;
    metaCompactSegments.push(
      t("needFeedShort", { count: facts.needsFeedCount }),
    );
  }

  const metaChromeSegments: string[] = [];
  let fxChromeIndex: number | null = null;
  let needsFeedChromeIndex: number | null = null;

  if (priceClockLabel) {
    metaChromeSegments.push(t("pricesClock", { time: priceClockLabel }));
  } else {
    metaChromeSegments.push(t("pricesDash"));
  }

  if (facts.fxLabel || options.hasFxPairs) {
    fxChromeIndex = metaChromeSegments.length;
    metaChromeSegments.push(facts.fxStale ? t("fxStaleShort") : t("fxBare"));
  }

  if (facts.needsFeedCount > 0) {
    needsFeedChromeIndex = metaChromeSegments.length;
    metaChromeSegments.push(
      t("needFeedShort", { count: facts.needsFeedCount }),
    );
  }

  const detailParts: string[] = [];
  if (facts.pricesAsOf) {
    if (oldestDiffers && priceRelativeLabel && oldestPriceRelativeLabel) {
      detailParts.push(
        t("detailPricesRangeRelative", {
          newest: priceRelativeLabel,
          oldest: oldestPriceRelativeLabel,
        }),
      );
    } else if (priceRelativeLabel) {
      detailParts.push(
        t("detailPricesUpdatedRelative", { time: priceRelativeLabel }),
      );
    } else {
      detailParts.push(
        t("detailPricesUpdatedClock", {
          time: priceClockLabel ?? facts.pricesAsOf,
        }),
      );
    }
  } else {
    detailParts.push(t("detailNoLivePrices"));
  }

  if (facts.fxLabel) {
    detailParts.push(
      facts.fxStale
        ? t("detailFxStale", { label: facts.fxLabel })
        : t("detailFxRates", { label: facts.fxLabel }),
    );
  }

  if (facts.needsFeedCount > 0) {
    detailParts.push(t("detailNeedFeed", { count: facts.needsFeedCount }));
  }

  return {
    pricesAsOf: facts.pricesAsOf,
    pricesAsOfMs: facts.pricesAsOfMs,
    oldestPricesAsOf: oldestDiffers ? facts.oldestPricesAsOf : null,
    oldestPricesAsOfMs: oldestDiffers ? facts.oldestPricesAsOfMs : null,
    needsFeedCount: facts.needsFeedCount,
    fxLabel: facts.fxLabel,
    fxStale: facts.fxStale,
    fxReferenceDate: facts.fxReferenceDate,
    priceClockLabel,
    priceRelativeLabel,
    oldestPriceRelativeLabel,
    metaSegments,
    metaCompactSegments,
    metaChromeSegments,
    detailTitle: detailParts.join(" · "),
    needsFeedMetaIndex,
    needsFeedCompactIndex,
    needsFeedChromeIndex,
    fxMetaIndex,
    fxCompactIndex,
    fxChromeIndex,
  };
}

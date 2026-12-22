import type { AssetClass } from "@/lib/captain/core/types";
import {
  isLogbookCashSymbol,
  normalizeInstrumentSymbol,
  normalizePricingTicker,
  type PriceFeedStatus,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-identity-shared";
import { defaultInstrumentSetupValues } from "@/lib/captain/pricing/instrument-setup-shared";
import { isEquitySessionClosedForFeed } from "@/lib/captain/pricing/market-session-shared";
import { resolvePriceMarkAgeBand } from "@/lib/captain/pricing/price-ttl-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

export function instrumentFeedNeedsAttention(status: PriceFeedStatus): boolean {
  return status === "unresolved" || status === "stale";
}

/** Logbook row: show feed pill when setup is missing or prices are not healthy. */
export function logbookInstrumentNeedsFeedAttention(
  instrument: UserInstrumentRow,
): boolean {
  if (instrument.assetClass === "cash" || instrument.assetClass === "other") {
    return false;
  }
  if (!instrument.quoteVerifiedAt) return true;
  return instrumentFeedNeedsAttention(instrument.priceFeedStatus);
}

/** Holdings row snapshot used to mirror fleet feed-status inputs. */
export type InstrumentFeedHoldingSnapshot = {
  lastPrice: number | null;
  priceUpdatedAt: string | Date | null;
};

/** Global price_cache row snapshot (fallback when no fleet holding exists). */
export type InstrumentFeedCacheSnapshot = {
  lastPrice: number | null;
  fetchedAt: string | Date | null;
};

function holdingSnapshotHasUsableMark(
  holding: InstrumentFeedHoldingSnapshot | null,
): boolean {
  return holding != null && holding.lastPrice != null && holding.lastPrice > 0;
}

/** Match fleet: prefer live holding marks; fall back to price_cache when the book has no mark yet. */
export function priceFeedStatusForInstrument(input: {
  assetClass: AssetClass;
  holding: InstrumentFeedHoldingSnapshot | null;
  cache: InstrumentFeedCacheSnapshot | null;
  pricingTicker?: string | null;
}): PriceFeedStatus {
  if (holdingSnapshotHasUsableMark(input.holding)) {
    return computePriceFeedStatus({
      assetClass: input.assetClass,
      hasInstrument: true,
      priceUpdatedAt: input.holding?.priceUpdatedAt,
      lastPrice: input.holding?.lastPrice ?? null,
      pricingTicker: input.pricingTicker,
    });
  }

  return computePriceFeedStatus({
    assetClass: input.assetClass,
    hasInstrument: true,
    priceUpdatedAt: input.cache?.fetchedAt ?? null,
    lastPrice: input.cache?.lastPrice ?? null,
    pricingTicker: input.pricingTicker,
  });
}

export function fleetRowSupportsLiveFeed(row: {
  symbol: string;
  assetClass: string;
}): boolean {
  if (row.assetClass === "cash" || isLogbookCashSymbol(row.symbol)) {
    return false;
  }
  return true;
}

/** Configured market-data ticker for fleet symbol column (null when unset or N/A). */
export function fleetFeedTargetLabel(row: {
  symbol: string;
  assetClass: string;
  pricingTicker: string | null;
}): string | null {
  if (!fleetRowSupportsLiveFeed(row)) return null;
  const ticker = normalizePricingTicker(row.pricingTicker ?? "");
  return ticker || null;
}

/** Merge fleet holding fields into a live-feed instrument row. */
export function resolveFleetInstrumentForFeed(
  row: {
    symbol: string;
    name: string | null;
    assetClass: string;
    pricingTicker: string | null;
    instrumentIsin: string | null;
    instrumentWkn: string | null;
    priceFeedStatus: PriceFeedStatus;
  },
  knownBySymbol: Map<string, UserInstrumentRow>,
): UserInstrumentRow | null {
  const base = resolveLogbookInstrumentForFeed(
    row.symbol,
    knownBySymbol,
    row.name,
  );
  if (!base) return null;

  return {
    ...base,
    name: row.name?.trim() || base.name,
    assetClass: (row.assetClass as AssetClass) || base.assetClass,
    pricingTicker: row.pricingTicker?.trim() || base.pricingTicker,
    isin: row.instrumentIsin?.trim() || base.isin,
    wkn: row.instrumentWkn?.trim() || base.wkn,
    priceFeedStatus: row.priceFeedStatus ?? base.priceFeedStatus,
  };
}

/** Build or reuse a user instrument row for the logbook live-feed sheet. */
export function resolveLogbookInstrumentForFeed(
  symbolInput: string,
  knownBySymbol: Map<string, UserInstrumentRow>,
  name?: string | null,
): UserInstrumentRow | null {
  const symbol = normalizeInstrumentSymbol(symbolInput);
  if (!symbol || isLogbookCashSymbol(symbol)) return null;

  const existing = knownBySymbol.get(symbol);
  if (existing) {
    const logbookName = name?.trim();
    if (logbookName && logbookName !== (existing.name ?? "")) {
      return { ...existing, name: logbookName };
    }
    return existing;
  }

  const defaults = defaultInstrumentSetupValues(symbol);
  return {
    symbol,
    name: name?.trim() || null,
    assetClass: defaults.assetClass,
    pricingTicker: defaults.pricingTicker,
    isin: defaults.isin || null,
    wkn: defaults.wkn || null,
    coingeckoId: defaults.coingeckoId || null,
    quoteVerifiedAt: null,
    priceFeedStatus: "unresolved",
  };
}

/**
 * BTCB2 is priced from the shared xbt.live row. A BLAKE2b wallet booking does
 * not create a household instrument, and that must not read as "no quote".
 * Bare BTC still needs its own instrument row.
 */
export function priceFeedInstrumentPresent(input: {
  symbol: string;
  hasUserInstrument: boolean;
}): boolean {
  return input.hasUserInstrument || isXbtForkSymbol(input.symbol);
}

export function computePriceFeedStatus(input: {
  assetClass: string;
  hasInstrument: boolean;
  priceUpdatedAt: string | Date | null | undefined;
  lastPrice: number | null;
  pricingTicker?: string | null;
  now?: number;
}): PriceFeedStatus {
  if (input.assetClass === "cash" || input.assetClass === "other") {
    return "na";
  }
  if (!input.hasInstrument) return "unresolved";
  if (input.lastPrice == null || input.lastPrice <= 0) return "unresolved";
  if (!input.priceUpdatedAt) return "stale";

  const now = input.now ?? Date.now();
  const ageBand = resolvePriceMarkAgeBand(
    input.priceUpdatedAt,
    input.assetClass,
    now,
  );
  if (ageBand === "stale") return "stale";
  if (ageBand === "delayed") return "delayed";

  // Within live TTL: equities can still be "delayed" outside regular hours.
  if (isEquitySessionClosedForFeed(input.assetClass, input.pricingTicker)) {
    return "delayed";
  }

  return "live";
}

/**
 * English fallback for feed age badges.
 * Prefer `useFleetCopy().priceFeedStatusLabel` or
 * `useInstrumentSetupCopy().feedStatusLabel` in UI.
 */
export function priceFeedStatusLabel(status: PriceFeedStatus): string {
  switch (status) {
    case "live":
      return "Live";
    case "delayed":
      return "Delayed";
    case "stale":
      return "Stale";
    case "unresolved":
      return "No feed";
    default:
      return "";
  }
}

const PRICE_FEED_STATUS_RANK: Record<PriceFeedStatus, number> = {
  live: 4,
  delayed: 3,
  stale: 2,
  unresolved: 1,
  na: 0,
};

function instrumentQuoteVerifiedTs(row: UserInstrumentRow): number {
  if (!row.quoteVerifiedAt) return 0;
  const ts = Date.parse(row.quoteVerifiedAt);
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Prefer the instrument row that best reflects the latest feed setup.
 * quoteVerifiedAt wins first (just-saved feed), then feed health, then
 * overlay when tickers differ so a new listing is not replaced by SSR props.
 */
function preferUserInstrument(
  base: UserInstrumentRow,
  overlay: UserInstrumentRow,
): UserInstrumentRow {
  const baseVerified = instrumentQuoteVerifiedTs(base);
  const overlayVerified = instrumentQuoteVerifiedTs(overlay);
  if (overlayVerified > baseVerified) return overlay;
  if (baseVerified > overlayVerified) return base;

  const baseFeed = PRICE_FEED_STATUS_RANK[base.priceFeedStatus];
  const overlayFeed = PRICE_FEED_STATUS_RANK[overlay.priceFeedStatus];
  if (overlayFeed > baseFeed) return overlay;
  if (baseFeed > overlayFeed) return base;

  if (
    normalizePricingTicker(overlay.pricingTicker) !==
    normalizePricingTicker(base.pricingTicker)
  ) {
    // Same status/verification — prefer overlay (client save / optimistic).
    return overlay;
  }

  return base;
}

/** Merge server instruments with optimistic client rows without losing verified feeds. */
export function mergeUserInstrumentLists(
  server: UserInstrumentRow[],
  local: UserInstrumentRow[],
): UserInstrumentRow[] {
  const localBySymbol = new Map(local.map((row) => [row.symbol, row]));
  const merged = server.map((serverRow) => {
    const localRow = localBySymbol.get(serverRow.symbol);
    if (!localRow) return serverRow;
    return preferUserInstrument(serverRow, localRow);
  });

  for (const localRow of local) {
    if (!server.some((row) => row.symbol === localRow.symbol)) {
      merged.push(localRow);
    }
  }

  return merged.toSorted((a, b) => a.symbol.localeCompare(b.symbol));
}

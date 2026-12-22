/**
 * Which price feed a holding may take: the stock quote path or a coin quote.
 * Pure (no DB) so the manual refresh, the scheduled refresh and the per-holding
 * apply all decide the same way.
 *
 * Why: price routing used to go by bare symbol. eToro coins with no CoinGecko
 * id (ATOM, TRX, APT, NEAR, ...) were filed as US stocks and took a stock mark
 * (Atomera, TRX Gold, Alpha Pro Tech, a bond ETF), and real stocks named like a
 * mapped coin (LTC Properties, Banco de Chile "BCH", Interlink "LINK") took the
 * coin price. Now a holding is crypto only from its context, a crypto holding
 * never reads a stock mark, and a stock never reads a CoinGecko mark.
 */

import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import { isBitcoinAssetClass } from "@/lib/captain/core/asset-class-shared";
import { etoroCryptoBookSymbol } from "@/lib/captain/etoro-connect/etoro-connect-crypto-shared";
import { lookupCoingeckoId } from "@/lib/captain/pricing/coingecko-ids-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  classifyIdentifier,
  isConcretePricingListing,
  isQuotableStockTicker,
  isYahooEuSuffix,
  tickerLocalSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  isXbtForkSymbol,
  XBT_FORK_BOOK_SYMBOL,
  XBT_LIVE_SOURCE,
  xbtForkBookSymbol,
} from "@/lib/captain/pricing/xbt-live-shared";

/** Account types that only hold coins (eToro Money wallets use `btc_exchange`). */
export const CRYPTO_ACCOUNT_TYPES: ReadonlySet<string> = new Set([
  "btc_exchange",
  "btc_wallet",
  "crypto_exchange",
  "crypto_wallet",
]);

/**
 * `price_cache` / `price_history` asset class for coin marks. The enum has no
 * separate crypto value (no migration here), so every CoinGecko mark lives
 * under `bitcoin`. That keeps `ATOM:bitcoin` (Cosmos) apart from
 * `ATOM:us_equity` (Atomera).
 */
export const COIN_PRICE_ASSET_CLASS = "bitcoin" as const;

/** Source label `price_cache` rows get from the CoinGecko branch. */
export const COINGECKO_PRICE_SOURCE = "coingecko";

/**
 * Provenance tag on a shared coin row: `coingecko:<allowlist id>`. The id is
 * always the server's verified id for the row's symbol, never a user's id, so
 * a later refresh can tell a verified row from an old (possibly poisoned) one.
 */
export function coingeckoSourceTag(coingeckoId: string): string {
  return `${COINGECKO_PRICE_SOURCE}:${coingeckoId.trim().toLowerCase()}`;
}

/** CoinGecko id stored in a tagged source, or null (untagged / not CoinGecko). */
export function coingeckoIdFromSource(
  source: string | null | undefined,
): string | null {
  const raw = String(source ?? "")
    .trim()
    .toLowerCase();
  const prefix = `${COINGECKO_PRICE_SOURCE}:`;
  if (!raw.startsWith(prefix)) return null;
  const id = raw.slice(prefix.length).trim();
  return id || null;
}

const STOCK_ASSET_CLASSES: ReadonlySet<string> = new Set([
  "us_equity",
  "eu_equity",
  "etf",
]);

export type HoldingPricingContext = {
  symbol: string;
  assetClass: string;
  accountType?: string | null;
  accountName?: string | null;
  institutionName?: string | null;
  /** user_instruments.coingecko_id, set by the user or an import. */
  instrumentCoingeckoId?: string | null;
  /** user_instruments.isin. A stock identity: this holding is never a coin. */
  instrumentIsin?: string | null;
  /**
   * user_instruments.pricing_ticker. A listing that differs from the book
   * symbol is a stock identity. The book ticker stored again in this column
   * is not.
   */
  pricingTicker?: string | null;
  /**
   * eToro instrument type saved at import ("Crypto", "Stocks", …).
   * When this is empty, an eToro coin ticker still counts on an eToro
   * account that has no stock identity.
   */
  etoroInstrumentType?: string | null;
  /**
   * Active eToro Read-key on this account. Connect does not set
   * institutionName, so the label alone misses a connected depot.
   */
  etoroConnected?: boolean;
};

/**
 * Where a coin's price may live:
 * - `shared`: the id is the server allowlist id for the symbol, so the quote
 *   may go into the shared `${symbol}:bitcoin` row everyone reads;
 * - `household`: the id came from the user (free text, import) and is not the
 *   allowlist id. It may price this household's own holdings only, and is
 *   never written to price_cache or price_history.
 */
export type CoinPriceScope = "shared" | "household";

export type HoldingPricingRoute =
  /** Unchanged stock / ETF path. Never CoinGecko. */
  | { kind: "stock" }
  /** Coin with a CoinGecko id (see {@link CoinPriceScope}). */
  | { kind: "coin"; coingeckoId: string; scope: CoinPriceScope }
  /** BLAKE2b XBT (`BTCB2`). Shared daily reference, source `xbt.live`. */
  | { kind: "xbt_live" }
  /** Coin without a verified id: no quote, keep the last value, "price unavailable". */
  | { kind: "coin_unavailable" };

const ETORO_LABEL = /e\s*-?\s*toro/i;

export function isEtoroAccountLabel(
  ctx: Pick<HoldingPricingContext, "accountName" | "institutionName">,
): boolean {
  return (
    ETORO_LABEL.test(ctx.accountName ?? "") ||
    ETORO_LABEL.test(ctx.institutionName ?? "")
  );
}

/** A coin ticker eToro trades as crypto (`ATOM`, `ETH.CFD`, ...). */
export function isEtoroCoinSymbol(symbol: string): boolean {
  const core = displayCfdBookSymbol(symbol.trim().toUpperCase());
  return etoroCryptoBookSymbol(core) != null;
}

/**
 * A Price listing that is a different instrument from the book symbol
 * (venue code, Yahoo suffix, or another ticker). The book symbol copied into
 * `pricing_ticker` is not a stock identity: coins and stocks both store that.
 */
function hasStockIdentity(
  ctx: Pick<
    HoldingPricingContext,
    "symbol" | "instrumentIsin" | "pricingTicker"
  >,
): boolean {
  if (ctx.instrumentIsin?.trim()) return true;
  const ticker = ctx.pricingTicker?.trim() ?? "";
  if (!ticker) return false;
  if (ticker.toUpperCase() === ctx.symbol.trim().toUpperCase()) return false;
  return isConcretePricingListing(ticker);
}

/** eToro catalog type "Crypto" as saved at import. "Stocks" / "ETF" are not. */
export function isStoredEtoroCryptoType(
  raw: string | null | undefined,
): boolean {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value || value.includes("stock") || value.includes("etf")) return false;
  if (value.includes("equity") || value.includes("fund")) return false;
  return value.includes("crypto");
}

/**
 * True when the holding is a coin: Bitcoin class, a crypto account, a
 * CoinGecko id on the instrument, an eToro type "Crypto", or an eToro coin
 * ticker on an eToro account (connected or labelled). `hasStockIdentity`
 * runs first, so an ISIN or a different pricing ticker stays a stock.
 */
export function isCryptoHoldingContext(ctx: HoldingPricingContext): boolean {
  const assetClass = String(ctx.assetClass ?? "").trim();
  if (assetClass === "cash" || isLogbookCashSymbol(ctx.symbol)) return false;
  if (isBitcoinAssetClass(assetClass)) return true;
  if (isBtcSymbol(ctx.symbol)) return true;
  if (CRYPTO_ACCOUNT_TYPES.has(String(ctx.accountType ?? "").trim())) {
    return true;
  }
  if (hasStockIdentity(ctx)) return false;
  const onEtoro = ctx.etoroConnected === true || isEtoroAccountLabel(ctx);
  if (
    onEtoro &&
    (assetClass === "us_equity" || assetClass === "other") &&
    (isEtoroCoinSymbol(ctx.symbol) ||
      isStoredEtoroCryptoType(ctx.etoroInstrumentType))
  ) {
    return true;
  }
  if (ctx.instrumentCoingeckoId?.trim()) return true;
  return false;
}

/**
 * The only id allowed to decide a SHARED coin row: the server's verified
 * symbol→id map. A user's id never counts here.
 */
export function resolveSharedCoingeckoId(symbol: string): string | null {
  return lookupCoingeckoId(symbol) ?? null;
}

function normalizeCoingeckoId(id: string | null | undefined): string | null {
  const trimmed = id?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

/**
 * Which id prices this coin, and where the quote may be stored. The allowlist
 * id is shared; a user id that differs from it (or a coin the allowlist does
 * not know) is household-only. Never a guess.
 */
export function resolveCoinPriceScope(
  symbol: string,
  instrumentCoingeckoId?: string | null,
): { coingeckoId: string; scope: CoinPriceScope } | null {
  const shared = resolveSharedCoingeckoId(symbol);
  const explicit = normalizeCoingeckoId(instrumentCoingeckoId);
  if (shared && (!explicit || explicit === shared)) {
    return { coingeckoId: shared, scope: "shared" };
  }
  if (explicit) return { coingeckoId: explicit, scope: "household" };
  return null;
}

/**
 * Id that prices this holding (allowlist id, else the household's own id).
 * Shared writes must use {@link resolveSharedCoingeckoId} instead.
 */
export function resolveVerifiedCoingeckoId(
  symbol: string,
  instrumentCoingeckoId?: string | null,
): string | null {
  return (
    resolveCoinPriceScope(symbol, instrumentCoingeckoId)?.coingeckoId ?? null
  );
}

export function resolveHoldingPricingRoute(
  ctx: HoldingPricingContext,
): HoldingPricingRoute {
  if (isXbtForkSymbol(ctx.symbol)) return { kind: "xbt_live" };
  if (!isCryptoHoldingContext(ctx)) return { kind: "stock" };
  const resolved = resolveCoinPriceScope(ctx.symbol, ctx.instrumentCoingeckoId);
  if (!resolved) return { kind: "coin_unavailable" };
  return { kind: "coin", ...resolved };
}

/** True when the holding is a coin we cannot price: show "price unavailable". */
export function isHoldingPriceUnavailable(ctx: HoldingPricingContext): boolean {
  return resolveHoldingPricingRoute(ctx).kind === "coin_unavailable";
}

/** Stock asset classes that may refresh through the stock quote router. */
export function isStockQuoteAssetClass(assetClass: string): boolean {
  return STOCK_ASSET_CLASSES.has(assetClass);
}

type CacheRowLike = { source?: string | null };

/**
 * True when a shared coin row carries the provenance tag of the allowlist id
 * for its symbol. Untagged rows (written before the tag existed, possibly from
 * a user's id) and rows tagged with another id are not verified.
 */
export function isVerifiedSharedCoinRow(
  row: CacheRowLike,
  symbol: string,
): boolean {
  if (
    isXbtForkSymbol(symbol) ||
    symbol.trim().toUpperCase() === XBT_FORK_BOOK_SYMBOL
  ) {
    return (row.source ?? "").trim() === XBT_LIVE_SOURCE;
  }
  const shared = resolveSharedCoingeckoId(symbol);
  if (!shared) return false;
  return coingeckoIdFromSource(row.source) === shared;
}

/**
 * Guard at apply time. A coin holding only takes a verified CoinGecko mark from
 * the coin cache key (tag = allowlist id); a household-scoped coin never reads
 * the shared row (its mark comes from the caller); a stock holding never takes
 * a CoinGecko mark. Old bad rows (a Litecoin price under `LTC:us_equity`, or
 * an untagged coin row) are ignored on read: the holding keeps its last value
 * until the refresh rewrites the row.
 */
export function selectCacheRowForPricingRoute<T extends CacheRowLike>(input: {
  route: HoldingPricingRoute;
  symbol: string;
  cacheRowsByKey: ReadonlyMap<string, T>;
  /** Existing stock lookup (book class, listing class, pricing ticker). */
  resolveStockRow: () => T | undefined;
}): T | undefined {
  const { route } = input;
  if (route.kind === "coin_unavailable") return undefined;
  if (route.kind === "xbt_live" || route.kind === "coin") {
    if (route.kind === "coin" && route.scope !== "shared") return undefined;
    const cacheSymbol =
      route.kind === "xbt_live"
        ? (xbtForkBookSymbol(input.symbol) ?? XBT_FORK_BOOK_SYMBOL)
        : input.symbol;
    const row =
      input.cacheRowsByKey.get(`${cacheSymbol}:${COIN_PRICE_ASSET_CLASS}`) ??
      input.cacheRowsByKey.get(`${cacheSymbol}:crypto`);
    if (!row) return undefined;
    return isVerifiedSharedCoinRow(row, cacheSymbol) ? row : undefined;
  }
  const row = input.resolveStockRow();
  if (!row) return undefined;
  return isCoingeckoSourcedRow(row) ? undefined : row;
}

/**
 * Cleanup rule for a shared coin row (`asset_class = bitcoin`, CoinGecko
 * source): delete every untagged `coingecko` row (a cache leftover, including
 * allowlisted symbols such as BTC.CFD) and any row whose tag is missing an
 * allowlist id or names a different id. A row tagged with the allowlist id
 * stays.
 */
export function shouldPurgeSharedCoinRow(row: {
  symbol: string;
  source: string | null | undefined;
}): boolean {
  if (!isCoingeckoSourcedRow(row)) return false;
  const tagged = coingeckoIdFromSource(row.source);
  if (tagged == null) return true;
  const shared = resolveSharedCoingeckoId(row.symbol);
  return shared == null || tagged !== shared;
}

const AUDIT_COIN_CLASSES = new Set(["bitcoin", "crypto"]);

/**
 * Cron `failedSymbols` written to audit_log. A key stays only when its symbol
 * is a quotable stock ticker, or it is a coin key (`SYMBOL:bitcoin`). Anything
 * else (free text, a household name) is counted, not stored.
 */
export function failedSymbolsForAuditLog(keys: readonly string[]): string[] {
  const safe: string[] = [];
  let hidden = 0;
  for (const key of keys) {
    if (isAuditSafeFailedSymbol(key)) safe.push(key);
    else hidden += 1;
  }
  safe.sort();
  if (hidden > 0) safe.push(`<${hidden} non-ticker keys>`);
  return safe;
}

function isAuditSafeFailedSymbol(key: string): boolean {
  const sep = key.lastIndexOf(":");
  if (sep <= 0 || sep === key.length - 1) return false;
  const symbol = key.slice(0, sep).trim();
  const assetClass = key
    .slice(sep + 1)
    .trim()
    .toLowerCase();
  if (!symbol || !/^[a-z0-9_]+$/.test(assetClass)) return false;
  if (AUDIT_COIN_CLASSES.has(assetClass)) {
    return /^[A-Z0-9]{1,12}(\.[A-Z0-9]{1,8})?$/i.test(symbol);
  }
  return (
    isQuotableStockTicker(symbol, assetClass) &&
    classifyIdentifier(symbol) === "symbol"
  );
}

/** Any CoinGecko row: legacy `coingecko` or tagged `coingecko:<id>`. */
export function isCoingeckoSourcedRow(row: CacheRowLike): boolean {
  const source = String(row.source ?? "")
    .trim()
    .toLowerCase();
  return (
    source === COINGECKO_PRICE_SOURCE ||
    source.startsWith(`${COINGECKO_PRICE_SOURCE}:`)
  );
}

/** One quote-refresh key (global price_cache row). */
export type PricingRefreshKey = { symbol: string; assetClass: string };

export type PricingHintRow = HoldingPricingContext & {
  /** Owner of the holding (cron rows); needed for household-scoped coins. */
  userId?: string | null;
  name?: string | null;
  instrumentName?: string | null;
  pricingTicker?: string | null;
  avgCost?: number | string | null;
  currency?: string | null;
};

export type PricingRefreshHint = {
  /**
   * Listing ticker to fetch for a stock key. Equals the key symbol for a
   * listing key, null for a book-symbol key. Never another household's ticker.
   */
  pricingTicker: string | null;
  /** Allowlist id for a shared coin key (never a user's id). */
  coingeckoId: string | null;
  name: string | null;
  /** Native avg cost + currency of the first positive cost seen for the key. */
  avgCostNative: number | null;
  avgCostCurrency: string | null;
};

/** A coin priced from a household's own id: never a shared row. */
export type HouseholdCoinRequest = {
  userId: string | null;
  symbol: string;
  coingeckoId: string;
};

export type PricingRefreshPlan = {
  keys: PricingRefreshKey[];
  hintsByKey: Map<string, PricingRefreshHint>;
  /** Coin holdings with no verified id: never quoted (symbol list for logs). */
  unavailableSymbols: string[];
  /** Household-scoped coins (user id not on the allowlist). */
  householdCoins: HouseholdCoinRequest[];
};

/**
 * Shared stock key for a holding: the listing ticker when the household set a
 * listing that differs from the book symbol, else the book symbol. The row is
 * then fetched for exactly that ticker, so its content depends on the key
 * alone, not on which household asked first.
 */
export function sharedStockKeySymbol(input: {
  symbol: string;
  pricingTicker?: string | null;
}): { keySymbol: string; isListingKey: boolean } {
  const symbol = input.symbol.trim();
  const ticker = input.pricingTicker?.trim() ?? "";
  if (ticker && ticker.toUpperCase() !== symbol.toUpperCase()) {
    return { keySymbol: ticker, isListingKey: true };
  }
  return { keySymbol: symbol, isListingKey: false };
}

/** Identity of a shared stock key fetch: a pure function of the key symbol. */
export type SharedStockFetchIdentity = {
  pricingTicker: string | null;
  wkn: string | null;
  isin: string | null;
};

/**
 * Router input for the shared fetch of a stock key (S0 F2 + L-1): derived
 * from the key symbol alone. No household row (name, ISIN, typed ticker) and
 * no row order can steer it.
 *
 * - venue / suffix listing (`60D.F`, `XETR:SAP`): fetched as that listing;
 * - WKN / ISIN key (`A2QL4H`): passed as listing + identifier, so the router's
 *   server catalog (`knownPricingTickerForWkn`) and identifier search run;
 * - bare symbol or name (`AAPL`, `TOI`): no explicit ticker, so the router's
 *   symbol path runs the server catalog pin (eu/etf `TOI` → `60D.F`) and sync
 *   resolution, exactly as a book-only key did before the fix.
 */
export function sharedStockFetchIdentity(
  keySymbol: string,
): SharedStockFetchIdentity {
  const symbol = keySymbol.trim();
  const none = { pricingTicker: null, wkn: null, isin: null };
  if (!symbol) return none;
  const venueQualified = symbol.includes(":") || isYahooEuSuffix(symbol);
  if (venueQualified && isConcretePricingListing(symbol)) {
    return { ...none, pricingTicker: symbol };
  }
  const local = tickerLocalSymbol(symbol);
  const kind = classifyIdentifier(local || symbol);
  if (kind === "wkn") return { ...none, pricingTicker: symbol, wkn: local };
  if (kind === "isin") return { ...none, pricingTicker: symbol, isin: local };
  return none;
}

/** Listing part of {@link sharedStockFetchIdentity} (plan hint). */
export function sharedStockFetchTicker(keySymbol: string): string | null {
  return sharedStockFetchIdentity(keySymbol).pricingTicker;
}

function positiveNumber(value: number | string | null | undefined) {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Build the refresh keys and per-key hints from holding rows. Used by both the
 * manual refresh and the scheduled refresh, so the scheduled path sends the
 * same name / cost / CoinGecko hints as the manual one.
 *
 * - stock route → `${keySymbol}:${assetClass}` on the stock path (never
 *   CoinGecko), keySymbol = listing ticker when set, else the book symbol
 * - shared coin → `${symbol}:bitcoin` on CoinGecko with the allowlist id
 * - household coin (user id) → no shared key; listed in `householdCoins`
 * - coin without an id → no key (no quote at all)
 *
 * Hints never carry one household's free text into another's row: the name
 * and avg cost are informational only and are not used for shared writes.
 */
export function buildPricingRefreshPlan(
  rows: readonly PricingHintRow[],
): PricingRefreshPlan {
  const keys = new Map<string, PricingRefreshKey>();
  const hintsByKey = new Map<string, PricingRefreshHint>();
  const unavailable = new Set<string>();
  const householdCoins = new Map<string, HouseholdCoinRequest>();

  for (const row of rows) {
    const assetClass = String(row.assetClass ?? "").trim();
    if (assetClass === "cash") continue;
    const route = resolveHoldingPricingRoute(row);
    if (route.kind === "coin_unavailable") {
      unavailable.add(row.symbol);
      continue;
    }
    if (route.kind === "coin" && route.scope === "household") {
      const userId = row.userId?.trim() || null;
      householdCoins.set(`${userId ?? ""}:${row.symbol}:${route.coingeckoId}`, {
        userId,
        symbol: row.symbol,
        coingeckoId: route.coingeckoId,
      });
      continue;
    }
    if (route.kind === "xbt_live") {
      const key = {
        symbol: xbtForkBookSymbol(row.symbol) ?? XBT_FORK_BOOK_SYMBOL,
        assetClass: COIN_PRICE_ASSET_CLASS,
      };
      const id = `${key.symbol}:${key.assetClass}`;
      if (!keys.has(id)) keys.set(id, key);
      continue;
    }
    const keyClass =
      route.kind === "coin" ? COIN_PRICE_ASSET_CLASS : assetClass;
    if (route.kind === "stock" && !isStockQuoteAssetClass(keyClass)) continue;
    const stockKey =
      route.kind === "stock"
        ? sharedStockKeySymbol({
            symbol: row.symbol,
            pricingTicker: row.pricingTicker,
          })
        : null;
    const key = {
      symbol: stockKey ? stockKey.keySymbol : row.symbol,
      assetClass: keyClass,
    };
    const id = `${key.symbol}:${key.assetClass}`;
    if (!keys.has(id)) keys.set(id, key);

    const hint = hintsByKey.get(id) ?? {
      pricingTicker: null,
      coingeckoId: null,
      name: null,
      avgCostNative: null,
      avgCostCurrency: null,
    };
    if (route.kind === "coin") {
      // Shared scope: the id is the allowlist id for this symbol.
      hint.coingeckoId = route.coingeckoId;
    }
    if (stockKey) {
      // Derived from the key alone (not "last row wins"): every household
      // that maps to this key produces the same fetch.
      hint.pricingTicker = sharedStockFetchTicker(key.symbol);
    }
    if (!hint.name) {
      hint.name = row.instrumentName?.trim() || row.name?.trim() || null;
    }
    const cost = positiveNumber(row.avgCost);
    if (cost != null && hint.avgCostNative == null) {
      hint.avgCostNative = cost;
      hint.avgCostCurrency =
        String(row.currency ?? "")
          .trim()
          .toUpperCase() || null;
    }
    hintsByKey.set(id, hint);
  }

  return {
    keys: [...keys.values()],
    hintsByKey,
    unavailableSymbols: [...unavailable].sort(),
    householdCoins: [...householdCoins.values()],
  };
}

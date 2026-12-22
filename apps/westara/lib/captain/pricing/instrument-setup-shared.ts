import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import {
  BITCOIN_ASSET_CLASS,
  resolveDefaultAssetClassForSymbol,
} from "@/lib/captain/core/asset-class-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import {
  euListingLocalSymbol,
  hasDecisiveEuListingShape,
  isValidEuPricingTicker,
  isWknOrIsinListingTicker,
  normalizeEuPricingTicker,
} from "@/lib/captain/pricing/instrument-eu-ticker-shared";
import {
  normalizeInstrumentSymbol,
  normalizePricingTicker,
  parseOptionalIsin,
  parseOptionalWkn,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-identity-shared";
import {
  classifyIdentifier,
  isYahooEuSuffix,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  knownIsinForSymbol,
  knownIsinForWkn,
  knownPricingTickerForWkn,
  knownWknForSymbol,
} from "@/lib/captain/pricing/wkn-ticker-shared";
import {
  isXbtForkSymbol,
  XBT_FORK_BOOK_SYMBOL,
} from "@/lib/captain/pricing/xbt-live-shared";

export type InstrumentSetupValues = {
  assetClass: AssetClass;
  pricingTicker: string;
  isin: string;
  wkn: string;
  coingeckoId: string;
};

export function userInstrumentToSetupValues(
  instrument: UserInstrumentRow,
): InstrumentSetupValues {
  return {
    assetClass: instrument.assetClass,
    pricingTicker: instrument.pricingTicker,
    isin: instrument.isin ?? "",
    wkn: instrument.wkn ?? "",
    coingeckoId: instrument.coingeckoId ?? "",
  };
}

/** Force CoinGecko BTC defaults when the logbook symbol is BTC/XBT/BITCOIN. */
export function coerceBitcoinInstrumentSetup(
  displaySymbol: string,
  values: InstrumentSetupValues,
): InstrumentSetupValues {
  if (!isBtcSymbol(displaySymbol)) return values;
  return {
    assetClass: BITCOIN_ASSET_CLASS,
    pricingTicker: "BTC",
    isin: "",
    wkn: "",
    coingeckoId: values.coingeckoId.trim().toLowerCase(),
  };
}

/** Merge stored instrument fields with symbol-derived WKN/ISIN defaults for feed setup. */
export function userInstrumentToFeedSetupValues(
  instrument: UserInstrumentRow,
): InstrumentSetupValues {
  if (isBtcSymbol(instrument.symbol)) {
    return coerceBitcoinInstrumentSetup(
      instrument.symbol,
      defaultInstrumentSetupValues(instrument.symbol),
    );
  }

  const stored = userInstrumentToSetupValues(instrument);
  const defaults = defaultInstrumentSetupValues(
    instrument.symbol,
    instrument.assetClass === "cash" ? "bank_cash" : undefined,
  );
  const pricingTicker =
    stored.pricingTicker && !isWknOrIsinListingTicker(stored.pricingTicker)
      ? normalizeEuPricingTicker(stored.pricingTicker)
      : defaults.pricingTicker;
  return coerceBitcoinInstrumentSetup(instrument.symbol, {
    assetClass: stored.assetClass,
    pricingTicker,
    isin: stored.isin || defaults.isin,
    wkn: stored.wkn || defaults.wkn,
    coingeckoId: stored.coingeckoId || defaults.coingeckoId,
  });
}

export function pricingTickerHint(assetClass: AssetClass): string {
  switch (assetClass) {
    case "bitcoin":
      return "Bitcoin quotes via CoinGecko in EUR. Use Symbol BTC — no extra setup.";
    case "eu_equity":
      return "Price listing — often differs from your Symbol. Search by company name, ISIN, or WKN first.";
    case "etf":
      return "ETF price listing, e.g. SPY (US) or XETR:VWCE (Xetra).";
    case "us_equity":
      return "US price listing sent to market data, e.g. AAPL, MSTR.";
    case "cash":
      return "Cash positions use amount, not market quotes.";
    default:
      return "Price listing sent to your market data provider.";
  }
}

/** Example tickers shown under the market-ticker field (per asset class). */
export function pricingTickerExamples(assetClass: AssetClass): string[] {
  switch (assetClass) {
    case "bitcoin":
      return ["BTC"];
    case "eu_equity":
      return ["XETR:SAP", "SAP.DE", "XPAR:CS"];
    case "etf":
      return ["SPY", "XETR:VWCE", "VWCE.DE"];
    case "us_equity":
      return ["AAPL", "MSTR", "NVDA"];
    default:
      return [];
  }
}

export function normalizeInstrumentSetupValues(
  values: InstrumentSetupValues,
  displaySymbol?: string,
): InstrumentSetupValues {
  const normalized = {
    assetClass: values.assetClass,
    pricingTicker: normalizePricingTicker(values.pricingTicker),
    isin: parseOptionalIsin(values.isin) ?? "",
    wkn: parseOptionalWkn(values.wkn) ?? "",
    coingeckoId: values.coingeckoId.trim().toLowerCase(),
  };
  return displaySymbol
    ? coerceBitcoinInstrumentSetup(displaySymbol, normalized)
    : normalized;
}

export function hasInstrumentFeedChanged(
  initial: InstrumentSetupValues,
  current: InstrumentSetupValues,
): boolean {
  const a = normalizeInstrumentSetupValues(initial);
  const b = normalizeInstrumentSetupValues(current);
  return (
    a.assetClass !== b.assetClass ||
    a.pricingTicker !== b.pricingTicker ||
    a.isin !== b.isin ||
    a.wkn !== b.wkn ||
    a.coingeckoId !== b.coingeckoId
  );
}

/** WKN/ISIN usable for quote resolution (fields or logbook symbol). */
export function effectiveInstrumentWkn(
  displaySymbol: string,
  values: InstrumentSetupValues,
): string {
  const fromField = parseOptionalWkn(values.wkn);
  if (fromField) return fromField;
  const symbol = normalizeInstrumentSymbol(displaySymbol);
  return classifyIdentifier(symbol) === "wkn" ? symbol : "";
}

export function effectiveInstrumentIsin(
  displaySymbol: string,
  values: InstrumentSetupValues,
): string {
  const fromField = parseOptionalIsin(values.isin);
  if (fromField) return fromField;
  const symbol = normalizeInstrumentSymbol(displaySymbol);
  return classifyIdentifier(symbol) === "isin" ? symbol : "";
}

export function canResolveInstrumentQuote(
  displaySymbol: string,
  values: InstrumentSetupValues,
): boolean {
  if (normalizePricingTicker(values.pricingTicker)) return true;
  return Boolean(
    effectiveInstrumentWkn(displaySymbol, values) ||
      effectiveInstrumentIsin(displaySymbol, values),
  );
}

/**
 * Structured validation for Price listing setup (locale-neutral).
 * UI maps codes via instrumentSetup i18n; EN fallback via formatInstrumentSetupInlineErrorEn.
 */
export type InstrumentSetupInlineIssue =
  | { code: "symbol_required" }
  | { code: "cash_no_feed" }
  | { code: "wkn_needs_search"; symbol: string }
  | { code: "price_listing_required" }
  | { code: "wkn_isin_not_listing"; local: string }
  | { code: "eu_venue_format" }
  | { code: "invalid_isin" }
  | { code: "invalid_wkn" };

export function resolveInstrumentSetupInlineIssue(
  values: InstrumentSetupValues,
  displaySymbol?: string,
): InstrumentSetupInlineIssue | null {
  const symbolLabel = displaySymbol ?? "";
  if (displaySymbol !== undefined) {
    const symbol = normalizeInstrumentSymbol(displaySymbol);
    if (!symbol) return { code: "symbol_required" };
  }

  // Format checks always run when the optional ID fields are non-empty —
  // including BTC/cash paths where Price listing is not required.
  if (values.isin.trim() && !parseOptionalIsin(values.isin)) {
    return { code: "invalid_isin" };
  }
  if (values.wkn.trim() && !parseOptionalWkn(values.wkn)) {
    return { code: "invalid_wkn" };
  }

  if (displaySymbol !== undefined) {
    const symbol = normalizeInstrumentSymbol(displaySymbol);
    if (isBtcSymbol(symbol)) return null;
  }

  if (values.assetClass === "cash" || values.assetClass === "other") {
    return { code: "cash_no_feed" };
  }

  const pricingTicker = normalizePricingTicker(values.pricingTicker);
  const displayKind =
    displaySymbol !== undefined
      ? classifyIdentifier(normalizeInstrumentSymbol(displaySymbol))
      : null;

  if (!pricingTicker) {
    if (canResolveInstrumentQuote(symbolLabel, values)) {
      return null;
    }
    if (displayKind === "wkn" && displaySymbol) {
      return {
        code: "wkn_needs_search",
        symbol: displaySymbol.trim().toUpperCase(),
      };
    }
    return { code: "price_listing_required" };
  }

  if (values.assetClass === "eu_equity") {
    if (isWknOrIsinListingTicker(pricingTicker)) {
      return {
        code: "wkn_isin_not_listing",
        local: euListingLocalSymbol(pricingTicker),
      };
    }
    if (!isValidEuPricingTicker(pricingTicker)) {
      const kind = classifyIdentifier(pricingTicker);
      if (kind === "isin" || kind === "wkn" || kind === "name") {
        return null;
      }
      return { code: "eu_venue_format" };
    }
  }

  return null;
}

/** English fallback for API/toasts when no locale map is available. */
export function formatInstrumentSetupInlineErrorEn(
  issue: InstrumentSetupInlineIssue,
): string {
  switch (issue.code) {
    case "symbol_required":
      return "Enter a valid Symbol.";
    case "cash_no_feed":
      return "Cash and other instruments do not need a Price listing.";
    case "wkn_needs_search":
      return `${issue.symbol} is a German WKN — search by company name for a Price listing, then test the quote.`;
    case "price_listing_required":
      return "Enter the Price listing your feed expects (exchange code).";
    case "wkn_isin_not_listing":
      return `${issue.local} is a WKN/ISIN, not a Price listing — search listings or enter the exchange code.`;
    case "eu_venue_format":
      return "EU price listings need a venue prefix (XETR:SAP) or Yahoo suffix (SAP.DE).";
    case "invalid_isin":
      return "Enter a valid 12-character ISIN (e.g. DE0007164600).";
    case "invalid_wkn":
      return "Enter a valid 6-character WKN (e.g. 716460).";
  }
}

/** Inline validation for setup fields (before test/save). EN string for callers that need text. */
export function getInstrumentSetupInlineError(
  values: InstrumentSetupValues,
  displaySymbol?: string,
): string | null {
  const issue = resolveInstrumentSetupInlineIssue(values, displaySymbol);
  return issue ? formatInstrumentSetupInlineErrorEn(issue) : null;
}

export function defaultPricingTicker(
  displaySymbol: string,
  assetClass: AssetClass,
): string {
  const base = normalizeInstrumentSymbol(displayCfdBookSymbol(displaySymbol));
  if (!base) return "";
  const kind = classifyIdentifier(base);
  if (kind === "wkn" || kind === "isin") return "";
  if (
    assetClass === "eu_equity" &&
    !base.includes(":") &&
    !isYahooEuSuffix(base)
  ) {
    return `XETR:${base}`;
  }
  return base;
}

/**
 * Derive listing market (asset_class) from a Price listing / search pick.
 *
 * Decisive signals (in order):
 * 1) Bitcoin display symbol / current bitcoin
 * 2) Explicit search `isEuHint`
 * 3) EU shape on the ticker (`XETR:`, `.DE`, …)
 * 4) Otherwise keep current equity/ETF class (bare `SAP` does not flip EU→US)
 * 5) Default US when current is unknown
 *
 * Never invents cash/other. Preserves ETF when already ETF.
 */
export function inferAssetClassFromPricingTicker(
  pricingTicker: string,
  options?: {
    current?: AssetClass;
    displaySymbol?: string;
    /** Explicit EU/US hint from listing search (`isEu`). */
    isEuHint?: boolean;
  },
): AssetClass {
  const current = options?.current;
  if (current === "cash" || current === "other") return current;

  const display = options?.displaySymbol?.trim() ?? "";
  if (display && isBtcSymbol(display)) return "bitcoin";
  if (current === "bitcoin") return "bitcoin";

  const keepEtfOr = (cls: "eu_equity" | "us_equity"): AssetClass =>
    current === "etf" ? "etf" : cls;

  // Search result is authoritative when provided (even for bare codes).
  if (options?.isEuHint === true) return keepEtfOr("eu_equity");
  if (options?.isEuHint === false) return keepEtfOr("us_equity");

  const ticker = normalizePricingTicker(pricingTicker);
  if (!ticker) {
    if (
      current === "eu_equity" ||
      current === "us_equity" ||
      current === "etf"
    ) {
      return current;
    }
    return "us_equity";
  }

  if (hasDecisiveEuListingShape(ticker)) {
    return keepEtfOr("eu_equity");
  }

  // Bare ticker (AAPL, SAP, …): no venue signal — do not reclassify existing market.
  if (current === "eu_equity" || current === "us_equity" || current === "etf") {
    return current;
  }

  return "us_equity";
}

/**
 * Apply Price listing → re-derive listing market when the ticker is set.
 * Used on search pick and listing edit — **not** on save (form state is source of truth).
 */
export function withInferredListingMarket(
  values: InstrumentSetupValues,
  options?: { displaySymbol?: string; isEuHint?: boolean },
): InstrumentSetupValues {
  if (!values.pricingTicker.trim() && options?.isEuHint === undefined) {
    return values;
  }
  const assetClass = inferAssetClassFromPricingTicker(values.pricingTicker, {
    current: values.assetClass,
    displaySymbol: options?.displaySymbol,
    isEuHint: options?.isEuHint,
  });
  if (assetClass === values.assetClass) return values;
  return { ...values, assetClass };
}

export type InstrumentSetupPatchOptions = {
  /** Skip re-infer while typing; call blur/commit path later. */
  skipMarketInfer?: boolean;
  displaySymbol: string;
  isEuHint?: boolean;
};

/**
 * Merge optional ISIN/WKN from a listing pick or external fill.
 * Empty / whitespace never overwrites an existing non-empty field
 * (Price listing changes must not wipe Security IDs).
 */
export function mergeInstrumentSetupIdentifier(
  incoming: string | null | undefined,
  current: string,
): string {
  const next = incoming?.trim().toUpperCase() ?? "";
  if (next) return next;
  return current.trim().toUpperCase();
}

/**
 * Pure apply of a partial setup patch + optional listing-market inference.
 * Keeps panel orchestrators thin and unit-testable.
 *
 * Price listing / asset-class-only patches never clear isin/wkn — even if the
 * patch object accidentally includes empty strings for those keys.
 */
export function applyInstrumentSetupPatch(
  values: InstrumentSetupValues,
  patch: Partial<InstrumentSetupValues>,
  options: InstrumentSetupPatchOptions,
): InstrumentSetupValues {
  const pricingOnly =
    patch.pricingTicker !== undefined &&
    patch.isin === undefined &&
    patch.wkn === undefined;

  let next: InstrumentSetupValues = { ...values, ...patch };

  if (pricingOnly) {
    // Explicit restore — never inherit empty isin/wkn from a bad spread.
    next = { ...next, isin: values.isin, wkn: values.wkn };
  } else if (patch.isin !== undefined || patch.wkn !== undefined) {
    // Allow intentional ID edits; empty string means clear that field.
    next = {
      ...next,
      isin:
        patch.isin !== undefined
          ? patch.isin.trim().toUpperCase()
          : values.isin,
      wkn:
        patch.wkn !== undefined ? patch.wkn.trim().toUpperCase() : values.wkn,
    };
  }

  const shouldInfer =
    !options.skipMarketInfer &&
    patch.pricingTicker !== undefined &&
    patch.assetClass === undefined;
  if (shouldInfer) {
    next = withInferredListingMarket(next, {
      displaySymbol: options.displaySymbol,
      isEuHint: options.isEuHint,
    });
  }
  return next;
}

export type ListingSearchPickInput = {
  pricingTicker: string;
  symbol: string;
  isEu: boolean;
};

/**
 * Apply a listing search pick: set Price listing + inferred market + optional IDs.
 * Never blanks existing ISIN/WKN when the pick/context has no identifiers.
 */
export function applyListingSearchPick(
  values: InstrumentSetupValues,
  result: ListingSearchPickInput,
  options: {
    displaySymbol: string;
    isin?: string;
    wkn?: string;
  },
): InstrumentSetupValues {
  const raw = (result.pricingTicker || result.symbol).trim();
  const assetClass = inferAssetClassFromPricingTicker(raw, {
    current: values.assetClass,
    displaySymbol: options.displaySymbol,
    isEuHint: result.isEu,
  });
  const normalized =
    assetClass === "eu_equity" || assetClass === "etf"
      ? normalizeEuPricingTicker(raw)
      : normalizePricingTicker(raw);
  return {
    ...values,
    assetClass,
    pricingTicker: normalized,
    isin: mergeInstrumentSetupIdentifier(options.isin, values.isin),
    wkn: mergeInstrumentSetupIdentifier(options.wkn, values.wkn),
  };
}

/**
 * Build API payload from form state (no re-infer — UI already applied market rules).
 */
export function buildInstrumentPayload(
  values: InstrumentSetupValues,
  quoteVerified: boolean,
) {
  const pricingTicker =
    values.assetClass === "eu_equity" || values.assetClass === "etf"
      ? normalizeEuPricingTicker(values.pricingTicker)
      : values.pricingTicker.trim();
  return {
    assetClass: values.assetClass,
    pricingTicker,
    isin: values.isin.trim() || null,
    wkn: values.wkn.trim() || null,
    coingeckoId: values.coingeckoId.trim() || null,
    verifyQuote: quoteVerified,
  };
}

export function defaultInstrumentSetupValues(
  displaySymbol: string,
  accountType?: string | null,
): InstrumentSetupValues {
  const symbol = normalizeInstrumentSymbol(displaySymbol);
  const kind = classifyIdentifier(symbol);
  const wknFromSymbol = kind === "wkn" ? symbol : "";
  const wkn = wknFromSymbol || (knownWknForSymbol(symbol) ?? "");
  const catalogListing = knownPricingTickerForWkn(wknFromSymbol);
  const assetClass =
    isBtcSymbol(symbol) || isXbtForkSymbol(symbol)
      ? BITCOIN_ASSET_CLASS
      : kind === "wkn" || kind === "isin"
        ? "eu_equity"
        : resolveDefaultAssetClassForSymbol(symbol, accountType);
  return {
    assetClass,
    pricingTicker: isBtcSymbol(symbol)
      ? "BTC"
      : isXbtForkSymbol(symbol)
        ? XBT_FORK_BOOK_SYMBOL
        : (catalogListing ?? defaultPricingTicker(symbol, assetClass)),
    isin:
      kind === "isin"
        ? symbol
        : (knownIsinForWkn(wkn) ?? knownIsinForSymbol(symbol) ?? ""),
    wkn,
    coingeckoId: "",
  };
}

export function validateInstrumentSetup(
  displaySymbol: string,
  values: InstrumentSetupValues,
): { ok: true } | { ok: false; message: string } {
  const error = getInstrumentSetupInlineError(values, displaySymbol);
  if (error) return { ok: false, message: error };
  return { ok: true };
}

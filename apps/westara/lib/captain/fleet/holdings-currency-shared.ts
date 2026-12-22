/**
 * Pure helpers: resolve holding book currency from logbook lots + listing.
 *
 * Dual-listed US names priced on Xetra (EUR) must not keep a sticky USD badge
 * when open lots are booked in EUR.
 *
 * @see docs/currency-model-contract.md#3-holding-instrument-currency
 */
import {
  defaultCurrencyForAssetClass,
  normalizeCurrencyCode,
} from "@/lib/captain/fx/fx-shared";
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
import {
  ledgerEventSortKey,
  normalizeLedgerEventsForReplay,
  parseStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";
import type { LedgerPositionEvent } from "@/lib/captain/ledger/types";
import { detectMarket } from "@/lib/captain/pricing/pricing-ticker-shared";
import { transactionQuantityDelta } from "@/lib/captain/reports/logbook-shared";

export type HoldingCurrencyEvent = {
  transactionType: string;
  quantity: number;
  /** Trade / instrument currency on the logbook row. */
  currency?: string | null;
  transactionDate: string;
  createdAt?: Date | string;
  notes?: string | null;
};

type CurrencyLot = {
  currency: string;
  quantity: number;
};

function normalizeIsoCurrency(code: string | null | undefined): string | null {
  if (code == null) return null;
  const c = normalizeCurrencyCode(code);
  if (!/^[A-Z]{3}$/.test(c) || c === "BTC") return null;
  return c;
}

/** Equity / ETF books can dual-list; cash and bitcoin never use exchange listing FX. */
export function isEquityLikeAssetClass(assetClass: string): boolean {
  return (
    assetClass === "us_equity" ||
    assetClass === "eu_equity" ||
    assetClass === "etf"
  );
}

/**
 * Listing-side currency hint from Price listing / asset class.
 * EU venue or Yahoo EU suffix → EUR; US market without venue → USD.
 * Cash / bitcoin / other → null (never invent USD from empty ticker).
 */
export function listingCurrencyHint(
  pricingTicker: string | null | undefined,
  assetClass?: string | null,
): string | null {
  const ac = (assetClass ?? "").trim();
  if (ac === "cash" || ac === "bitcoin" || ac === "other") {
    return null;
  }
  if (ac && !isEquityLikeAssetClass(ac)) {
    return null;
  }

  const ticker = pricingTicker?.trim() || "";
  // Bare empty ticker + us_equity would otherwise force USD via detectMarket —
  // only trust listing when a real pricing ticker is set, or asset class is EU.
  if (!ticker) {
    if (ac === "eu_equity") return "EUR";
    return null;
  }

  const market = detectMarket(ticker, ac || undefined);
  if (market === "EU") return "EUR";
  if (market === "US") return "USD";
  return null;
}

/**
 * Quantity-weighted trade currency of remaining open lots after chronological
 * FIFO-style replay (opening_balance replaces; stock_split scales lots).
 * Transfer in/out pairs that are stock splits are collapsed via
 * `normalizeLedgerEventsForReplay` so qty/currency stay aligned with Fleet.
 * Returns null when no open qty remains or currencies are unknown.
 */
export function openLotTradeCurrency(
  events: HoldingCurrencyEvent[],
): string | null {
  if (!events.length) return null;

  // Currency queue keyed like ledger sort keys (FIFO take for duplicate keys).
  const ccyQueues = new Map<string, string[]>();
  const ledgerEvents: LedgerPositionEvent[] = events.map((e) => {
    const ledger: LedgerPositionEvent = {
      transactionType: e.transactionType,
      quantity: e.quantity,
      price: null,
      amountEur: 0,
      transactionDate: e.transactionDate,
      createdAt: e.createdAt,
      notes: e.notes,
    };
    const ccy = normalizeIsoCurrency(e.currency);
    if (ccy) {
      const key = ledgerEventSortKey(ledger);
      const q = ccyQueues.get(key) ?? [];
      q.push(ccy);
      ccyQueues.set(key, q);
    }
    return ledger;
  });

  const sorted = normalizeLedgerEventsForReplay(ledgerEvents);

  const takeCurrency = (event: LedgerPositionEvent): string | null => {
    if (event.transactionType === "stock_split") return null;
    const key = ledgerEventSortKey(event);
    const q = ccyQueues.get(key);
    if (!q?.length) return null;
    return q.shift() ?? null;
  };

  let lots: CurrencyLot[] = [];

  for (const event of sorted) {
    const ccy = takeCurrency(event);

    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio && ratio.fromQty > 0) {
        const factor = ratio.toQty / ratio.fromQty;
        lots = lots.map((lot) => ({
          ...lot,
          quantity: lot.quantity * factor,
        }));
      }
      continue;
    }

    if (event.transactionType === "opening_balance") {
      const absQty = Math.abs(event.quantity);
      if (!Number.isFinite(absQty) || absQty <= POSITION_QTY_EPSILON) {
        lots = [];
        continue;
      }
      lots = ccy ? [{ currency: ccy, quantity: absQty }] : [];
      continue;
    }

    const absQty = Math.abs(event.quantity);
    if (!Number.isFinite(absQty) || absQty <= POSITION_QTY_EPSILON) continue;

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;

    if (delta > 0) {
      if (ccy) {
        lots.push({ currency: ccy, quantity: absQty });
      }
      continue;
    }

    // Decrease: consume FIFO lots.
    let remaining = absQty;
    const next: CurrencyLot[] = [];
    for (const lot of lots) {
      if (remaining <= POSITION_QTY_EPSILON) {
        next.push(lot);
        continue;
      }
      if (lot.quantity <= remaining + POSITION_QTY_EPSILON) {
        remaining -= lot.quantity;
        continue;
      }
      next.push({
        currency: lot.currency,
        quantity: lot.quantity - remaining,
      });
      remaining = 0;
    }
    lots = next;
  }

  if (!lots.length) return null;

  const totals = new Map<string, number>();
  for (const lot of lots) {
    totals.set(lot.currency, (totals.get(lot.currency) ?? 0) + lot.quantity);
  }

  let best: string | null = null;
  let bestQty = 0;
  for (const [currency, qty] of totals) {
    if (qty > bestQty + POSITION_QTY_EPSILON) {
      best = currency;
      bestQty = qty;
    }
  }
  return best;
}

export type ResolveHoldingCurrencyInput = {
  /** Explicit import / metadata override. */
  metadataCurrency?: string | null;
  /** Chronological (or unsorted) position-relevant logbook rows. */
  events?: HoldingCurrencyEvent[];
  /** Price listing (e.g. MSF.DE, XETR:MSF). */
  pricingTicker?: string | null;
  assetClass: string;
  existingCurrency?: string | null;
  accountNativeCurrency?: string | null;
};

/**
 * Holding instrument currency (avg cost / native mark book).
 *
 * Priority:
 * 1. Explicit metadata
 * 2. Open-lot trade currency from logbook
 * 3. Listing hint when open lots are silent (equity/ETF only)
 * 4. Existing when it is not a sticky asset-class default disagreeing with listing
 * 5. Asset-class default
 *
 * Cash / bitcoin never take listing currency — account / lot currency only.
 */
export function resolveHoldingCurrency(
  input: ResolveHoldingCurrencyInput,
): string {
  const fromMeta = normalizeIsoCurrency(input.metadataCurrency);
  if (fromMeta) return fromMeta;

  const fromLots = openLotTradeCurrency(input.events ?? []);
  if (fromLots) return fromLots;

  const equityLike = isEquityLikeAssetClass(input.assetClass);
  const fromListing = equityLike
    ? listingCurrencyHint(input.pricingTicker, input.assetClass)
    : null;
  const existing = normalizeIsoCurrency(input.existingCurrency);
  const assetDefault = defaultCurrencyForAssetClass(
    input.assetClass,
    input.accountNativeCurrency ?? undefined,
  );

  // Dual listing: EU/US price listing overrides sticky *asset-class default*
  // only (e.g. us_equity→USD with Xetra feed). Preserve intentional CAD/GBP books.
  if (
    fromListing &&
    existing &&
    existing !== fromListing &&
    existing === assetDefault
  ) {
    return fromListing;
  }

  if (fromListing && !existing) {
    return fromListing;
  }

  if (existing) return existing;

  if (fromListing) return fromListing;

  return assetDefault;
}

export type HoldingCurrencyHealCandidateInput = {
  currency: string | null | undefined;
  assetClass: string;
  pricingTicker?: string | null;
  accountNativeCurrency?: string | null;
};

/**
 * Cheap pre-filter for server heal.
 *
 * - Never cash / bitcoin (listing must not invent USD; lots always win via rebuild).
 * - Equity/ETF: check when listing disagrees with book, or book is USD (German
 *   dual-list risk even on bare US tickers).
 * - Skip healthy EUR books already aligned with EU listing.
 */
export function shouldCheckHoldingCurrencyHeal(
  input: HoldingCurrencyHealCandidateInput,
): boolean {
  const ac = (input.assetClass ?? "").trim();
  if (ac === "cash" || ac === "bitcoin" || ac === "other") {
    return false;
  }
  if (!isEquityLikeAssetClass(ac)) {
    return false;
  }

  const current =
    normalizeIsoCurrency(input.currency) ??
    defaultCurrencyForAssetClass(ac, input.accountNativeCurrency ?? undefined);
  const listing = listingCurrencyHint(input.pricingTicker, ac);

  if (listing != null && listing !== current) return true;

  // USD books on equity/ETF: always re-check lots (Xetra dual list or EUR bank).
  if (current === "USD") return true;

  return false;
}

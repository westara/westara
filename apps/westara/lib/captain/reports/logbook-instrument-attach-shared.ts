/**
 * Pure rules for when a logbook trade save should attach an instrument payload,
 * and how client save bodies are assembled (testable without React).
 */

import type { TransactionType } from "@/lib/captain/core/types";
import {
  buildInstrumentPayload,
  defaultInstrumentSetupValues,
  type InstrumentSetupInlineIssue,
  type InstrumentSetupValues,
  normalizeInstrumentSymbol,
  normalizePricingTicker,
  pricingTickersEquivalent,
  resolveInstrumentSetupInlineIssue,
  type UserInstrumentRow,
  userInstrumentToFeedSetupValues,
} from "@/lib/captain/pricing/instrument-shared";
import {
  knownIsinForWkn,
  knownPricingTickerForWkn,
} from "@/lib/captain/pricing/wkn-ticker-shared";
import { shouldShowLogbookInstrumentFeed } from "@/lib/captain/reports/logbook-form-shared";

export type ShouldAttachInstrumentPayloadInput = {
  showFeedUi: boolean;
  storedInstrument: UserInstrumentRow | null | undefined;
  normalizedSymbol: string;
  isCreate: boolean;
  /** Prior row symbol when editing; null on create. */
  originalSymbol: string | null;
  instrumentSetup: InstrumentSetupValues;
  accountType: string | null | undefined;
};

/** True when draft setup differs from silent defaults for this symbol/account. */
export function instrumentSetupDiffersFromDefaults(
  setup: InstrumentSetupValues,
  displaySymbol: string,
  accountType: string | null | undefined,
): boolean {
  const defaults = defaultInstrumentSetupValues(displaySymbol, accountType);
  return (
    setup.isin.trim() !== defaults.isin.trim() ||
    setup.wkn.trim() !== defaults.wkn.trim() ||
    normalizePricingTicker(setup.pricingTicker) !==
      normalizePricingTicker(defaults.pricingTicker) ||
    setup.assetClass !== defaults.assetClass ||
    setup.coingeckoId.trim() !== defaults.coingeckoId.trim()
  );
}

/** Seed draft IDs from a stored instrument, else symbol/catalog defaults. */
export function initialLogbookInstrumentSetup(
  symbol: string,
  accountType: string | null | undefined,
  stored: UserInstrumentRow | null | undefined,
): InstrumentSetupValues {
  if (stored) return userInstrumentToFeedSetupValues(stored);
  return defaultInstrumentSetupValues(symbol, accountType);
}

export function findKnownLogbookInstrument(
  known: readonly UserInstrumentRow[],
  symbol: string,
): UserInstrumentRow | null {
  const normalized = normalizeInstrumentSymbol(symbol);
  if (!normalized) return null;
  return (
    known.find((row) => normalizeInstrumentSymbol(row.symbol) === normalized) ??
    null
  );
}

/** Open / account-switch: bind listing + IDs to the instrument for this symbol. */
export function bindLogbookInstrumentForSymbol(
  symbol: string,
  accountType: string | null | undefined,
  known: readonly UserInstrumentRow[],
): LogbookInstrumentAfterSymbolChange {
  const stored = findKnownLogbookInstrument(known, symbol);
  return {
    setup: initialLogbookInstrumentSetup(symbol, accountType, stored),
    boundSymbol: stored?.symbol ?? null,
    boundInstrument: stored,
  };
}

export type LogbookInstrumentAfterSymbolChange = {
  setup: InstrumentSetupValues;
  /** Book ticker of the instrument backing listing / WKN / ISIN, if any. */
  boundSymbol: string | null;
  /** Snapshot so the listing strip stays if the known list drops the row. */
  boundInstrument: UserInstrumentRow | null;
};

export type FollowInstrumentNicknamePlan = "rename" | "clone" | "skip";

/** True when listing is only the book nickname default (not a captain-set feed). */
export function listingLooksLikeSilentNicknameDefault(
  listing: string,
  bookSymbol: string,
  accountType?: string | null,
): boolean {
  const ticker = listing.trim();
  const symbol = normalizeInstrumentSymbol(bookSymbol);
  if (!ticker || !symbol) return false;
  return pricingTickersEquivalent(
    ticker,
    defaultInstrumentSetupValues(symbol, accountType).pricingTicker,
  );
}

export type VerifiedInstrumentSibling = {
  symbol: string;
  pricingTicker: string;
  isin: string | null;
  wkn: string | null;
  quoteVerifiedAt: Date | string | null;
};

/**
 * Copy / create / heal: reuse a verified sibling that shares listing or IDs
 * instead of inserting an unverified row for a remapped nickname.
 */
export function pickVerifiedSiblingInstrumentToFollow(input: {
  targetSymbol: string;
  payloadPricingTicker: string;
  payloadIsin?: string | null;
  payloadWkn?: string | null;
  siblings: readonly VerifiedInstrumentSibling[];
}): VerifiedInstrumentSibling | null {
  const target = normalizeInstrumentSymbol(input.targetSymbol);
  const listing = input.payloadPricingTicker.trim();
  const isin = input.payloadIsin?.trim().toUpperCase() ?? "";
  const wkn = input.payloadWkn?.trim().toUpperCase() ?? "";
  const candidates = input.siblings.filter((row) => {
    if (!row.quoteVerifiedAt) return false;
    if (normalizeInstrumentSymbol(row.symbol) === target) return false;
    if (listing && pricingTickersEquivalent(row.pricingTicker, listing)) {
      return true;
    }
    const rowIsin = (row.isin ?? "").trim().toUpperCase();
    const rowWkn = (row.wkn ?? "").trim().toUpperCase();
    if (isin && rowIsin && rowIsin === isin) return true;
    if (wkn && rowWkn && rowWkn === wkn) return true;
    return false;
  });
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    const aListing =
      listing && pricingTickersEquivalent(a.pricingTicker, listing) ? 1 : 0;
    const bListing =
      listing && pricingTickersEquivalent(b.pricingTicker, listing) ? 1 : 0;
    return bListing - aListing;
  })[0];
}

/**
 * When Ticker-Kurzname remaps, keep the live Price listing on the same
 * instrument (rename if this was the last trade, else clone with verify).
 * Skip when the new book ticker already exists or the captain changed listing.
 */
export function planFollowInstrumentOnNicknameChange(input: {
  oldSymbol: string;
  newSymbol: string;
  oldPricingTicker: string | null | undefined;
  payloadPricingTicker?: string | null;
  newSymbolHasInstrument: boolean;
  remainingTradesOnOldSymbol: number;
  accountType?: string | null;
}): FollowInstrumentNicknamePlan {
  const from = normalizeInstrumentSymbol(input.oldSymbol);
  const to = normalizeInstrumentSymbol(input.newSymbol);
  if (!from || !to || from === to) return "skip";
  if (input.newSymbolHasInstrument) return "skip";
  if (!input.oldPricingTicker?.trim()) return "skip";

  const payloadListing = input.payloadPricingTicker?.trim() ?? "";
  if (payloadListing) {
    const listingUnchanged = pricingTickersEquivalent(
      input.oldPricingTicker,
      payloadListing,
    );
    const silentDefault = listingLooksLikeSilentNicknameDefault(
      payloadListing,
      to,
      input.accountType,
    );
    if (!listingUnchanged && !silentDefault) return "skip";
  }

  return input.remainingTradesOnOldSymbol > 0 ? "clone" : "rename";
}

/**
 * Ticker nickname is a label — do not rematch Price listing / WKN / ISIN
 * on every keystroke. Adopt another instrument only when the captain types
 * a *different existing* book ticker (explicit retarget).
 *
 * Fresh create with no bound instrument still seeds catalog defaults.
 */
export function resolveLogbookInstrumentAfterSymbolChange(input: {
  nextSymbol: string;
  accountType: string | null | undefined;
  knownInstruments: readonly UserInstrumentRow[];
  boundSymbol: string | null;
  boundInstrument?: UserInstrumentRow | null;
  currentSetup: InstrumentSetupValues;
}): LogbookInstrumentAfterSymbolChange {
  const next = normalizeInstrumentSymbol(input.nextSymbol);
  const keptInstrument =
    input.boundInstrument ??
    (input.boundSymbol
      ? findKnownLogbookInstrument(input.knownInstruments, input.boundSymbol)
      : null);
  if (!next) {
    return {
      setup: input.currentSetup,
      boundSymbol: input.boundSymbol,
      boundInstrument: keptInstrument,
    };
  }

  const known = findKnownLogbookInstrument(input.knownInstruments, next);
  const bound = input.boundSymbol
    ? normalizeInstrumentSymbol(input.boundSymbol)
    : "";

  if (known && normalizeInstrumentSymbol(known.symbol) !== bound) {
    return {
      setup: userInstrumentToFeedSetupValues(known),
      boundSymbol: known.symbol,
      boundInstrument: known,
    };
  }

  if (bound || keptInstrument) {
    return {
      setup: input.currentSetup,
      boundSymbol: input.boundSymbol ?? keptInstrument?.symbol ?? null,
      boundInstrument: keptInstrument,
    };
  }

  return {
    setup: defaultInstrumentSetupValues(next, input.accountType),
    boundSymbol: known?.symbol ?? null,
    boundInstrument: known,
  };
}

export function instrumentSetupDiffersFromStored(
  setup: InstrumentSetupValues,
  stored: UserInstrumentRow,
): boolean {
  return (
    setup.isin.trim() !== (stored.isin ?? "").trim() ||
    setup.wkn.trim() !== (stored.wkn ?? "").trim() ||
    normalizePricingTicker(setup.pricingTicker) !==
      normalizePricingTicker(stored.pricingTicker) ||
    setup.assetClass !== stored.assetClass ||
    setup.coingeckoId.trim() !== (stored.coingeckoId ?? "").trim()
  );
}

/**
 * Attach instrument on create, symbol remaps, or explicit draft listing/IDs.
 * Do not force silent defaults on every orphan edit (WKN blocks save).
 * Nickname remaps attach even when the bound instrument still matches the
 * draft — IDs must travel with the new book ticker.
 */
export function shouldAttachInstrumentPayload(
  input: ShouldAttachInstrumentPayloadInput,
): boolean {
  const symbol = normalizeInstrumentSymbol(input.normalizedSymbol);
  if (!input.showFeedUi || !symbol) {
    return false;
  }
  const original = input.originalSymbol
    ? normalizeInstrumentSymbol(input.originalSymbol)
    : "";
  if (original && symbol !== original) return true;
  if (input.storedInstrument) {
    return instrumentSetupDiffersFromStored(
      input.instrumentSetup,
      input.storedInstrument,
    );
  }
  if (input.isCreate) return true;
  const wkn = input.instrumentSetup.wkn.trim();
  if (knownPricingTickerForWkn(wkn) || knownIsinForWkn(wkn)) {
    return true;
  }
  return instrumentSetupDiffersFromDefaults(
    input.instrumentSetup,
    symbol,
    input.accountType,
  );
}

/**
 * Derive attach flag from account/symbol context (UI convenience wrapper).
 */
export function shouldAttachInstrumentForLogbookForm(input: {
  accountType: string | null | undefined;
  symbol: string;
  transactionType: TransactionType | string;
  storedInstrument: UserInstrumentRow | null | undefined;
  isCreate: boolean;
  originalSymbol: string | null;
  instrumentSetup: InstrumentSetupValues;
}): boolean {
  const normalizedSymbol = normalizeInstrumentSymbol(input.symbol);
  const showFeedUi = shouldShowLogbookInstrumentFeed(
    input.accountType,
    normalizedSymbol,
    input.transactionType,
  );
  return shouldAttachInstrumentPayload({
    showFeedUi,
    storedInstrument: input.storedInstrument,
    normalizedSymbol,
    isCreate: input.isCreate,
    originalSymbol: input.originalSymbol,
    instrumentSetup: input.instrumentSetup,
    accountType: input.accountType,
  });
}

/**
 * Ordered type list for the edit header menu — keeps the current type even when
 * the account type menu would otherwise drop it (legacy / mid-edit switch).
 */
export function transactionTypesForLogbookMenu(
  ordered: readonly TransactionType[],
  current: TransactionType,
  options?: { isCreate?: boolean },
): TransactionType[] {
  if (options?.isCreate) return [...ordered];
  if (!current || ordered.includes(current)) return [...ordered];
  return [current, ...ordered];
}

export type LogbookInstrumentAttachResult =
  | { ok: true; instrument: ReturnType<typeof buildInstrumentPayload> }
  | { ok: false; issue: InstrumentSetupInlineIssue };

/**
 * Validate draft setup and build instrument payload for the save body.
 * Historical trades never live-verify quotes (`verifyQuote: false`).
 */
export function buildLogbookInstrumentAttachPayload(
  setup: InstrumentSetupValues,
  normalizedSymbol: string,
): LogbookInstrumentAttachResult {
  const issue = resolveInstrumentSetupInlineIssue(setup, normalizedSymbol);
  if (issue) return { ok: false, issue };
  return {
    ok: true,
    instrument: buildInstrumentPayload(setup, false),
  };
}

export type LogbookClientSaveBodyResult =
  | { ok: true; body: Record<string, unknown>; attachedInstrument: boolean }
  | {
      ok: false;
      reason: "payload" | "instrument";
      message?: string;
      issue?: InstrumentSetupInlineIssue;
    };

/**
 * Merge base trade payload with optional instrument attach (pure).
 */
export function mergeLogbookSaveBodyWithInstrument(
  basePayload: Record<string, unknown>,
  options: {
    attachInstrument: boolean;
    instrumentSetup: InstrumentSetupValues;
    normalizedSymbol: string;
  },
): LogbookClientSaveBodyResult {
  if (!options.attachInstrument) {
    return { ok: true, body: basePayload, attachedInstrument: false };
  }
  const attach = buildLogbookInstrumentAttachPayload(
    options.instrumentSetup,
    options.normalizedSymbol,
  );
  if (!attach.ok) {
    return {
      ok: false,
      reason: "instrument",
      issue: attach.issue,
    };
  }
  return {
    ok: true,
    body: { ...basePayload, instrument: attach.instrument },
    attachedInstrument: true,
  };
}

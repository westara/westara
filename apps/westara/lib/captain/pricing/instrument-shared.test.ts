import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyEuListingInput,
  applyInstrumentSetupPatch,
  applyListingSearchPick,
  buildEuPricingTicker,
  buildInstrumentPayload,
  canResolveInstrumentQuote,
  coerceBitcoinInstrumentSetup,
  computePriceFeedStatus,
  defaultAssetClassForAccountType,
  defaultInstrumentSetupValues,
  defaultPricingTicker,
  defaultSymbolForAccountType,
  euListingFieldValue,
  fleetFeedTargetLabel,
  getInstrumentSetupInlineError,
  hasInstrumentFeedChanged,
  inferAssetClassFromPricingTicker,
  instrumentFeedNeedsAttention,
  isLogbookCashSymbol,
  logbookInstrumentNeedsFeedAttention,
  mergeUserInstrumentLists,
  normalizeEuPricingTicker,
  parseEuPricingTicker,
  priceFeedStatusForInstrument,
  pricingTickerExamples,
  pricingTickerFeedKey,
  pricingTickersEquivalent,
  resolveHoldingAssetClass,
  resolveInstrumentSetupInlineIssue,
  resolveLogbookInstrumentForFeed,
  retargetEuVenue,
  type UserInstrumentRow,
  userInstrumentToFeedSetupValues,
  validateInstrumentSetup,
  withInferredListingMarket,
} from "@/lib/captain/pricing/instrument-shared";

describe("instrument-shared", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it("maps bank_cash to cash asset class and EUR symbol", () => {
    expect(defaultAssetClassForAccountType("bank_cash")).toBe("cash");
    expect(defaultSymbolForAccountType("bank_cash")).toBe("EUR");
    expect(defaultSymbolForAccountType("bank_cash", "chf")).toBe("CHF");
    expect(defaultSymbolForAccountType("membership")).toBe("EUR");
    expect(defaultSymbolForAccountType("membership", "usd")).toBe("USD");
  });

  it("maps BTC accounts to crypto defaults", () => {
    expect(defaultAssetClassForAccountType("btc_wallet")).toBe("bitcoin");
    expect(defaultSymbolForAccountType("btc_exchange")).toBe("BTC");
  });

  it("resolves cash holdings without user instruments", () => {
    expect(
      resolveHoldingAssetClass({
        symbol: "EUR",
      }),
    ).toBe("cash");
  });

  it("keeps credit_card EUR as other even when a stale cash class exists", () => {
    expect(
      resolveHoldingAssetClass({
        symbol: "EUR",
        accountType: "credit_card",
        existingAssetClass: "cash",
      }),
    ).toBe("other");
  });

  it("credit_card wins over metadata and user instrument cash class", () => {
    expect(
      resolveHoldingAssetClass({
        symbol: "EUR",
        accountType: "credit_card",
        metadataAssetClass: "cash",
        userInstrumentAssetClass: "cash",
      }),
    ).toBe("other");
  });

  it("suggests XETR prefix for EU equities", () => {
    expect(defaultPricingTicker("sap", "eu_equity")).toBe("XETR:SAP");
    expect(defaultPricingTicker("XETR:SAP", "eu_equity")).toBe("XETR:SAP");
  });

  it("infers listing market from Price listing shape", () => {
    expect(inferAssetClassFromPricingTicker("XETR:SAP")).toBe("eu_equity");
    expect(inferAssetClassFromPricingTicker("SAP.DE")).toBe("eu_equity");
    expect(inferAssetClassFromPricingTicker("PCE1.F")).toBe("eu_equity");
    expect(inferAssetClassFromPricingTicker("AAPL")).toBe("us_equity");
    expect(inferAssetClassFromPricingTicker("MSTR")).toBe("us_equity");
    expect(
      inferAssetClassFromPricingTicker("BTC", { displaySymbol: "BTC" }),
    ).toBe("bitcoin");
    expect(
      inferAssetClassFromPricingTicker("XETR:VWCE", { current: "etf" }),
    ).toBe("etf");
    expect(
      inferAssetClassFromPricingTicker("AAPL", {
        current: "us_equity",
        isEuHint: true,
      }),
    ).toBe("eu_equity");
    expect(inferAssetClassFromPricingTicker("BKNG", { isEuHint: false })).toBe(
      "us_equity",
    );
  });

  it("bare tickers preserve current equity/ETF class (no EU shape)", () => {
    expect(
      inferAssetClassFromPricingTicker("SAP", { current: "eu_equity" }),
    ).toBe("eu_equity");
    expect(
      inferAssetClassFromPricingTicker("AAPL", { current: "eu_equity" }),
    ).toBe("eu_equity");
    expect(
      inferAssetClassFromPricingTicker("SAP", { current: "us_equity" }),
    ).toBe("us_equity");
    expect(inferAssetClassFromPricingTicker("VWCE", { current: "etf" })).toBe(
      "etf",
    );
  });

  it("decisive EU shape still upgrades bare-preserved US to Europe", () => {
    expect(
      inferAssetClassFromPricingTicker("XETR:SAP", { current: "us_equity" }),
    ).toBe("eu_equity");
  });

  it("withInferredListingMarket updates class without clearing ticker", () => {
    const next = withInferredListingMarket(
      {
        assetClass: "us_equity",
        pricingTicker: "XETR:SAP",
        isin: "",
        wkn: "",
        coingeckoId: "",
      },
      { displaySymbol: "SAP" },
    );
    expect(next.assetClass).toBe("eu_equity");
    expect(next.pricingTicker).toBe("XETR:SAP");
  });

  it("withInferredListingMarket never clears ISIN/WKN", () => {
    const next = withInferredListingMarket(
      {
        assetClass: "us_equity",
        pricingTicker: "XETR:SAP",
        isin: "DE0007164600",
        wkn: "716460",
        coingeckoId: "",
      },
      { displaySymbol: "SAP" },
    );
    expect(next).toMatchObject({
      assetClass: "eu_equity",
      isin: "DE0007164600",
      wkn: "716460",
    });
  });

  it("applyInstrumentSetupPatch infers unless skipMarketInfer", () => {
    const base = {
      assetClass: "us_equity" as const,
      pricingTicker: "AAPL",
      isin: "",
      wkn: "",
      coingeckoId: "",
    };
    const inferred = applyInstrumentSetupPatch(
      base,
      { pricingTicker: "XETR:SAP" },
      { displaySymbol: "SAP" },
    );
    expect(inferred.assetClass).toBe("eu_equity");
    const skipped = applyInstrumentSetupPatch(
      base,
      { pricingTicker: "XETR:SAP" },
      { displaySymbol: "SAP", skipMarketInfer: true },
    );
    expect(skipped.assetClass).toBe("us_equity");
  });

  it("applyInstrumentSetupPatch keeps ISIN/WKN when only Price listing changes", () => {
    const base = {
      assetClass: "eu_equity" as const,
      pricingTicker: "XETR:SAP",
      isin: "DE0007164600",
      wkn: "716460",
      coingeckoId: "",
    };
    const next = applyInstrumentSetupPatch(
      base,
      { pricingTicker: "SAP.DE" },
      { displaySymbol: "SAP", skipMarketInfer: true },
    );
    expect(next).toMatchObject({
      pricingTicker: "SAP.DE",
      isin: "DE0007164600",
      wkn: "716460",
      assetClass: "eu_equity",
    });
  });

  it("applyInstrumentSetupPatch still allows intentional ID edits", () => {
    const base = {
      assetClass: "eu_equity" as const,
      pricingTicker: "XETR:SAP",
      isin: "DE0007164600",
      wkn: "716460",
      coingeckoId: "",
    };
    const cleared = applyInstrumentSetupPatch(
      base,
      { isin: "", wkn: "" },
      { displaySymbol: "SAP", skipMarketInfer: true },
    );
    expect(cleared.isin).toBe("");
    expect(cleared.wkn).toBe("");
    expect(cleared.pricingTicker).toBe("XETR:SAP");

    const replaced = applyInstrumentSetupPatch(
      base,
      { wkn: "851921" },
      { displaySymbol: "SAP", skipMarketInfer: true },
    );
    expect(replaced.wkn).toBe("851921");
    expect(replaced.isin).toBe("DE0007164600");
  });

  it("applyListingSearchPick uses isEu and stamps ticker", () => {
    const next = applyListingSearchPick(
      {
        assetClass: "us_equity",
        pricingTicker: "",
        isin: "",
        wkn: "",
        coingeckoId: "",
      },
      { pricingTicker: "SAP.DE", symbol: "SAP.DE", isEu: true },
      { displaySymbol: "SAP" },
    );
    expect(next.assetClass).toBe("eu_equity");
    expect(next.pricingTicker.toUpperCase()).toContain("SAP");
  });

  it("applyListingSearchPick never blanks existing ISIN/WKN", () => {
    const next = applyListingSearchPick(
      {
        assetClass: "eu_equity",
        pricingTicker: "XETR:OLD",
        isin: "DE0007164600",
        wkn: "716460",
        coingeckoId: "",
      },
      { pricingTicker: "SAP.DE", symbol: "SAP.DE", isEu: true },
      { displaySymbol: "SAP", isin: "", wkn: "" },
    );
    expect(next.pricingTicker.toUpperCase()).toContain("SAP");
    expect(next.isin).toBe("DE0007164600");
    expect(next.wkn).toBe("716460");
  });

  it("applyListingSearchPick fills empty IDs from pick context", () => {
    const next = applyListingSearchPick(
      {
        assetClass: "eu_equity",
        pricingTicker: "",
        isin: "",
        wkn: "",
        coingeckoId: "",
      },
      { pricingTicker: "OPC.HM", symbol: "OPC.HM", isEu: true },
      {
        displaySymbol: "OXY",
        isin: "US6745991058",
        wkn: "851921",
      },
    );
    expect(next.isin).toBe("US6745991058");
    expect(next.wkn).toBe("851921");
  });

  it("buildInstrumentPayload does not re-infer market", () => {
    const payload = buildInstrumentPayload(
      {
        assetClass: "eu_equity",
        pricingTicker: "SAP",
        isin: "",
        wkn: "",
        coingeckoId: "",
      },
      true,
    );
    expect(payload.assetClass).toBe("eu_equity");
    expect(payload.verifyQuote).toBe(true);
  });

  it("does not treat WKN or ISIN as market tickers", () => {
    expect(defaultPricingTicker("851921", "eu_equity")).toBe("");
    expect(defaultPricingTicker("DE0007164600", "eu_equity")).toBe("");
    expect(
      getInstrumentSetupInlineError(
        {
          assetClass: "eu_equity",
          pricingTicker: "XETR:851921",
          isin: "",
          wkn: "",
          coingeckoId: "",
        },
        "851921",
      ),
    ).toMatch(/WKN|listing symbol/i);
  });

  it("allows quote test with empty listing symbol when WKN is known", () => {
    const values = {
      assetClass: "eu_equity" as const,
      pricingTicker: "",
      isin: "",
      wkn: "851921",
      coingeckoId: "",
    };
    expect(canResolveInstrumentQuote("851921", values)).toBe(true);
    expect(getInstrumentSetupInlineError(values, "851921")).toBeNull();
  });

  it("allows quote test when logbook symbol is WKN even if WKN field is empty", () => {
    const values = {
      assetClass: "eu_equity" as const,
      pricingTicker: "",
      isin: "",
      wkn: "",
      coingeckoId: "",
    };
    expect(canResolveInstrumentQuote("851921", values)).toBe(true);
    expect(getInstrumentSetupInlineError(values, "851921")).toBeNull();
  });

  it("prefills Bitcoin defaults when logbook symbol is BTC", () => {
    expect(defaultInstrumentSetupValues("BTC")).toMatchObject({
      assetClass: "bitcoin",
      pricingTicker: "BTC",
      coingeckoId: "",
    });
  });

  it("coerces legacy BTC instruments away from equity feed setup", () => {
    const stored: UserInstrumentRow = {
      symbol: "BTC",
      name: "Bitcoin",
      assetClass: "us_equity",
      pricingTicker: "BTC",
      isin: null,
      wkn: null,
      coingeckoId: null,
      quoteVerifiedAt: null,
      priceFeedStatus: "unresolved",
    };
    expect(userInstrumentToFeedSetupValues(stored)).toMatchObject({
      assetClass: "bitcoin",
      pricingTicker: "BTC",
      isin: "",
      wkn: "",
    });
    expect(
      getInstrumentSetupInlineError(
        coerceBitcoinInstrumentSetup("BTC", {
          assetClass: "us_equity",
          pricingTicker: "",
          isin: "",
          wkn: "",
          coingeckoId: "",
        }),
        "BTC",
      ),
    ).toBeNull();
  });

  it("prefills WKN from logbook symbol in default setup values", () => {
    expect(defaultInstrumentSetupValues("851921")).toMatchObject({
      assetClass: "eu_equity",
      pricingTicker: "OPC.HM",
      wkn: "851921",
      isin: "US6745991058",
    });
    expect(defaultInstrumentSetupValues("883121")).toMatchObject({
      assetClass: "eu_equity",
      pricingTicker: "QCI.F",
      wkn: "883121",
      isin: "US7475251036",
    });
    expect(defaultInstrumentSetupValues("QCOM")).toMatchObject({
      wkn: "883121",
      isin: "US7475251036",
    });
  });

  it("builds unresolved feed instrument for unknown logbook symbols", () => {
    const row = resolveLogbookInstrumentForFeed("851921", new Map(), "OXY");
    expect(row).toMatchObject({
      symbol: "851921",
      name: "OXY",
      assetClass: "eu_equity",
      pricingTicker: "OPC.HM",
      wkn: "851921",
      priceFeedStatus: "unresolved",
    });
  });

  it("flags logbook rows without verified quote even when fleet has a stale price", () => {
    const row: UserInstrumentRow = {
      symbol: "851921",
      name: "OXY",
      assetClass: "eu_equity",
      pricingTicker: "XETR:OPC",
      isin: null,
      wkn: "851921",
      coingeckoId: null,
      quoteVerifiedAt: null,
      priceFeedStatus: "delayed",
    };
    expect(logbookInstrumentNeedsFeedAttention(row)).toBe(true);
  });

  it("reuses known instrument rows for logbook feed navigation", () => {
    const known: UserInstrumentRow = {
      symbol: "MSTR",
      name: "Strategy",
      assetClass: "us_equity",
      pricingTicker: "MSTR",
      isin: null,
      wkn: null,
      coingeckoId: null,
      quoteVerifiedAt: null,
      priceFeedStatus: "live",
    };
    expect(
      resolveLogbookInstrumentForFeed("MSTR", new Map([["MSTR", known]])),
    ).toBe(known);
  });

  it("prefers logbook row name over stored instrument name for feed display", () => {
    const known: UserInstrumentRow = {
      symbol: "722713",
      name: "STRATEGY INC. REG.SHARES CLASS A NEW DL-,001",
      assetClass: "eu_equity",
      pricingTicker: "XETR:MSTR",
      isin: null,
      wkn: "722713",
      coingeckoId: null,
      quoteVerifiedAt: null,
      priceFeedStatus: "live",
    };
    expect(
      resolveLogbookInstrumentForFeed(
        "722713",
        new Map([["722713", known]]),
        "Strategy",
      ),
    ).toMatchObject({
      symbol: "722713",
      name: "Strategy",
      pricingTicker: "XETR:MSTR",
    });
  });

  it("requires venue prefix or Yahoo suffix for EU instrument setup", () => {
    const bare = validateInstrumentSetup("SAP", {
      assetClass: "eu_equity",
      pricingTicker: "SAP",
      isin: "",
      wkn: "",
      coingeckoId: "",
    });
    expect(bare.ok).toBe(false);

    const yahoo = validateInstrumentSetup("SAP", {
      assetClass: "eu_equity",
      pricingTicker: "SAP.DE",
      isin: "",
      wkn: "",
      coingeckoId: "",
    });
    expect(yahoo.ok).toBe(true);
  });

  it("marks unresolved when instrument is missing", () => {
    expect(
      computePriceFeedStatus({
        assetClass: "us_equity",
        hasInstrument: false,
        priceUpdatedAt: new Date().toISOString(),
        lastPrice: 100,
      }),
    ).toBe("unresolved");
  });

  it("marks cash as not applicable", () => {
    expect(
      computePriceFeedStatus({
        assetClass: "cash",
        hasInstrument: false,
        priceUpdatedAt: null,
        lastPrice: null,
      }),
    ).toBe("na");
  });

  it("returns inline error when EU ticker lacks venue prefix or Yahoo suffix", () => {
    expect(
      getInstrumentSetupInlineError({
        assetClass: "eu_equity",
        pricingTicker: "SAP",
        isin: "",
        wkn: "",
        coingeckoId: "",
      }),
    ).toMatch(/venue prefix|Yahoo suffix/i);
  });

  it("returns null inline error for valid US setup", () => {
    expect(
      getInstrumentSetupInlineError(
        {
          assetClass: "us_equity",
          pricingTicker: "MSTR",
          isin: "",
          wkn: "",
          coingeckoId: "",
        },
        "MSTR",
      ),
    ).toBeNull();
  });

  it("rejects invalid optional ISIN even when quote can resolve without listing", () => {
    expect(
      resolveInstrumentSetupInlineIssue(
        {
          assetClass: "eu_equity",
          pricingTicker: "",
          isin: "NOTANISIN",
          wkn: "851921",
          coingeckoId: "",
        },
        "851921",
      ),
    ).toEqual({ code: "invalid_isin" });
  });

  it("rejects invalid optional WKN even when quote can resolve without listing", () => {
    expect(
      resolveInstrumentSetupInlineIssue(
        {
          assetClass: "us_equity",
          pricingTicker: "",
          isin: "",
          wkn: "TOOLONGWKN",
          coingeckoId: "",
        },
        "AAPL",
      ),
    ).toEqual({ code: "invalid_wkn" });
  });

  it("rejects invalid optional ISIN on BTC before feed short-circuit", () => {
    expect(
      resolveInstrumentSetupInlineIssue(
        {
          assetClass: "bitcoin",
          pricingTicker: "BTC",
          isin: "BAD",
          wkn: "",
          coingeckoId: "",
        },
        "BTC",
      ),
    ).toEqual({ code: "invalid_isin" });
  });

  it("ignores malformed ISIN/WKN fields for quote resolution helpers", () => {
    expect(
      canResolveInstrumentQuote("AAPL", {
        assetClass: "us_equity",
        pricingTicker: "",
        isin: "NOTANISIN",
        wkn: "BADWKN!",
        coingeckoId: "",
      }),
    ).toBe(false);
    expect(
      canResolveInstrumentQuote("AAPL", {
        assetClass: "us_equity",
        pricingTicker: "AAPL",
        isin: "NOTANISIN",
        wkn: "",
        coingeckoId: "",
      }),
    ).toBe(true);
  });

  it("provides examples per asset class", () => {
    expect(pricingTickerExamples("eu_equity")).toContain("XETR:SAP");
    expect(pricingTickerExamples("bitcoin")).toContain("BTC");
  });

  it("parses and builds EU venue tickers", () => {
    expect(parseEuPricingTicker("xetr:sap")).toEqual({
      venue: "XETR",
      localSymbol: "SAP",
    });
    expect(buildEuPricingTicker("XPAR", "mc")).toBe("XPAR:MC");
    expect(parseEuPricingTicker("SAP")).toEqual({
      venue: "XETR",
      localSymbol: "SAP",
    });
  });

  it("stores Yahoo suffix input as OXY.DE instead of XETR:OXY.DE", () => {
    expect(applyEuListingInput("OXY.DE", "XETR")).toBe("OXY.DE");
    expect(normalizeEuPricingTicker("XETR:OXY.DE")).toBe("OXY.DE");
    expect(euListingFieldValue("OXY.DE")).toBe("OXY.DE");
    expect(euListingFieldValue("XETR:OXY")).toBe("OXY");
  });

  it("clears venue-prefixed WKN tickers from EU listing fields", () => {
    expect(normalizeEuPricingTicker("XETR:851921")).toBe("");
    expect(euListingFieldValue("XETR:851921")).toBe("");
  });

  it("builds yahoo ticker when listing includes a suffix", () => {
    expect(buildEuPricingTicker("XETR", "OXY.DE", "venue")).toBe("OXY.DE");
  });

  it("retargetEuVenue converts Yahoo suffix tickers to venue prefix", () => {
    expect(retargetEuVenue("OXY.DE", "XPAR")).toBe("XPAR:OXY");
    expect(retargetEuVenue("XETR:SAP", "XPAR")).toBe("XPAR:SAP");
  });

  it("pricingTickerFeedKey collapses XETR and Yahoo-suffix forms", () => {
    expect(pricingTickerFeedKey("XETR:SAP")).toBe("XETR:SAP");
    expect(pricingTickerFeedKey("SAP.DE")).toBe("XETR:SAP");
    expect(pricingTickerFeedKey("OPC.HM")).toBe("XHAM:OPC");
    expect(pricingTickerFeedKey("XHAM:OPC")).toBe("XHAM:OPC");
    expect(pricingTickerFeedKey("AAPL")).toBe("AAPL");
    expect(pricingTickersEquivalent("XETR:SAP", "SAP.DE")).toBe(true);
    expect(pricingTickersEquivalent("XETR:SAP", "XETR:SIE")).toBe(false);
    expect(pricingTickersEquivalent("AAPL", "AAPL")).toBe(true);
  });

  it("detects feed field changes for fleet save guard", () => {
    const initial = {
      assetClass: "us_equity" as const,
      pricingTicker: "AAPL",
      isin: "",
      wkn: "",
      coingeckoId: "",
    };
    expect(
      hasInstrumentFeedChanged(initial, {
        ...initial,
        pricingTicker: "AAPL",
      }),
    ).toBe(false);
    expect(
      hasInstrumentFeedChanged(initial, {
        ...initial,
        pricingTicker: "MSFT",
      }),
    ).toBe(true);
    expect(
      hasInstrumentFeedChanged(initial, {
        ...initial,
        coingeckoId: "bitcoin",
      }),
    ).toBe(true);
  });

  it("skips live feed for cash logbook symbols", () => {
    expect(isLogbookCashSymbol("eur")).toBe(true);
    expect(isLogbookCashSymbol("AAPL")).toBe(false);
  });

  it("flags stale and unresolved feeds for attention", () => {
    expect(instrumentFeedNeedsAttention("live")).toBe(false);
    expect(instrumentFeedNeedsAttention("delayed")).toBe(false);
    expect(instrumentFeedNeedsAttention("stale")).toBe(true);
    expect(instrumentFeedNeedsAttention("unresolved")).toBe(true);
    expect(instrumentFeedNeedsAttention("na")).toBe(false);
  });

  it("keeps bitcoin live within the 30m cron window (not 60s)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-06T14:30:00.000Z"));
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60_000).toISOString();

    expect(
      computePriceFeedStatus({
        assetClass: "bitcoin",
        hasInstrument: true,
        priceUpdatedAt: thirtyMinutesAgo,
        lastPrice: 95_000,
        pricingTicker: "BTC",
      }),
    ).toBe("live");
    expect(instrumentFeedNeedsAttention("live")).toBe(false);

    vi.useRealTimers();
  });

  it("marks bitcoin delayed (not need-feed) between live TTL and the stale line", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-06T14:30:00.000Z"));
    const thirtyOneMinutesAgo = new Date(
      Date.now() - 31 * 60_000,
    ).toISOString();

    expect(
      computePriceFeedStatus({
        assetClass: "bitcoin",
        hasInstrument: true,
        priceUpdatedAt: thirtyOneMinutesAgo,
        lastPrice: 95_000,
        pricingTicker: "BTC",
      }),
    ).toBe("delayed");
    expect(instrumentFeedNeedsAttention("delayed")).toBe(false);

    vi.useRealTimers();
  });

  it("marks bitcoin stale only after the 30m attention window", () => {
    vi.useFakeTimers();
    const now = new Date("2026-07-06T14:30:00.000Z");
    vi.setSystemTime(now);
    const fortyMinutesAgo = new Date(now.getTime() - 40 * 60_000).toISOString();

    expect(
      computePriceFeedStatus({
        assetClass: "bitcoin",
        hasInstrument: true,
        priceUpdatedAt: fortyMinutesAgo,
        lastPrice: 95_000,
        pricingTicker: "BTC",
        now: now.getTime(),
      }),
    ).toBe("stale");
    expect(instrumentFeedNeedsAttention("stale")).toBe(true);

    vi.useRealTimers();
  });

  it("marks EU equities as delayed outside Frankfurt session when quote is fresh", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-04T10:00:00.000Z"));

    expect(
      computePriceFeedStatus({
        assetClass: "eu_equity",
        hasInstrument: true,
        priceUpdatedAt: new Date().toISOString(),
        lastPrice: 180,
        pricingTicker: "SAP.DE",
      }),
    ).toBe("delayed");

    vi.useRealTimers();
  });

  it("marks EU equities as live during Frankfurt session when quote is fresh", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-01T08:00:00.000Z"));

    expect(
      computePriceFeedStatus({
        assetClass: "eu_equity",
        hasInstrument: true,
        priceUpdatedAt: new Date().toISOString(),
        lastPrice: 180,
        pricingTicker: "SAP.DE",
      }),
    ).toBe("live");

    vi.useRealTimers();
  });

  it("marks US equities as delayed outside NY regular session when quote is fresh", () => {
    vi.useFakeTimers();
    // Saturday — US session closed
    vi.setSystemTime(new Date("2026-07-04T15:00:00.000Z"));

    expect(
      computePriceFeedStatus({
        assetClass: "us_equity",
        hasInstrument: true,
        priceUpdatedAt: new Date().toISOString(),
        lastPrice: 180,
        pricingTicker: "AAPL",
      }),
    ).toBe("delayed");

    vi.useRealTimers();
  });

  it("marks US equities as live during NY regular session when quote is fresh", () => {
    vi.useFakeTimers();
    // Wednesday 10:00 America/New_York
    vi.setSystemTime(new Date("2026-07-01T14:00:00.000Z"));

    expect(
      computePriceFeedStatus({
        assetClass: "us_equity",
        hasInstrument: true,
        priceUpdatedAt: new Date().toISOString(),
        lastPrice: 180,
        pricingTicker: "AAPL",
      }),
    ).toBe("live");

    vi.useRealTimers();
  });

  it("falls back to price_cache when the holding has no usable mark", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-01T14:00:00.000Z"));
    const recent = new Date().toISOString();

    expect(
      priceFeedStatusForInstrument({
        assetClass: "eu_equity",
        holding: { lastPrice: 0, priceUpdatedAt: recent },
        cache: { lastPrice: 308.2, fetchedAt: recent },
        pricingTicker: "XFRA:9WY",
      }),
    ).toBe("live");

    expect(
      priceFeedStatusForInstrument({
        assetClass: "eu_equity",
        holding: { lastPrice: null, priceUpdatedAt: null },
        cache: { lastPrice: 308.2, fetchedAt: recent },
        pricingTicker: "9WY.F",
      }),
    ).toBe("live");

    vi.useRealTimers();
  });

  it("prefers fleet holding marks over stale price_cache for feed status", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-01T14:00:00.000Z"));
    const recent = new Date().toISOString();
    const staleFetched = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    expect(
      priceFeedStatusForInstrument({
        assetClass: "us_equity",
        holding: { lastPrice: 420, priceUpdatedAt: recent },
        cache: { lastPrice: 420, fetchedAt: staleFetched },
      }),
    ).toBe("live");

    expect(
      priceFeedStatusForInstrument({
        assetClass: "us_equity",
        holding: null,
        cache: { lastPrice: 420, fetchedAt: staleFetched },
      }),
    ).toBe("stale");

    vi.useRealTimers();
  });

  it("mergeUserInstrumentLists keeps optimistic live feed over stale server row", () => {
    const server: UserInstrumentRow[] = [
      {
        symbol: "MSTR",
        name: "Strategy",
        assetClass: "us_equity",
        pricingTicker: "MSTR",
        isin: null,
        wkn: null,
        coingeckoId: null,
        quoteVerifiedAt: null,
        priceFeedStatus: "stale",
      },
    ];
    const local: UserInstrumentRow[] = [
      {
        symbol: "MSTR",
        name: "Strategy",
        assetClass: "us_equity",
        pricingTicker: "MSTR",
        isin: null,
        wkn: null,
        coingeckoId: null,
        quoteVerifiedAt: new Date().toISOString(),
        priceFeedStatus: "live",
      },
    ];

    expect(mergeUserInstrumentLists(server, local)).toEqual(local);
  });

  it("mergeUserInstrumentLists prefers newer verified listing over SSR live row", () => {
    const ssr: UserInstrumentRow[] = [
      {
        symbol: "TOI",
        name: "TOPICUS",
        assetClass: "eu_equity",
        pricingTicker: "XETR:60D",
        isin: null,
        wkn: null,
        coingeckoId: null,
        quoteVerifiedAt: "2026-07-01T10:00:00.000Z",
        priceFeedStatus: "live",
      },
    ];
    const saved: UserInstrumentRow[] = [
      {
        symbol: "TOI",
        name: "TOPICUS",
        assetClass: "eu_equity",
        pricingTicker: "60D.F",
        isin: null,
        wkn: null,
        coingeckoId: null,
        quoteVerifiedAt: "2026-07-29T19:00:00.000Z",
        priceFeedStatus: "live",
      },
    ];

    expect(mergeUserInstrumentLists(ssr, saved)[0]?.pricingTicker).toBe(
      "60D.F",
    );
  });

  it("mergeUserInstrumentLists keeps local-only symbols until server catches up", () => {
    const local: UserInstrumentRow[] = [
      {
        symbol: "NEW",
        name: null,
        assetClass: "us_equity",
        pricingTicker: "NEW",
        isin: null,
        wkn: null,
        coingeckoId: null,
        quoteVerifiedAt: new Date().toISOString(),
        priceFeedStatus: "live",
      },
    ];

    const merged = mergeUserInstrumentLists([], local);
    expect(merged).toEqual(local);
  });

  it("fleetFeedTargetLabel returns configured ticker for quotable rows", () => {
    expect(
      fleetFeedTargetLabel({
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: "xetr:sap",
      }),
    ).toBe("XETR:SAP");
    expect(
      fleetFeedTargetLabel({
        symbol: "BTC",
        assetClass: "bitcoin",
        pricingTicker: "BTC",
      }),
    ).toBe("BTC");
  });

  it("fleetFeedTargetLabel is null for cash and unset tickers", () => {
    expect(
      fleetFeedTargetLabel({
        symbol: "EUR",
        assetClass: "cash",
        pricingTicker: "EUR",
      }),
    ).toBeNull();
    expect(
      fleetFeedTargetLabel({
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: null,
      }),
    ).toBeNull();
  });
});

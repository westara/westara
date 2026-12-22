import { describe, expect, it } from "vitest";

import type {
  InstrumentSetupValues,
  UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import { defaultInstrumentSetupValues } from "@/lib/captain/pricing/instrument-shared";
import {
  bindLogbookInstrumentForSymbol,
  instrumentSetupDiffersFromDefaults,
  listingLooksLikeSilentNicknameDefault,
  mergeLogbookSaveBodyWithInstrument,
  pickVerifiedSiblingInstrumentToFollow,
  planFollowInstrumentOnNicknameChange,
  resolveLogbookInstrumentAfterSymbolChange,
  shouldAttachInstrumentPayload,
  transactionTypesForLogbookMenu,
} from "@/lib/captain/reports/logbook-instrument-attach-shared";

function setupFor(
  symbol: string,
  accountType?: string | null,
  patch?: Partial<InstrumentSetupValues>,
): InstrumentSetupValues {
  return { ...defaultInstrumentSetupValues(symbol, accountType), ...patch };
}

function knownInstrument(
  symbol: string,
  patch?: Partial<UserInstrumentRow>,
): UserInstrumentRow {
  return {
    symbol,
    name: symbol,
    assetClass: "us_equity",
    pricingTicker: `${symbol}.F`,
    isin: "US7475251036",
    wkn: "883121",
    coingeckoId: null,
    quoteVerifiedAt: null,
    priceFeedStatus: "live",
    ...patch,
  };
}

describe("shouldAttachInstrumentPayload", () => {
  it("attaches on create of tradable symbol without stored instrument", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: null,
        normalizedSymbol: "SAP",
        isCreate: true,
        originalSymbol: null,
        instrumentSetup: setupFor("SAP"),
        accountType: "bank_portfolio",
      }),
    ).toBe(true);
  });

  it("does not attach on orphan edit with silent defaults only", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: null,
        normalizedSymbol: "SAP",
        isCreate: false,
        originalSymbol: "SAP",
        instrumentSetup: setupFor("SAP"),
        accountType: "bank_portfolio",
      }),
    ).toBe(false);
  });

  it("does not attach WKN-shaped orphan edit with defaults (empty listing)", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: null,
        normalizedSymbol: "710000",
        isCreate: false,
        originalSymbol: "710000",
        instrumentSetup: setupFor("710000"),
        accountType: "bank_portfolio",
      }),
    ).toBe(false);
  });

  it("attaches when edit remaps symbol", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: null,
        normalizedSymbol: "MSFT",
        isCreate: false,
        originalSymbol: "SAP",
        instrumentSetup: setupFor("MSFT"),
        accountType: "bank_portfolio",
      }),
    ).toBe(true);
  });

  it("attaches a nickname remap even when the bound instrument matches the draft", () => {
    const sofi = knownInstrument("SOFI");
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: sofi,
        normalizedSymbol: "SOFIT",
        isCreate: false,
        originalSymbol: "SOFI",
        instrumentSetup: setupFor("SOFI", "bank_portfolio", {
          pricingTicker: sofi.pricingTicker,
          isin: sofi.isin ?? "",
          wkn: sofi.wkn ?? "",
        }),
        accountType: "bank_portfolio",
      }),
    ).toBe(true);
  });

  it("attaches when user set draft WKN/ISIN", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: null,
        normalizedSymbol: "SAP",
        isCreate: false,
        originalSymbol: "SAP",
        instrumentSetup: setupFor("SAP", "bank_portfolio", {
          wkn: "716460",
          isin: "DE0007164600",
        }),
        accountType: "bank_portfolio",
      }),
    ).toBe(true);
  });

  it("does not attach when stored instrument matches the draft", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: {
          symbol: "SAP",
          name: "SAP",
          assetClass: "eu_equity",
          pricingTicker: "SAP.DE",
          isin: null,
          wkn: null,
          coingeckoId: null,
          quoteVerifiedAt: null,
          priceFeedStatus: "live",
        },
        normalizedSymbol: "SAP",
        isCreate: true,
        originalSymbol: null,
        instrumentSetup: setupFor("SAP", "bank_portfolio", {
          assetClass: "eu_equity",
          pricingTicker: "SAP.DE",
        }),
        accountType: "bank_portfolio",
      }),
    ).toBe(false);
  });

  it("attaches when the user fills ISIN/WKN on a stored instrument", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: {
          symbol: "883121",
          name: "QUALCOMM INC.",
          assetClass: "eu_equity",
          pricingTicker: "QCI.F",
          isin: null,
          wkn: "883121",
          coingeckoId: null,
          quoteVerifiedAt: null,
          priceFeedStatus: "unresolved",
        },
        normalizedSymbol: "883121",
        isCreate: false,
        originalSymbol: "883121",
        instrumentSetup: setupFor("883121", "bank_portfolio", {
          isin: "US7475251036",
        }),
        accountType: "bank_portfolio",
      }),
    ).toBe(true);
  });

  it("attaches catalogued WKN orphans so ISIN/listing persist on save", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: true,
        storedInstrument: null,
        normalizedSymbol: "883121",
        isCreate: false,
        originalSymbol: "883121",
        instrumentSetup: setupFor("883121"),
        accountType: "bank_portfolio",
      }),
    ).toBe(true);
  });

  it("does not attach when feed UI is hidden", () => {
    expect(
      shouldAttachInstrumentPayload({
        showFeedUi: false,
        storedInstrument: null,
        normalizedSymbol: "EUR",
        isCreate: true,
        originalSymbol: null,
        instrumentSetup: setupFor("EUR"),
        accountType: "bank_cash",
      }),
    ).toBe(false);
  });
});

describe("resolveLogbookInstrumentAfterSymbolChange", () => {
  const sofi = knownInstrument("SOFI", {
    name: "SOFI TECHNOLOGIES",
    pricingTicker: "SOFI",
    isin: "US83406F1021",
    wkn: "A2QGR3",
  });
  const msft = knownInstrument("MSFT", {
    name: "MICROSOFT",
    pricingTicker: "MSFT",
    isin: "US5949181045",
    wkn: "870747",
  });
  const sofiSetup = setupFor("SOFI", "bank_portfolio", {
    pricingTicker: sofi.pricingTicker,
    isin: sofi.isin ?? "",
    wkn: sofi.wkn ?? "",
  });

  it("keeps listing, WKN, and ISIN when the nickname is edited", () => {
    const next = resolveLogbookInstrumentAfterSymbolChange({
      nextSymbol: "SOFIT",
      accountType: "bank_portfolio",
      knownInstruments: [sofi, msft],
      boundSymbol: "SOFI",
      currentSetup: sofiSetup,
    });
    expect(next.boundSymbol).toBe("SOFI");
    expect(next.boundInstrument).toEqual(sofi);
    expect(next.setup).toBe(sofiSetup);
    expect(next.setup).toMatchObject({
      pricingTicker: "SOFI",
      wkn: "A2QGR3",
      isin: "US83406F1021",
    });
  });

  it("adopts another known book ticker (explicit retarget)", () => {
    const next = resolveLogbookInstrumentAfterSymbolChange({
      nextSymbol: "MSFT",
      accountType: "bank_portfolio",
      knownInstruments: [sofi, msft],
      boundSymbol: "SOFI",
      currentSetup: sofiSetup,
    });
    expect(next.boundSymbol).toBe("MSFT");
    expect(next.setup).toMatchObject({
      pricingTicker: "MSFT",
      wkn: "870747",
      isin: "US5949181045",
    });
  });

  it("keeps the bound IDs after adopting then typing an unknown nickname", () => {
    const adopted = resolveLogbookInstrumentAfterSymbolChange({
      nextSymbol: "MSFT",
      accountType: "bank_portfolio",
      knownInstruments: [sofi, msft],
      boundSymbol: "SOFI",
      currentSetup: sofiSetup,
    });
    const next = resolveLogbookInstrumentAfterSymbolChange({
      nextSymbol: "MSFTT",
      accountType: "bank_portfolio",
      knownInstruments: [sofi, msft],
      boundSymbol: adopted.boundSymbol,
      currentSetup: adopted.setup,
    });
    expect(next.boundSymbol).toBe("MSFT");
    expect(next.setup).toBe(adopted.setup);
  });

  it("seeds catalog defaults on a fresh create with no bound instrument", () => {
    const empty = setupFor("", "bank_portfolio");
    const next = resolveLogbookInstrumentAfterSymbolChange({
      nextSymbol: "NEWCO",
      accountType: "bank_portfolio",
      knownInstruments: [sofi],
      boundSymbol: null,
      currentSetup: empty,
    });
    expect(next.boundSymbol).toBeNull();
    expect(next.setup).toEqual(
      defaultInstrumentSetupValues("NEWCO", "bank_portfolio"),
    );
  });

  it("adopts a known ticker on create when nothing is bound yet", () => {
    const next = resolveLogbookInstrumentAfterSymbolChange({
      nextSymbol: "SOFI",
      accountType: "bank_portfolio",
      knownInstruments: [sofi],
      boundSymbol: null,
      currentSetup: setupFor("", "bank_portfolio"),
    });
    expect(next.boundSymbol).toBe("SOFI");
    expect(next.setup).toMatchObject({
      pricingTicker: "SOFI",
      wkn: "A2QGR3",
      isin: "US83406F1021",
    });
  });
});

describe("listingLooksLikeSilentNicknameDefault", () => {
  it("treats book nickname as a silent default listing", () => {
    expect(listingLooksLikeSilentNicknameDefault("SOFITECH", "SOFITECH")).toBe(
      true,
    );
    expect(listingLooksLikeSilentNicknameDefault("SOFI", "SOFITECH")).toBe(
      false,
    );
  });
});

describe("pickVerifiedSiblingInstrumentToFollow", () => {
  const sofi = {
    symbol: "SOFI",
    pricingTicker: "SOFI",
    isin: "US83406F1021",
    wkn: "A2QGR3",
    quoteVerifiedAt: "2026-08-01T00:00:00.000Z",
  };

  it("inherits a verified sibling that shares the Price listing", () => {
    expect(
      pickVerifiedSiblingInstrumentToFollow({
        targetSymbol: "SOFITECH",
        payloadPricingTicker: "SOFI",
        siblings: [sofi],
      }),
    ).toEqual(sofi);
  });

  it("inherits via ISIN when the payload listing was wiped to the new nickname", () => {
    expect(
      pickVerifiedSiblingInstrumentToFollow({
        targetSymbol: "SOFITECH",
        payloadPricingTicker: "SOFITECH",
        payloadIsin: "US83406F1021",
        siblings: [sofi],
      }),
    ).toEqual(sofi);
  });

  it("ignores unverified siblings and the target row", () => {
    expect(
      pickVerifiedSiblingInstrumentToFollow({
        targetSymbol: "SOFI",
        payloadPricingTicker: "SOFI",
        siblings: [{ ...sofi, quoteVerifiedAt: null }, sofi],
      }),
    ).toBeNull();
  });
});

describe("planFollowInstrumentOnNicknameChange", () => {
  it("renames the instrument when the last trade changes nickname", () => {
    expect(
      planFollowInstrumentOnNicknameChange({
        oldSymbol: "SOFI",
        newSymbol: "SOFITECH",
        oldPricingTicker: "SOFI",
        payloadPricingTicker: "SOFI",
        newSymbolHasInstrument: false,
        remainingTradesOnOldSymbol: 0,
      }),
    ).toBe("rename");
  });

  it("still renames when the client sent silent defaults for the new nickname", () => {
    expect(
      planFollowInstrumentOnNicknameChange({
        oldSymbol: "SOFI",
        newSymbol: "SOFITECH",
        oldPricingTicker: "SOFI",
        payloadPricingTicker: "SOFITECH",
        newSymbolHasInstrument: false,
        remainingTradesOnOldSymbol: 0,
      }),
    ).toBe("rename");
  });

  it("clones the verified feed when sibling trades keep the old nickname", () => {
    expect(
      planFollowInstrumentOnNicknameChange({
        oldSymbol: "SOFI",
        newSymbol: "SOFITECH",
        oldPricingTicker: "SOFI",
        payloadPricingTicker: "SOFI",
        newSymbolHasInstrument: false,
        remainingTradesOnOldSymbol: 2,
      }),
    ).toBe("clone");
  });

  it("skips when the new book ticker already has an instrument", () => {
    expect(
      planFollowInstrumentOnNicknameChange({
        oldSymbol: "SOFI",
        newSymbol: "MSFT",
        oldPricingTicker: "SOFI",
        payloadPricingTicker: "SOFI",
        newSymbolHasInstrument: true,
        remainingTradesOnOldSymbol: 0,
      }),
    ).toBe("skip");
  });

  it("skips when the captain changed Price listing to a real venue", () => {
    expect(
      planFollowInstrumentOnNicknameChange({
        oldSymbol: "SOFI",
        newSymbol: "SOFITECH",
        oldPricingTicker: "SOFI",
        payloadPricingTicker: "SOFI.F",
        newSymbolHasInstrument: false,
        remainingTradesOnOldSymbol: 0,
      }),
    ).toBe("skip");
  });
});

describe("bindLogbookInstrumentForSymbol", () => {
  it("binds a stored instrument when the book ticker exists", () => {
    const sofi = knownInstrument("SOFI", { pricingTicker: "SOFI" });
    const bound = bindLogbookInstrumentForSymbol("SOFI", "bank_portfolio", [
      sofi,
    ]);
    expect(bound.boundSymbol).toBe("SOFI");
    expect(bound.boundInstrument?.symbol).toBe("SOFI");
    expect(bound.setup.pricingTicker).toBe("SOFI");
  });

  it("leaves bound empty for an unknown ticker", () => {
    const bound = bindLogbookInstrumentForSymbol("NEWCO", "bank_portfolio", []);
    expect(bound.boundSymbol).toBeNull();
    expect(bound.boundInstrument).toBeNull();
  });
});

describe("instrumentSetupDiffersFromDefaults", () => {
  it("is false for pure defaults", () => {
    const symbol = "AAPL";
    expect(
      instrumentSetupDiffersFromDefaults(
        defaultInstrumentSetupValues(symbol),
        symbol,
        "bank_portfolio",
      ),
    ).toBe(false);
  });

  it("is true when pricing ticker is customized", () => {
    expect(
      instrumentSetupDiffersFromDefaults(
        setupFor("AAPL", "bank_portfolio", { pricingTicker: "NASDAQ:AAPL" }),
        "AAPL",
        "bank_portfolio",
      ),
    ).toBe(true);
  });
});

describe("transactionTypesForLogbookMenu", () => {
  it("returns ordered list on create", () => {
    expect(
      transactionTypesForLogbookMenu(
        ["opening_balance", "transfer_in", "transfer_out"],
        "buy",
        { isCreate: true },
      ),
    ).toEqual(["opening_balance", "transfer_in", "transfer_out"]);
  });

  it("prepends current type when missing from ordered list", () => {
    expect(
      transactionTypesForLogbookMenu(
        ["opening_balance", "transfer_in", "transfer_out"],
        "buy",
        { isCreate: false },
      ),
    ).toEqual(["buy", "opening_balance", "transfer_in", "transfer_out"]);
  });

  it("does not duplicate current type when already listed", () => {
    expect(
      transactionTypesForLogbookMenu(["buy", "sell", "dividend"], "sell", {
        isCreate: false,
      }),
    ).toEqual(["buy", "sell", "dividend"]);
  });
});

describe("mergeLogbookSaveBodyWithInstrument", () => {
  it("passes base body through when attach is false", () => {
    const base = { symbol: "SAP", quantity: 1 };
    const result = mergeLogbookSaveBodyWithInstrument(base, {
      attachInstrument: false,
      instrumentSetup: setupFor("SAP"),
      normalizedSymbol: "SAP",
    });
    expect(result).toEqual({
      ok: true,
      body: base,
      attachedInstrument: false,
    });
  });

  it("merges instrument payload when attach is true and setup is valid", () => {
    const result = mergeLogbookSaveBodyWithInstrument(
      { symbol: "SAP" },
      {
        attachInstrument: true,
        instrumentSetup: setupFor("SAP", "bank_portfolio", {
          pricingTicker: "SAP.DE",
          assetClass: "eu_equity",
        }),
        normalizedSymbol: "SAP",
      },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.attachedInstrument).toBe(true);
      expect(result.body.instrument).toMatchObject({
        pricingTicker: expect.any(String),
        verifyQuote: false,
      });
    }
  });

  it("returns instrument issue for invalid ISIN when attach forced", () => {
    const result = mergeLogbookSaveBodyWithInstrument(
      { symbol: "SAP" },
      {
        attachInstrument: true,
        instrumentSetup: setupFor("SAP", "bank_portfolio", {
          pricingTicker: "SAP.DE",
          isin: "BAD",
        }),
        normalizedSymbol: "SAP",
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("instrument");
      expect(result.issue?.code).toBe("invalid_isin");
    }
  });
});

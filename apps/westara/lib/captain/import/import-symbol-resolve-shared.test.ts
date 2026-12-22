import { describe, expect, it } from "vitest";

import {
  looksLikeTicker,
  normalizeSecurityNameKey,
  remapParsedTransactionSymbol,
  resolveTransactionSymbol,
  suggestCaptainTicker,
} from "@/lib/captain/import/import-symbol-resolve-shared";

const HOLDINGS = [
  {
    symbol: "MSTR",
    name: "MicroStrategy Inc.",
    accountName: "Brokerage",
  },
  {
    symbol: "BTC",
    name: "Bitcoin",
    accountName: "Crypto Wallet",
  },
  {
    symbol: "SAP",
    name: "SAP SE",
    accountName: "Main Bank",
    isin: "DE0007164600",
    wkn: "716460",
  },
];

describe("resolveTransactionSymbol", () => {
  it("uses explicit Symbol column when ticker-like", () => {
    const result = resolveTransactionSymbol({
      symbolRaw: "aapl",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("AAPL");
    expect(result.suggested).toBe(false);
  });

  it("infers ticker from Holdings name", () => {
    const result = resolveTransactionSymbol({
      nameRaw: "MicroStrategy Inc.",
      accountName: "Brokerage",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("MSTR");
    expect(result.inferredFrom).toBe("MicroStrategy Inc.");
    expect(result.suggested).toBe(true);
  });

  it("treats non-ticker Symbol cell as security name", () => {
    const result = resolveTransactionSymbol({
      symbolRaw: "Bitcoin",
      accountName: "Crypto Wallet",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("BTC");
  });

  it("matches normalized holdings names without legal suffix", () => {
    const result = resolveTransactionSymbol({
      nameRaw: "MicroStrategy",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("MSTR");
    expect(result.source).toBe("holdings");
  });

  it("fuzzy-matches partial security names", () => {
    const result = resolveTransactionSymbol({
      nameRaw: "MicroStrat",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("MSTR");
    expect(result.source).toBe("fuzzy_holdings");
  });

  it("resolves symbol from Holdings ISIN column", () => {
    const result = resolveTransactionSymbol({
      isinRaw: "DE0007164600",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("SAP");
    expect(result.source).toBe("holdings_isin");
  });

  it("remaps broker WKN rows onto an existing holding symbol at commit", () => {
    const result = remapParsedTransactionSymbol(
      {
        symbol: "722713",
        wkn: "722713",
        name: "STRATEGY INC. REG.SHARES CLASS A NEW DL-,001",
        accountName: "Volksbank Depot",
      },
      [
        ...HOLDINGS,
        {
          symbol: "MSTR",
          name: "Strategy",
          accountName: "Volksbank Depot",
          wkn: "722713",
        },
      ],
    );

    expect(result).toMatchObject({
      symbol: "MSTR",
      remapped: true,
    });
  });

  it("remaps catalogued WKN to captain ticker without holdings", () => {
    const result = remapParsedTransactionSymbol(
      {
        symbol: "A2QGR3",
        wkn: "A2QGR3",
        name: "TOPICUS.COM REGISTERED SHARES O.N.",
        accountName: "Volksbank Depot",
      },
      [],
    );
    expect(result).toMatchObject({
      symbol: "TOI",
      remapped: true,
    });
  });

  it("remaps catalogued WKN when Symbol column alone holds the WKN", () => {
    const result = remapParsedTransactionSymbol(
      {
        symbol: "851921",
        name: "OCCIDENTAL PETROLEUM",
        accountName: "Depot",
      },
      [],
    );
    expect(result).toMatchObject({
      symbol: "OXY",
      remapped: true,
    });
  });

  it("prefers an existing nickname over a leftover WKN holding", () => {
    const result = resolveTransactionSymbol({
      symbolRaw: "883121",
      wknRaw: "883121",
      isinRaw: "US7475251036",
      holdings: [
        {
          symbol: "883121",
          name: "QUALCOMM",
          accountName: "Depot",
          wkn: "883121",
          isin: "US7475251036",
        },
        {
          symbol: "QUAL",
          name: "Qualcomm",
          accountName: "",
          wkn: "883121",
          isin: "US7475251036",
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("QUAL");
  });

  it("joins an empty-ID QCOM instrument via the WKN catalog", () => {
    const result = resolveTransactionSymbol({
      wknRaw: "883121",
      holdings: [
        {
          symbol: "QCOM",
          name: "Qualcomm",
          accountName: "",
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("QCOM");
    expect(result.source).toBe("holdings_wkn");
  });

  it("remaps Qualcomm WKN onto QCOM even without holdings IDs", () => {
    const result = remapParsedTransactionSymbol(
      {
        symbol: "883121",
        wkn: "883121",
        isin: "US7475251036",
        name: "QUALCOMM INC.",
        accountName: "Depot",
      },
      [],
    );
    expect(result).toMatchObject({
      symbol: "QCOM",
      remapped: true,
    });
  });

  it("resolves symbol when Symbol column contains a WKN", () => {
    const result = resolveTransactionSymbol({
      symbolRaw: "716460",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.symbol).toBe("SAP");
    expect(result.source).toBe("holdings_wkn");
  });

  it("fails with candidates for unknown names", () => {
    const result = resolveTransactionSymbol({
      nameRaw: "Acme Corporation",
      holdings: HOLDINGS,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.candidates).toHaveLength(0);
  });
});

describe("suggestCaptainTicker", () => {
  it("never uses ISIN or a catalogued WKN as the nickname", () => {
    expect(
      suggestCaptainTicker({
        symbol: "883121",
        wkn: "883121",
        isin: "US7475251036",
      }),
    ).toBe("QCOM");
    expect(
      suggestCaptainTicker({
        isin: "US0378331005",
        name: "Apple Inc.",
      }),
    ).toBeNull();
    expect(suggestCaptainTicker({ symbol: "AAPL" })).toBe("AAPL");
    expect(suggestCaptainTicker({ wkn: "A1B2C3" })).toBe("A1B2C3");
  });
});

describe("looksLikeTicker", () => {
  it("accepts tickers and rejects company names", () => {
    expect(looksLikeTicker("MSTR")).toBe(true);
    expect(looksLikeTicker("BRK.B")).toBe(true);
    expect(looksLikeTicker("MicroStrategy")).toBe(false);
    expect(looksLikeTicker("Apple Inc.")).toBe(false);
  });
});

describe("normalizeSecurityNameKey", () => {
  it("strips legal suffixes for matching", () => {
    expect(normalizeSecurityNameKey("MicroStrategy Inc.")).toBe(
      "microstrategy",
    );
    expect(normalizeSecurityNameKey("SAP SE")).toBe("sap");
  });
});

import { describe, expect, it } from "vitest";

import { resolveCoingeckoApiId } from "@/lib/captain/pricing/coingecko-ids-shared";

describe("resolveCoingeckoApiId", () => {
  it("maps BTC.CFD and XBT.CFD to bitcoin, not btc.cfd", () => {
    expect(resolveCoingeckoApiId("BTC.CFD")).toBe("bitcoin");
    expect(resolveCoingeckoApiId("btc.cfd")).toBe("bitcoin");
    expect(resolveCoingeckoApiId("XBT.CFD")).toBe("bitcoin");
    expect(resolveCoingeckoApiId("BTC")).toBe("bitcoin");
  });

  it("strips .CFD for other coins", () => {
    expect(resolveCoingeckoApiId("ETH.CFD")).toBe("ethereum");
    expect(resolveCoingeckoApiId("SOL")).toBe("solana");
  });

  it("keeps a per-symbol hint when present", () => {
    expect(
      resolveCoingeckoApiId(
        "BTC.CFD",
        new Map([["BTC.CFD", "wrapped-bitcoin"]]),
      ),
    ).toBe("wrapped-bitcoin");
  });
});

describe("eToro coin ids (verified 1 Oct 2026)", () => {
  // CRYPTO_TICKERS in etoro-connect-crypto-shared.ts (eToro Money).
  const ETORO_COINS = [
    "BTC",
    "XBT",
    "ETH",
    "SOL",
    "XRP",
    "ADA",
    "DOGE",
    "LTC",
    "BCH",
    "AVAX",
    "DOT",
    "LINK",
    "UNI",
    "ATOM",
    "XLM",
    "NEAR",
    "TON",
    "TRX",
    "SHIB",
    "MATIC",
    "POL",
    "SUI",
    "APT",
    "FIL",
    "AAVE",
    "MKR",
    "BNB",
    "ETC",
    "XMR",
    "ZEC",
  ];

  it("maps every eToro coin except MKR to a verified id", () => {
    const missing = ETORO_COINS.filter((s) => !resolveCoingeckoApiId(s));
    expect(missing).toEqual(["MKR"]);
    expect(resolveCoingeckoApiId("ATOM")).toBe("cosmos");
    expect(resolveCoingeckoApiId("TRX")).toBe("tron");
    expect(resolveCoingeckoApiId("APT")).toBe("aptos");
    expect(resolveCoingeckoApiId("NEAR")).toBe("near");
    expect(resolveCoingeckoApiId("TON")).toBe("the-open-network");
    expect(resolveCoingeckoApiId("POL")).toBe("polygon-ecosystem-token");
  });

  it("never guesses an id from the lower-cased ticker", () => {
    expect(resolveCoingeckoApiId("MKR")).toBeNull();
    expect(resolveCoingeckoApiId("PEPE")).toBeNull();
    expect(resolveCoingeckoApiId("AAPL")).toBeNull();
  });
});

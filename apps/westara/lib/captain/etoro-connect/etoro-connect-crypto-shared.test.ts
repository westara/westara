import { describe, expect, it } from "vitest";
import {
  etoroCryptoBookSymbol,
  etoroCryptoDisplayName,
  etoroCryptoVendorAccountId,
  isEtoroCryptoAccountType,
  parseEtoroCryptoWallets,
  pickLeftoverEtoroCryptoShell,
  shouldCreateEtoroCryptoShell,
} from "@/lib/captain/etoro-connect/etoro-connect-crypto-shared";

describe("parseEtoroCryptoWallets", () => {
  it("keeps native coin qty and drops Trading / Cash / fiat", () => {
    expect(
      parseEtoroCryptoWallets({
        balances: [
          {
            accountId: "btc-wallet-1",
            accountType: "Crypto",
            currency: "BTC",
            balance: 0.42,
            displayBalance: 38_000,
            equityDetails: {
              spendableBalance: 0.41,
              balance: 0.42,
              spendableBalanceInFiat: 37_100,
              fiatConversionCurrency: "USD",
            },
          },
          {
            accountId: "eth-1",
            accountType: "crypto",
            currency: "eth",
            equityDetails: { spendableBalance: 2.5 },
          },
          {
            accountId: "trading-1",
            accountType: "Trading",
            currency: "USD",
            equityDetails: { available: 700.5 },
          },
          {
            accountId: "cash-1",
            accountType: "Cash",
            currency: "EUR",
            equityDetails: { available: 120 },
          },
        ],
      }),
    ).toEqual([
      {
        vendorAccountId: "crypto:btc-wallet-1",
        symbol: "BTC",
        quantity: 0.41,
        fiatValue: 37_100,
        fiatCurrency: "USD",
        amountConfirmed: true,
      },
      {
        vendorAccountId: "crypto:eth-1",
        symbol: "ETH",
        quantity: 2.5,
        fiatValue: null,
        fiatCurrency: null,
        amountConfirmed: true,
      },
    ]);
  });

  it("drops the wallet when spendableBalance is missing", () => {
    expect(
      parseEtoroCryptoWallets({
        balances: [
          {
            accountId: "btc-locked",
            accountType: "Crypto",
            currency: "BTC",
            balance: 0.42,
            equityDetails: {
              balance: 0.42,
              totalBalance: 0.5,
              spendableBalanceInFiat: 38_000,
              fiatConversionCurrency: "USD",
            },
          },
        ],
      }),
    ).toEqual([]);
  });

  it("does not treat fiat displayBalance as coin quantity", () => {
    expect(
      parseEtoroCryptoWallets({
        balances: [
          {
            accountId: "btc-1",
            accountType: "Crypto",
            currency: "USD",
            balance: 38_000,
            displayBalance: 38_000,
          },
        ],
      }),
    ).toEqual([]);
  });

  it("normalizes XBT and keeps by-type rows without accountType", () => {
    expect(
      parseEtoroCryptoWallets(
        {
          accountId: 100000,
          currency: "xbt",
          equityDetails: { spendableBalance: 0.01 },
        },
        { assumeCrypto: true },
      ),
    ).toEqual([
      {
        vendorAccountId: "crypto:100000",
        symbol: "BTC",
        quantity: 0.01,
        fiatValue: null,
        fiatCurrency: null,
        amountConfirmed: true,
      },
    ]);
  });
});

describe("crypto shell helpers", () => {
  it("maps tickers and vendor ids", () => {
    expect(isEtoroCryptoAccountType("Crypto")).toBe(true);
    expect(etoroCryptoBookSymbol("btc")).toBe("BTC");
    expect(etoroCryptoBookSymbol("XBT")).toBe("BTC");
    expect(etoroCryptoBookSymbol("ETH")).toBe("ETH");
    expect(etoroCryptoBookSymbol("USD")).toBeNull();
    expect(etoroCryptoBookSymbol("JPY")).toBeNull();
    expect(etoroCryptoVendorAccountId("abc", "BTC")).toBe("crypto:abc");
    expect(etoroCryptoDisplayName("ETH")).toBe("eToro · ETH");
    expect(shouldCreateEtoroCryptoShell(0.41)).toBe(true);
    expect(shouldCreateEtoroCryptoShell(0)).toBe(false);
  });

  it("reuses a leftover BTC exchange named eToro · BTC", () => {
    expect(
      pickLeftoverEtoroCryptoShell({
        symbol: "BTC",
        takenIds: new Set(),
        shells: [
          {
            id: "ex-1",
            name: "eToro · BTC",
            accountType: "btc_exchange",
            institutionName: "eToro",
          },
          {
            id: "giro",
            name: "eToro · EUR",
            accountType: "bank_cash",
            institutionName: "eToro",
          },
        ],
      }),
    ).toBe("ex-1");
  });

  it("does not steal a live sibling exchange already mapped", () => {
    expect(
      pickLeftoverEtoroCryptoShell({
        symbol: "BTC",
        takenIds: new Set(["ex-1"]),
        shells: [
          {
            id: "ex-1",
            name: "eToro · BTC",
            accountType: "btc_exchange",
            institutionName: "eToro",
          },
        ],
      }),
    ).toBeNull();
  });

  it("does not steal a manual BTC exchange", () => {
    expect(
      pickLeftoverEtoroCryptoShell({
        symbol: "BTC",
        takenIds: new Set(),
        shells: [
          {
            id: "kraken",
            name: "Kraken",
            accountType: "btc_exchange",
            institutionName: "Kraken",
          },
        ],
      }),
    ).toBeNull();
  });
});

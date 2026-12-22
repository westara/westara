import { describe, expect, it } from "vitest";
import {
  combineEtoroCashSkipReasons,
  etoroCashBalanceForVendor,
  etoroCashBookSymbol,
  etoroCashDisplayName,
  etoroCashSkipFromHttpStatus,
  etoroCashUniqueDisplayName,
  etoroCashVendorAccountId,
  etoroTradingVendorAccountId,
  isEtoroCashAccountType,
  isEtoroTradingAccountType,
  mergeEtoroCashSources,
  parseEtoroCashAccountListing,
  parseEtoroCashAccountListingResult,
  parseEtoroCashBalances,
  parseEtoroTradingAvailableBalances,
  pickLeftoverEtoroCashShell,
  shouldCreateEtoroCashShell,
  shouldFetchEtoroCashPerAccount,
} from "@/lib/captain/etoro-connect/etoro-connect-cash-shared";

const payload = {
  balances: [
    {
      accountId: "cash-eur-1",
      accountType: "Cash",
      currency: "EUR",
      balance: 1200.5,
      equityDetails: { available: 1200.25, frozenCash: 20.25 },
    },
    {
      accountId: "trading-1",
      accountType: "Trading",
      currency: "USD",
      balance: 50_000,
      equityDetails: { available: 2100 },
    },
    {
      accountId: "cash-usd-1",
      accountType: "cash",
      currency: "usd",
      equityDetails: { spendableBalance: 40 },
    },
    {
      accountType: "Cash",
      currency: "JPY",
      balance: 1000,
    },
    {
      accountId: "cash-zero",
      accountType: "Cash",
      currency: "GBP",
      equityDetails: { available: 0 },
    },
  ],
};

describe("parseEtoroCashBalances", () => {
  it("keeps Cash rows and spendable, drops Trading and unknown FX", () => {
    expect(parseEtoroCashBalances(payload)).toEqual([
      {
        vendorAccountId: "cash-eur-1",
        currency: "EUR",
        symbol: "EUR",
        available: 1200.25,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "cash-eur-1",
      },
      {
        vendorAccountId: "cash-usd-1",
        currency: "USD",
        symbol: "USD",
        available: 40,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "cash-usd-1",
      },
      {
        vendorAccountId: "cash-zero",
        currency: "GBP",
        symbol: "GBP",
        available: 0,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "cash-zero",
      },
    ]);
  });

  it("falls back to Cash balance when equityDetails is missing", () => {
    expect(
      parseEtoroCashBalances({
        balances: [
          { accountId: 99, accountType: "Cash", currency: "CHF", balance: 12 },
        ],
      }),
    ).toEqual([
      {
        vendorAccountId: "99",
        currency: "CHF",
        symbol: "CHF",
        available: 12,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "99",
      },
    ]);
  });

  it("parses a single Cash account object", () => {
    expect(
      parseEtoroCashBalances({
        accountId: "cash-1",
        accountType: "Cash",
        currency: "EUR",
        equityDetails: { available: 9.5 },
      }),
    ).toEqual([
      {
        vendorAccountId: "cash-1",
        currency: "EUR",
        symbol: "EUR",
        available: 9.5,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "cash-1",
      },
    ]);
  });

  it("parses Trading available cash and ignores portfolio total", () => {
    expect(
      parseEtoroTradingAvailableBalances({
        balances: [
          {
            accountId: "real-1",
            accountType: "Trading",
            currency: "USD",
            balance: 50_000.25,
            displayBalance: 100_000.5,
            totalBalance: 100_000.5,
            equityDetails: {
              available: 700.5,
              totalUsedMargin: 50_000.25,
              currentPNL: 49_000.25,
            },
          },
          {
            accountId: "cash-eur-1",
            accountType: "Cash",
            currency: "EUR",
            equityDetails: { available: 1200.25 },
          },
        ],
      }),
    ).toEqual([
      {
        vendorAccountId: "trading:real-1",
        currency: "USD",
        symbol: "USD",
        available: 700.5,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "trading:real-1",
      },
    ]);
  });

  it("adds cash reserved for a pending order and ignores position margin", () => {
    expect(
      parseEtoroTradingAvailableBalances({
        balances: [
          {
            accountId: "real-1",
            accountType: "Trading",
            currency: "USD",
            balance: 50_000.25,
            totalBalance: 100_000.5,
            equityDetails: {
              available: 700.5,
              frozenCash: 250,
              totalUsedMargin: 50_000.25,
              currentPNL: 49_000.25,
            },
          },
        ],
      }),
    ).toEqual([
      {
        vendorAccountId: "trading:real-1",
        currency: "USD",
        symbol: "USD",
        available: 950.5,
        frozenCash: 250,
        amountConfirmed: true,
        sourceVendorAccountId: "trading:real-1",
      },
    ]);
  });

  it("keeps spendable cash when frozenCash is missing, zero, or negative", () => {
    const booked = (frozenCash?: number) =>
      parseEtoroTradingAvailableBalances({
        balances: [
          {
            accountId: "real-1",
            accountType: "Trading",
            currency: "USD",
            equityDetails:
              frozenCash == null
                ? { available: 100 }
                : { available: 100, frozenCash },
          },
        ],
      });
    expect(booked()).toEqual([
      expect.objectContaining({ available: 100, frozenCash: 0 }),
    ]);
    expect(booked(0)).toEqual([
      expect.objectContaining({ available: 100, frozenCash: 0 }),
    ]);
    expect(booked(-5)).toEqual([
      expect.objectContaining({ available: 100, frozenCash: 0 }),
    ]);
  });

  it("does not treat Trading balance as cash when equityDetails.available is missing", () => {
    expect(
      parseEtoroTradingAvailableBalances({
        balances: [
          {
            accountId: "real-1",
            accountType: "Trading",
            currency: "USD",
            balance: 50_000.25,
            equityDetails: { frozenCash: 400, totalUsedMargin: 50_000.25 },
          },
        ],
      }),
    ).toEqual([]);
  });

  it("keeps by-type Trading rows when accountType is omitted", () => {
    expect(
      parseEtoroTradingAvailableBalances(
        {
          accountId: 9745,
          currency: "usd",
          equityDetails: { available: 700.5 },
        },
        { assumeTrading: true },
      ),
    ).toEqual([
      {
        vendorAccountId: "trading:9745",
        currency: "USD",
        symbol: "USD",
        available: 700.5,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "trading:9745",
      },
    ]);
  });

  it("uses currency as vendor id when accountId is missing", () => {
    expect(
      parseEtoroCashBalances([
        { accountType: "Cash", currency: "EUR", balance: 1 },
      ]),
    ).toEqual([
      {
        vendorAccountId: "cash:EUR",
        currency: "EUR",
        symbol: "EUR",
        available: 1,
        frozenCash: 0,
        amountConfirmed: true,
        sourceVendorAccountId: "cash:EUR",
      },
    ]);
  });
});

describe("parseEtoroCashAccountListing", () => {
  it("reads Money cash accounts without accountType and skips blocked", () => {
    expect(
      parseEtoroCashAccountListing({
        accounts: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            currency: "GBP",
            status: "Active",
            bankAccount: {
              identifiers: [{ type: "iban", value: "GB82WEST12345698765432" }],
            },
          },
          { id: "blocked-1", currency: "EUR", status: "Blocked" },
          { id: "aud-1", currency: "AUD", status: "Active" },
        ],
        eligibilityStatus: "IbanEligible",
      }),
    ).toEqual([
      {
        vendorAccountId: "00000000-0000-4000-8000-000000000001",
        currency: "GBP",
        symbol: "GBP",
        iban: "GB82WEST12345698765432",
      },
    ]);
    expect(
      parseEtoroCashAccountListingResult({
        accounts: [{ id: "aud-1", currency: "AUD", status: "Active" }],
      }).droppedCurrencies,
    ).toEqual(["AUD"]);
  });
});

describe("mergeEtoroCashSources", () => {
  it("keeps listing ids and overlays spendable from balances", () => {
    expect(
      mergeEtoroCashSources({
        listing: [
          {
            vendorAccountId: "cash-eur-1",
            currency: "EUR",
            symbol: "EUR",
            iban: "DE00",
          },
        ],
        balances: [
          {
            vendorAccountId: "cash:EUR",
            currency: "EUR",
            symbol: "EUR",
            available: 1200.25,
            amountConfirmed: true,
          },
        ],
      }),
    ).toEqual([
      {
        vendorAccountId: "cash-eur-1",
        currency: "EUR",
        symbol: "EUR",
        available: 1200.25,
        iban: "DE00",
        amountConfirmed: true,
        sourceVendorAccountId: "cash:EUR",
      },
    ]);
  });

  it("does not stamp one EUR balance onto two listing shells", () => {
    const merged = mergeEtoroCashSources({
      listing: [
        {
          vendorAccountId: "listed-a",
          currency: "EUR",
          symbol: "EUR",
          iban: null,
        },
        {
          vendorAccountId: "listed-b",
          currency: "EUR",
          symbol: "EUR",
          iban: null,
        },
      ],
      balances: [
        {
          vendorAccountId: "cash:EUR",
          currency: "EUR",
          symbol: "EUR",
          available: 1200.25,
          amountConfirmed: true,
        },
      ],
    });
    expect(merged).toHaveLength(2);
    expect(merged.every((row) => row.available === 0)).toBe(true);
    expect(merged.every((row) => row.amountConfirmed === false)).toBe(true);
    expect(merged.map((row) => row.vendorAccountId).sort()).toEqual([
      "listed-a",
      "listed-b",
    ]);
  });

  it("keeps Trading available cash when Money listing is empty", () => {
    expect(
      mergeEtoroCashSources({
        listing: [],
        balances: [],
        trading: [
          {
            vendorAccountId: "trading:real-1",
            currency: "USD",
            symbol: "USD",
            available: 700.5,
            amountConfirmed: true,
          },
        ],
      }),
    ).toEqual([
      {
        vendorAccountId: "trading:real-1",
        currency: "USD",
        symbol: "USD",
        available: 700.5,
        amountConfirmed: true,
        sourceVendorAccountId: "trading:real-1",
      },
    ]);
  });

  it("keeps Trading available next to a Money listing shell", () => {
    const merged = mergeEtoroCashSources({
      listing: [
        {
          vendorAccountId: "listed-eur",
          currency: "EUR",
          symbol: "EUR",
          iban: "DE00",
        },
      ],
      balances: [],
      trading: [
        {
          vendorAccountId: "trading:real-1",
          currency: "USD",
          symbol: "USD",
          available: 700.5,
          amountConfirmed: true,
        },
      ],
    });
    expect(merged.map((row) => row.vendorAccountId).sort()).toEqual([
      "listed-eur",
      "trading:real-1",
    ]);
    expect(
      merged.find((row) => row.vendorAccountId === "trading:real-1")?.available,
    ).toBe(700.5);
  });

  it("keeps a listing shell at 0 when balances has no match", () => {
    expect(
      mergeEtoroCashSources({
        listing: [
          {
            vendorAccountId: "listed-gbp",
            currency: "GBP",
            symbol: "GBP",
            iban: null,
          },
        ],
        balances: [],
      }),
    ).toEqual([
      {
        vendorAccountId: "listed-gbp",
        currency: "GBP",
        symbol: "GBP",
        available: 0,
        iban: null,
        amountConfirmed: false,
        sourceVendorAccountId: "listed-gbp",
      },
    ]);
  });
});

describe("cash shell helpers", () => {
  it("accepts logbook cash symbols only", () => {
    expect(isEtoroTradingAccountType("Trading")).toBe(true);
    expect(isEtoroCashAccountType("Cash")).toBe(true);
    expect(etoroTradingVendorAccountId("real-1", "USD")).toBe("trading:real-1");
    expect(etoroTradingVendorAccountId("trading:real-1", "USD")).toBe(
      "trading:real-1",
    );
    expect(etoroCashBookSymbol("eur")).toBe("EUR");
    expect(etoroCashBookSymbol("GBP")).toBe("GBP");
    expect(etoroCashBookSymbol("JPY")).toBeNull();
    expect(etoroCashBookSymbol("BTC")).toBeNull();
    expect(isEtoroCashAccountType("Cash")).toBe(true);
    expect(isEtoroCashAccountType("Trading")).toBe(false);
  });

  it("does not create a new zero shell", () => {
    expect(shouldCreateEtoroCashShell(0)).toBe(false);
    expect(shouldCreateEtoroCashShell(0.01)).toBe(true);
    expect(shouldCreateEtoroCashShell(-25)).toBe(true);
  });

  it("maps vendor HTTP to a cash skip reason", () => {
    expect(etoroCashSkipFromHttpStatus(403)).toBe("scope");
    expect(etoroCashSkipFromHttpStatus(401)).toBe("scope");
    expect(etoroCashSkipFromHttpStatus(404)).toBe("empty");
    expect(etoroCashSkipFromHttpStatus(500)).toBe("error");
    expect(combineEtoroCashSkipReasons(["empty", "error"])).toBe("error");
    expect(combineEtoroCashSkipReasons(["empty", "scope"])).toBe("scope");
    expect(combineEtoroCashSkipReasons([null, "empty"])).toBe("empty");
    expect(combineEtoroCashSkipReasons(["unsupported", "empty"])).toBe(
      "unsupported",
    );
  });

  it("accepts a single same-currency per-account row when accountId is null", () => {
    expect(
      etoroCashBalanceForVendor(
        [
          {
            vendorAccountId: "cash:EUR",
            currency: "EUR",
            symbol: "EUR",
            available: 42,
            amountConfirmed: true,
          },
        ],
        "listed-uuid",
        "EUR",
      )?.available,
    ).toBe(42);
    expect(
      etoroCashBalanceForVendor(
        [
          {
            vendorAccountId: "cash:USD",
            currency: "USD",
            symbol: "USD",
            available: 9,
            amountConfirmed: true,
          },
        ],
        "listed-uuid",
        "EUR",
      ),
    ).toBeNull();
  });

  it("reuses a leftover eToro Giro by name and currency", () => {
    expect(
      pickLeftoverEtoroCashShell({
        currency: "EUR",
        iban: null,
        takenIds: new Set(),
        shells: [
          {
            id: "left-1",
            name: "eToro · EUR",
            nativeCurrency: "EUR",
            iban: null,
            institutionName: "eToro",
          },
        ],
      }),
    ).toBe("left-1");
    expect(
      pickLeftoverEtoroCashShell({
        currency: "EUR",
        iban: null,
        takenIds: new Set(["left-1"]),
        shells: [
          {
            id: "left-1",
            name: "eToro · EUR",
            nativeCurrency: "EUR",
            iban: null,
            institutionName: "eToro",
          },
        ],
      }),
    ).toBeNull();
  });

  it("does not steal an AIS or manual Giro that shares the eToro Money IBAN", () => {
    const sharedIban = "DE89370400440532013000";
    expect(
      pickLeftoverEtoroCashShell({
        currency: "EUR",
        iban: sharedIban,
        takenIds: new Set(),
        shells: [
          {
            id: "ais-giro",
            name: "VR Bank Giro",
            nativeCurrency: "EUR",
            iban: sharedIban,
            institutionName: "VR Bank",
          },
        ],
      }),
    ).toBeNull();
    expect(
      pickLeftoverEtoroCashShell({
        currency: "EUR",
        iban: sharedIban,
        takenIds: new Set(),
        shells: [
          {
            id: "ais-giro",
            name: "VR Bank Giro",
            nativeCurrency: "EUR",
            iban: sharedIban,
            institutionName: "VR Bank",
          },
          {
            id: "left-1",
            name: "eToro · EUR",
            nativeCurrency: "EUR",
            iban: sharedIban,
            institutionName: "eToro",
          },
        ],
      }),
    ).toBe("left-1");
  });

  it("skips per-account GET when balances already reported the id", () => {
    const listingIds = new Set(["listed-eur"]);
    const parsedBalanceIds = new Set(["listed-eur"]);
    expect(
      shouldFetchEtoroCashPerAccount({
        row: {
          vendorAccountId: "listed-eur",
          currency: "EUR",
          symbol: "EUR",
          available: 0,
          amountConfirmed: true,
        },
        listingIds,
        parsedBalanceIds,
      }),
    ).toBe(false);
    expect(
      shouldFetchEtoroCashPerAccount({
        row: {
          vendorAccountId: "listed-eur",
          currency: "EUR",
          symbol: "EUR",
          available: 0,
          amountConfirmed: false,
          sourceVendorAccountId: "listed-eur",
        },
        listingIds,
        parsedBalanceIds: new Set(),
      }),
    ).toBe(true);
  });

  it("names Giro shells eToro · CCY and uniquifies collisions", () => {
    expect(etoroCashDisplayName("eur")).toBe("eToro · EUR");
    expect(
      etoroCashUniqueDisplayName({
        currency: "EUR",
        vendorAccountId: "abc-1234",
        takenNames: ["eToro · EUR"],
      }),
    ).toBe("eToro · EUR · 1234");
    expect(etoroCashVendorAccountId(null, "USD")).toBe("cash:USD");
  });
});

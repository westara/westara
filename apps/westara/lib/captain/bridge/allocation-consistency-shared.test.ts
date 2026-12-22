import { describe, expect, it } from "vitest";

import {
  buildAccountsNetWorthRing,
  filterAccountsByRingGroup,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import { formatBarAllocationLine } from "@/lib/captain/bridge/bar-allocation-copy-shared";
import { bridgeAccountLiveMarksFromRows } from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  allocateAssetClasses,
  computeTreasuryBreakdown,
} from "@/lib/captain/bridge/treasury-shared";
import { formatPercentPoints } from "@/lib/captain/core/formatters";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

/**
 * Synthetic eToro book. Equal sleeves so independent 1-decimal rounding
 * would print 33,3 + 33,3 + 33,3 = 99,9. Largest remainder must print 100,0.
 * The broker BTC must leave Anlagen and join the wallet.
 */
const ETORO_BTC = 7_000;
const WALLET_BTC = 3_000;
const ETORO_EQUITY = 10_000;
const CASH = 10_000;

const holdings = [
  {
    accountId: "etoro",
    symbol: "AAPL",
    assetClass: "us_equity",
    marketValue: ETORO_EQUITY,
  },
  {
    accountId: "etoro",
    symbol: "BTC",
    assetClass: "us_equity",
    marketValue: ETORO_BTC,
  },
  {
    accountId: "wallet",
    symbol: "BTC",
    assetClass: "bitcoin",
    marketValue: WALLET_BTC,
  },
  {
    accountId: "giro",
    symbol: "EUR",
    assetClass: "cash",
    marketValue: CASH,
  },
];

describe("shared asset-class allocation", () => {
  it("gives the top bar and the Konten ring the same buckets and percents", () => {
    const allocation = allocateAssetClasses(holdings);
    const treasury = computeTreasuryBreakdown(holdings);
    const marks = Object.fromEntries(
      Object.entries(bridgeAccountLiveMarksFromRows(holdings)).map(
        ([id, mark]) => [
          id,
          {
            value: mark.value,
            cash: mark.cash ?? 0,
            invested: mark.invested ?? 0,
            btc: mark.btc ?? 0,
          },
        ],
      ),
    );
    const rows = [
      {
        id: "giro",
        accountType: "bank_cash",
        totalValue: CASH,
      },
      {
        id: "etoro",
        accountType: "bank_portfolio",
        totalValue: ETORO_EQUITY + ETORO_BTC,
      },
      {
        id: "wallet",
        accountType: "btc_wallet",
        totalValue: WALLET_BTC,
      },
      {
        id: "home",
        accountType: "home",
        totalValue: 400_000,
        includeInTotal: false,
      },
    ];
    const ring = buildAccountsNetWorthRing(rows, {
      moduleEnabled: true,
      marketBook: {
        marketAum: allocation.total,
        cashAum: allocation.cashValue,
        investedAum: allocation.securitiesValue + allocation.bitcoinValue,
        btcAum: allocation.bitcoinValue,
        marks,
      },
    });

    expect(allocation.total).toBe(30_000);
    expect(ring.total).toBe(allocation.total);
    expect(treasury.totalAum).toBe(allocation.total);
    expect(treasury.cashValue).toBe(CASH);
    expect(treasury.equitiesValue).toBe(ETORO_EQUITY);
    expect(treasury.btcValue).toBe(ETORO_BTC + WALLET_BTC);
    expect(marks.etoro?.btc).toBe(ETORO_BTC);
    expect(marks.etoro?.invested).toBe(ETORO_EQUITY + ETORO_BTC);

    const investments = ring.groups.find(
      (group) => group.group === "investments",
    );
    const cash = ring.groups.find((group) => group.group === "cash");
    const bitcoin = ring.groups.find((group) => group.group === "bitcoin");
    expect(investments?.net).toBe(treasury.equitiesValue);
    expect(cash?.net).toBe(treasury.cashValue);
    expect(bitcoin?.net).toBe(treasury.btcValue);
    expect(investments?.pctPoints).toBe(treasury.equitiesPct);
    expect(cash?.pctPoints).toBe(treasury.cashPct);
    expect(bitcoin?.pctPoints).toBe(treasury.btcPct);
    expect(treasury.equitiesPct).toBe(33.4);
    expect(treasury.cashPct).toBe(33.3);
    expect(treasury.btcPct).toBe(33.3);
    expect(
      Math.round(
        (treasury.equitiesPct + treasury.cashPct + treasury.btcPct) * 10,
      ),
    ).toBe(1000);
    expect(ring.groups.some((group) => group.group === "illiquid")).toBe(false);

    const de = formatLocaleForUiLocale("de");
    const bar = formatBarAllocationLine(
      treasury,
      "{equities} Anlagen · {cash} {cashLabel} · {btc} Bitcoin",
      "Bargeld",
      de,
    );
    const ringLine = [investments, cash, bitcoin]
      .map((group) => formatPercentPoints(group?.pctPoints ?? 0, de))
      .join(" · ");
    expect(bar).toBe(
      "33,4\u00a0% Anlagen · 33,3\u00a0% Bargeld · 33,3\u00a0% Bitcoin",
    );
    expect(ringLine).toBe(
      bar
        .replace(" Anlagen", "")
        .replace(" Bargeld", "")
        .replace(" Bitcoin", ""),
    );

    expect(
      filterAccountsByRingGroup(rows, "bitcoin", { marks }).map(
        (row) => row.id,
      ),
    ).toEqual(["etoro", "wallet"]);
    expect(
      filterAccountsByRingGroup(rows, "investments", { marks }).map(
        (row) => row.id,
      ),
    ).toEqual(["etoro"]);
  });
});

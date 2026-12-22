import { describe, expect, it } from "vitest";

import { BANK_AIS_DEPOT_HOLDING_NOTE } from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import {
  actualLooksLikeBookedSale,
  actualLooksLikeSecuritiesSettlement,
  brokerCashSnapshotAsOfByDepot,
  detectBookedSalesStillHeld,
  detectCrossMonthValuta,
  detectPendingSettlement,
  emptyCrossMonthValuta,
  emptyPendingSettlementSnapshot,
  isSecuritiesSettlementText,
  type OpenHoldingForSettlement,
  omitTradesCoveredByBrokerCash,
  pendingSettlementWhisperKind,
  shouldShowBookedSalesStillHeld,
  shouldShowPendingSettlementWhisper,
  tradeCashEffect,
} from "@/lib/captain/bridge/pending-settlement-shared";

const asOf = "2026-08-31";

function trade(
  overrides: Partial<
    Parameters<typeof detectPendingSettlement>[0]["trades"][number]
  > & {
    id: string;
  },
) {
  return {
    accountId: "depot",
    date: "2026-08-29",
    symbol: "QCOM",
    name: "QUALCOMM",
    transactionType: "buy" as const,
    amountEur: 2500,
    quantity: 10,
    price: 250,
    accountType: "bank_portfolio",
    institutionKey: "vr-login",
    ...overrides,
  };
}

function actual(
  overrides: Partial<
    Parameters<typeof detectPendingSettlement>[0]["actuals"][number]
  > & {
    id: string;
  },
) {
  return {
    accountId: "giro",
    date: "2026-08-31",
    payee: "Musterbank eG Wertpapierabrechnung Sondervermögen",
    amount: 2500,
    flow: "expense" as const,
    institutionKey: "vr-login",
    ...overrides,
  };
}

describe("securities settlement identity", () => {
  it("recognizes German Giro Abrechnung text", () => {
    expect(
      isSecuritiesSettlementText(
        "Musterbank eG Wertpapierabrechnung Sondervermögen",
      ),
    ).toBe(true);
    expect(isSecuritiesSettlementText("REWE SAGT DANKE")).toBe(false);
  });

  it("treats ISIN / WKN in purpose as settlement", () => {
    expect(
      actualLooksLikeSecuritiesSettlement(
        actual({
          id: "a1",
          payee: "Kauf ISIN US7475251036 QUALCOMM",
        }),
      ),
    ).toBe(true);
  });
});

describe("detectPendingSettlement", () => {
  it("flags a recent buy with no matching Giro booking", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [trade({ id: "t1" })],
      actuals: [],
    });
    expect(snapshot.tradeCount).toBe(1);
    expect(snapshot.unsettledCashDelta).toBe(-2500);
    expect(pendingSettlementWhisperKind(snapshot)).toBe("buy");
    expect(shouldShowPendingSettlementWhisper(snapshot)).toBe(true);
    expect(snapshot.citations[0]?.label).toBe("QCOM · 2026-08-29");
  });

  it("clears when Wertpapierabrechnung matches amount and date", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [trade({ id: "t1" })],
      actuals: [actual({ id: "a1" })],
    });
    expect(snapshot).toEqual(emptyPendingSettlementSnapshot(asOf));
  });

  it("does not match a grocery of the same amount", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [trade({ id: "t1" })],
      actuals: [
        actual({
          id: "a1",
          payee: "REWE SAGT DANKE",
        }),
      ],
    });
    expect(snapshot.tradeCount).toBe(1);
    expect(snapshot.unsettledCashDelta).toBe(-2500);
  });

  it("matches when the payee names the instrument even without Abrechnung", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [trade({ id: "t1" })],
      actuals: [
        actual({
          id: "a1",
          payee: "Kauf QUALCOMM 10 Stk",
        }),
      ],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("ignores Open Banking snapshot Kaufs", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          notes: BANK_AIS_DEPOT_HOLDING_NOTE,
        }),
      ],
      actuals: [],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("ignores cash-symbol logbook rows", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          symbol: "EUR",
          accountType: "bank_cash",
        }),
      ],
      actuals: [],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("does not match across different bank logins", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [trade({ id: "t1", institutionKey: "vr-login" })],
      actuals: [
        actual({
          id: "a1",
          institutionKey: "ing-login",
        }),
      ],
    });
    expect(snapshot.tradeCount).toBe(1);
  });

  it("matches one login even when the display names differ", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          institutionKey: "vr bank",
          institutionLoginId: "login-1",
        }),
      ],
      actuals: [
        actual({
          id: "a1",
          institutionKey: "vr regionalbank eg",
          institutionLoginId: "login-1",
        }),
      ],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("keeps two logins apart when they share a bank name", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          institutionKey: "deutsche bank",
          institutionLoginId: "login-a",
        }),
      ],
      actuals: [
        actual({
          id: "a1",
          institutionKey: "deutsche bank",
          institutionLoginId: "login-b",
        }),
      ],
    });
    expect(snapshot.tradeCount).toBe(1);
  });

  it("still matches a file-imported depot to that bank's Giro by name", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          institutionKey: "ing",
          institutionLoginId: null,
        }),
      ],
      actuals: [
        actual({
          id: "a1",
          institutionKey: "ing",
          institutionLoginId: "login-ing",
        }),
      ],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("does not clear a broker sell against another bank's Giro", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          transactionType: "sell",
          amountEur: 15000.5,
          quantity: 10,
          price: 1500.05,
          institutionKey: "etoro",
          institutionLoginId: null,
        }),
      ],
      actuals: [
        actual({
          id: "a1",
          amount: 15000.5,
          flow: "income",
          institutionKey: "vr bank",
          institutionLoginId: "vr-1",
        }),
      ],
    });
    expect(snapshot.tradeCount).toBe(1);
    expect(snapshot.unsettledCashDelta).toBe(15000.5);
  });

  it("matches T+2 settlement on the same login", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [trade({ id: "t1", date: "2026-08-27" })],
      actuals: [actual({ id: "a1", date: "2026-08-31" })],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("flags an unmatched sell as cash not yet credited", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          transactionType: "sell",
          amountEur: 1800,
          quantity: 5,
          price: 360,
        }),
      ],
      actuals: [],
    });
    expect(snapshot.unsettledCashDelta).toBe(1800);
    expect(pendingSettlementWhisperKind(snapshot)).toBe("sell");
  });

  it("hides amounts below the materiality floor", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          amountEur: 12,
          quantity: 1,
          price: 12,
        }),
      ],
      actuals: [],
    });
    expect(shouldShowPendingSettlementWhisper(snapshot)).toBe(false);
    expect(snapshot.tradeCount).toBe(0);
  });

  it("ignores trades older than the lookback window", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [trade({ id: "t1", date: "2026-08-20" })],
      actuals: [],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("folds Spesen into the expected Giro debit", () => {
    expect(
      tradeCashEffect(
        trade({
          id: "t1",
          amountEur: 1000,
          quantity: 10,
          price: 100,
          feeBase: 5,
        }),
      ),
    ).toBe(-1005);
  });

  it("uses net kind when unmatched buys and sells mix", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({ id: "buy", amountEur: 2000, quantity: 8, price: 250 }),
        trade({
          id: "sell",
          transactionType: "sell",
          symbol: "SOFI",
          amountEur: 400,
          quantity: 20,
          price: 20,
        }),
      ],
      actuals: [],
    });
    expect(snapshot.unsettledCashDelta).toBe(-1600);
    expect(pendingSettlementWhisperKind(snapshot)).toBe("net");
  });

  it("matches two same-day buys against one bundled Abrechnung", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          symbol: "QCOM",
          amountEur: 1000,
          quantity: 4,
          price: 250,
        }),
        trade({
          id: "t2",
          symbol: "SOFI",
          name: "SoFi",
          amountEur: 1500,
          quantity: 75,
          price: 20,
        }),
      ],
      actuals: [actual({ id: "a1", amount: 2500 })],
    });
    expect(snapshot.tradeCount).toBe(0);
  });

  it("does not bundle a grocery of the combined amount", () => {
    const snapshot = detectPendingSettlement({
      asOf,
      trades: [
        trade({
          id: "t1",
          amountEur: 1000,
          quantity: 4,
          price: 250,
        }),
        trade({
          id: "t2",
          symbol: "SOFI",
          amountEur: 1500,
          quantity: 75,
          price: 20,
        }),
      ],
      actuals: [actual({ id: "a1", amount: 2500, payee: "REWE SAGT DANKE" })],
    });
    expect(snapshot.tradeCount).toBe(2);
    expect(snapshot.unsettledCashDelta).toBe(-2500);
  });
});

describe("broker cash snapshot coverage", () => {
  it("covers the parent depot and a child book from every cash shell", () => {
    const asOfByDepot = brokerCashSnapshotAsOfByDepot({
      shells: [
        {
          depotAccountId: "etoro-depot",
          shellAccountId: "cash-eur",
          shellAccountType: "bank_cash",
        },
        {
          depotAccountId: "etoro-depot",
          shellAccountId: "cash-usd",
          shellAccountType: "bank_cash",
        },
        {
          depotAccountId: "etoro-depot",
          shellAccountId: "copy-book",
          shellAccountType: "bank_portfolio",
        },
      ],
      snapshotAsOfByCashAccount: new Map([
        ["cash-eur", "2026-09-20"],
        ["cash-usd", "2026-09-23"],
      ]),
    });
    expect(asOfByDepot.get("etoro-depot")).toBe("2026-09-23");
    expect(asOfByDepot.get("copy-book")).toBe("2026-09-23");
  });

  it("drops a sell once that login's cash snapshot is on or after the trade", () => {
    const sell = trade({
      id: "t1",
      accountId: "etoro-depot",
      date: "2026-09-20",
      transactionType: "sell",
      amountEur: 15000.5,
    });
    const covered = omitTradesCoveredByBrokerCash(
      [sell],
      new Map([["etoro-depot", "2026-09-23"]]),
    );
    expect(covered).toEqual([]);
    const stale = omitTradesCoveredByBrokerCash(
      [sell],
      new Map([["etoro-depot", "2026-09-19"]]),
    );
    expect(stale).toEqual([sell]);
    const otherBank = omitTradesCoveredByBrokerCash(
      [sell],
      new Map([["vr-depot", "2026-09-23"]]),
    );
    expect(otherBank).toEqual([sell]);
  });
});

describe("detectCrossMonthValuta", () => {
  const monthStart = "2026-08-01";
  const nextMonthStart = "2026-09-01";

  it("names a prior-month buy booked on Giro this month", () => {
    const valuta = detectCrossMonthValuta({
      monthStart,
      nextMonthStart,
      asOf,
      trades: [
        trade({
          id: "t1",
          date: "2026-07-30",
          symbol: "AMZN",
          name: "Amazon",
          amountEur: 4988.4,
          quantity: 25,
          price: 198.6,
        }),
      ],
      actuals: [
        actual({
          id: "a1",
          date: "2026-08-03",
          amount: 4988.4,
          payee:
            "WERTPAPIERABRECHNUNG KAUF WKN 906866 / US0231351067 AMAZON.COM INC.",
        }),
      ],
    });
    expect(valuta.amount).toBe(-4988.4);
    expect(valuta.trades).toEqual([
      { symbol: "AMZN", date: "2026-07-30", cashEffect: -4988.4 },
    ]);
  });

  it("does not count an in-month buy that settles in the same month", () => {
    const valuta = detectCrossMonthValuta({
      monthStart,
      nextMonthStart,
      asOf,
      trades: [trade({ id: "t1", date: "2026-08-14", amountEur: 11_090.35 })],
      actuals: [
        actual({
          id: "a1",
          date: "2026-08-18",
          amount: 11_090.35,
        }),
      ],
    });
    expect(valuta).toEqual(emptyCrossMonthValuta());
  });

  it("uses one of two duplicate Giro rows so Rest is not doubled", () => {
    const valuta = detectCrossMonthValuta({
      monthStart,
      nextMonthStart,
      asOf,
      trades: [
        trade({
          id: "bkng",
          date: "2026-07-30",
          symbol: "BKNG",
          name: "Booking",
          amountEur: 5196.85,
          quantity: 30,
          price: 172.4,
        }),
        trade({
          id: "amzn",
          date: "2026-07-30",
          symbol: "AMZN",
          name: "Amazon",
          amountEur: 4988.4,
          quantity: 25,
          price: 198.6,
        }),
      ],
      actuals: [
        actual({
          id: "a1",
          date: "2026-08-03",
          amount: 5196.85,
          payee: "WERTPAPIERABRECHNUNG KAUF BOOKING HLDGS",
        }),
        actual({
          id: "a1-dup",
          date: "2026-08-03",
          amount: 5196.85,
          payee: "WERTPAPIERABRECHNUNG KAUF BOOKING HLDGS",
        }),
        actual({
          id: "a2",
          date: "2026-08-03",
          amount: 4988.4,
          payee: "WERTPAPIERABRECHNUNG KAUF AMAZON.COM INC.",
        }),
        actual({
          id: "a2-dup",
          date: "2026-08-03",
          amount: 4988.4,
          payee: "WERTPAPIERABRECHNUNG KAUF AMAZON.COM INC.",
        }),
      ],
    });
    expect(valuta.amount).toBe(-10185.25);
    expect(valuta.trades.map((row) => row.symbol).sort()).toEqual([
      "AMZN",
      "BKNG",
    ]);
  });

  it("matches depot vs Giro when they share a bank name", () => {
    const bank = "musterbank eg";
    const valuta = detectCrossMonthValuta({
      monthStart,
      nextMonthStart,
      asOf,
      trades: [
        trade({
          id: "t1",
          date: "2026-07-30",
          symbol: "AMZN",
          name: "Amazon",
          amountEur: 4988.4,
          quantity: 25,
          price: 198.6,
          institutionKey: bank,
        }),
      ],
      actuals: [
        actual({
          id: "a1",
          date: "2026-08-03",
          amount: 4988.4,
          institutionKey: bank,
          payee:
            "WERTPAPIERABRECHNUNG KAUF WKN 906866 / US0231351067 AMAZON.COM INC.",
        }),
      ],
    });
    expect(valuta.amount).toBe(-4988.4);
  });

  it("ignores a grocery of the same amount", () => {
    const valuta = detectCrossMonthValuta({
      monthStart,
      nextMonthStart,
      asOf,
      trades: [trade({ id: "t1", date: "2026-07-30", amountEur: 2500 })],
      actuals: [
        actual({
          id: "a1",
          date: "2026-08-03",
          payee: "REWE SAGT DANKE",
        }),
      ],
    });
    expect(valuta).toEqual(emptyCrossMonthValuta());
  });
});

function openHolding(
  overrides: Partial<OpenHoldingForSettlement> = {},
): OpenHoldingForSettlement {
  return {
    accountId: "depot",
    symbol: "CLSK",
    name: "CleanSpark",
    isin: "US18452B2097",
    wkn: "A2PWWQ",
    quantity: 400,
    institutionKey: "vr-login",
    institutionLoginId: "vr-1",
    ...overrides,
  };
}

function cleanSparkSale(overrides: Partial<ReturnType<typeof actual>> = {}) {
  return actual({
    id: "sale-clsk",
    date: "2026-08-31",
    amount: 24680.5,
    flow: "income",
    payee: "VR REGIONALBANK EG WERTPAPIERABRECHNUNG",
    notes: "VERKAUF WKN A2PWWQ / US18452B2097 CLEANSPARK INC",
    institutionKey: "vr-login",
    institutionLoginId: "vr-1",
    ...overrides,
  });
}

describe("detectBookedSalesStillHeld", () => {
  it("flags a Giro sale while CleanSpark is still an open holding", () => {
    const booked = detectBookedSalesStillHeld({
      asOf,
      trades: [],
      actuals: [cleanSparkSale()],
      holdings: [openHolding()],
    });
    expect(booked.amount).toBe(24680.5);
    expect(booked.sales).toEqual([
      {
        id: "sale-clsk",
        symbol: "CLSK",
        date: "2026-08-31",
        amount: 24680.5,
      },
    ]);
    expect(
      shouldShowBookedSalesStillHeld({
        ...emptyPendingSettlementSnapshot(asOf),
        bookedSalesStillHeldAmount: booked.amount,
        bookedSalesStillHeld: booked.sales,
      }),
    ).toBe(true);
  });

  it("matches the full instrument name and ignores a shared token", () => {
    const sale = cleanSparkSale({
      id: "sale-sie",
      amount: 100,
      notes: "Wertpapier Verkauf Siemens Energy",
    });
    const energyTransfer = openHolding({
      accountId: "depot-et",
      symbol: "ET",
      name: "Energy Transfer",
      isin: null,
      wkn: null,
    });
    const siemens = openHolding({
      accountId: "depot-sie",
      symbol: "ENR",
      name: "Siemens Energy",
      isin: null,
      wkn: null,
    });
    expect(
      detectBookedSalesStillHeld({
        asOf,
        trades: [],
        actuals: [sale],
        holdings: [energyTransfer],
      }).sales,
    ).toEqual([]);
    expect(
      detectBookedSalesStillHeld({
        asOf,
        trades: [],
        actuals: [sale],
        holdings: [energyTransfer, siemens],
      }).sales.map((row) => row.symbol),
    ).toEqual(["ENR"]);
  });

  it("matches the name when the holding has no ISIN", () => {
    const booked = detectBookedSalesStillHeld({
      asOf,
      trades: [],
      actuals: [cleanSparkSale()],
      holdings: [openHolding({ isin: null, wkn: null })],
    });
    expect(booked.sales[0]?.symbol).toBe("CLSK");
  });

  it("clears once the depot sell matches the cash", () => {
    const booked = detectBookedSalesStillHeld({
      asOf,
      trades: [
        trade({
          id: "t-sell",
          transactionType: "sell",
          symbol: "CLSK",
          name: "CleanSpark",
          amountEur: 24680.5,
          quantity: 1,
          price: 24680.5,
          date: "2026-08-29",
          institutionKey: "vr-login",
          institutionLoginId: "vr-1",
        }),
      ],
      actuals: [cleanSparkSale()],
      holdings: [openHolding()],
    });
    expect(booked.sales).toEqual([]);
  });

  it("ignores a dividend that still names the open position", () => {
    const row = actual({
      id: "div",
      flow: "income",
      amount: 180,
      payee: "VR REGIONALBANK EG",
      notes: "DIVIDENDE WKN A2PWWQ / US18452B2097 CLEANSPARK",
      institutionLoginId: "vr-1",
    });
    expect(actualLooksLikeBookedSale(row)).toBe(false);
    const booked = detectBookedSalesStillHeld({
      asOf,
      trades: [],
      actuals: [row],
      holdings: [openHolding()],
    });
    expect(booked.sales).toEqual([]);
  });

  it("ignores a sale of a name that is not held", () => {
    const booked = detectBookedSalesStillHeld({
      asOf,
      trades: [],
      actuals: [
        cleanSparkSale({
          notes: "VERKAUF WKN 906866 / US0231351067 AMAZON.COM INC",
        }),
      ],
      holdings: [openHolding()],
    });
    expect(booked.sales).toEqual([]);
  });

  it("does not use another bank's open holding", () => {
    const booked = detectBookedSalesStillHeld({
      asOf,
      trades: [],
      actuals: [cleanSparkSale()],
      holdings: [
        openHolding({
          institutionKey: "etoro",
          institutionLoginId: "etoro-1",
        }),
      ],
    });
    expect(booked.sales).toEqual([]);
  });

  it("drops a flat holding and a sale outside the two-week window", () => {
    expect(
      detectBookedSalesStillHeld({
        asOf,
        trades: [],
        actuals: [cleanSparkSale()],
        holdings: [openHolding({ quantity: 0 })],
      }).sales,
    ).toEqual([]);
    expect(
      detectBookedSalesStillHeld({
        asOf,
        trades: [],
        actuals: [cleanSparkSale({ date: "2026-08-01" })],
        holdings: [openHolding()],
      }).sales,
    ).toEqual([]);
  });

  it("sums two open sales and keeps a single symbol only for one", () => {
    const booked = detectBookedSalesStillHeld({
      asOf,
      trades: [],
      actuals: [
        cleanSparkSale({ id: "a", amount: 1000 }),
        cleanSparkSale({
          id: "b",
          amount: 500,
          notes: "VERKAUF WKN 906866 / US0231351067 AMAZON.COM INC",
        }),
      ],
      holdings: [
        openHolding(),
        openHolding({
          accountId: "depot-2",
          symbol: "AMZN",
          name: "Amazon",
          isin: "US0231351067",
          wkn: "906866",
        }),
      ],
    });
    expect(booked.amount).toBe(1500);
    expect(booked.sales.map((row) => row.symbol)).toEqual(["CLSK", "AMZN"]);
  });
});

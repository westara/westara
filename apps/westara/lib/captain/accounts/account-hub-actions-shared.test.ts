import { describe, expect, it } from "vitest";

import {
  accountHubActivityStatsAriaKey,
  accountHubActualsCreateHref,
  accountHubActualsHref,
  accountHubAisOwnsCash,
  accountHubEditsManualLoanPrincipal,
  accountHubEventsCount,
  accountHubFundingActionVariant,
  accountHubHoldingsLabelKey,
  accountHubLedgerViewHref,
  accountHubLogbookEventsHintKey,
  accountHubNavActions,
  accountHubShowAisLinkError,
  accountHubShowCostBasisBlock,
  accountHubShowsBtcWatchStatus,
  accountHubShowsCostVsLive,
  accountHubShowsEventCount,
  accountHubShowsIdentitySection,
  accountHubShowsNetFlow,
  accountHubShowsOpeningBalanceRow,
  accountHubShowsPositionCount,
  accountHubShowsTreasuryComposition,
  accountHubShowUnrealizedPnl,
  accountHubSuppressOpeningBalance,
  accountHubUnrealizedVsCost,
  accountHubValueLabelKey,
  accountManualBookingAction,
  buildAccountHubHeaderMeta,
  loanOriginalPrincipalDraftChanged,
  loanOriginalPrincipalPatch,
  manualLoanPrincipalDraftChanged,
  manualLoanPrincipalPatch,
} from "@/lib/captain/accounts/account-hub-actions-shared";
import { btcWalletChainOrBitcoin } from "@/lib/captain/accounts/btc-wallet-chain-shared";

describe("accountHubActualsHref", () => {
  it("scopes Istwerte to the account", () => {
    expect(accountHubActualsHref("cash-1")).toBe(
      "/budget/spend?month=all&accountId=cash-1",
    );
    expect(accountHubActualsHref("")).toBe("/budget/spend?month=all");
  });
});

describe("accountHubActualsCreateHref", () => {
  it("opens the Actuals mini-sheet for the host", () => {
    expect(accountHubActualsCreateHref("cash-1")).toBe(
      "/budget/spend?month=all&accountId=cash-1&create=1",
    );
  });
});

describe("accountManualBookingAction", () => {
  it("sends cash and other to Actuals create, including AIS cash", () => {
    expect(
      accountManualBookingAction({
        id: "cash-1",
        accountType: "bank_cash",
      }),
    ).toEqual({
      kind: "actuals",
      href: accountHubActualsCreateHref("cash-1"),
    });
    expect(
      accountManualBookingAction({
        id: "loan-1",
        accountType: "other",
      }),
    ).toEqual({
      kind: "actuals",
      href: accountHubActualsCreateHref("loan-1"),
    });
    expect(
      accountManualBookingAction({
        id: "cash-1",
        accountType: "bank_cash",
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toEqual({
      kind: "actuals",
      href: accountHubActualsCreateHref("cash-1"),
    });
  });

  it("sends an end-value depot to the Holdings sheet", () => {
    expect(
      accountManualBookingAction({
        id: "end-1",
        accountType: "bank_portfolio",
        statementBook: true,
      }),
    ).toEqual({
      kind: "statement",
      href: "/fleet?accountId=end-1&statement=1",
    });
  });

  it("sends a manual depot to logbook create", () => {
    expect(
      accountManualBookingAction({
        id: "port-1",
        accountType: "bank_portfolio",
        connectionStatus: "manual",
      }),
    ).toEqual({
      kind: "logbook",
      href: "/log?create=1&accountId=port-1",
    });
  });

  it("hides booking on live broker cash, watch-only BTC, connected depot, illiquid", () => {
    expect(
      accountManualBookingAction({
        id: "cash-etoro",
        accountType: "bank_cash",
        hasEtoroConnect: true,
      }),
    ).toBeNull();
    expect(
      accountManualBookingAction({
        id: "btc-1",
        accountType: "btc_wallet",
        hasBtcWatchConnection: true,
      }),
    ).toBeNull();
    expect(
      accountManualBookingAction({
        id: "port-1",
        accountType: "bank_portfolio",
        connectionStatus: "connected",
        hasEtoroConnect: true,
      }),
    ).toBeNull();
    expect(
      accountManualBookingAction({
        id: "home-1",
        accountType: "home",
      }),
    ).toBeNull();
  });
});

describe("accountHubLedgerViewHref", () => {
  it("sends household cash to Actuals and broker cash to Verlauf", () => {
    expect(
      accountHubLedgerViewHref({
        id: "cash-1",
        accountType: "bank_cash",
      }),
    ).toBe(accountHubActualsHref("cash-1"));
    expect(
      accountHubLedgerViewHref({
        id: "cash-etoro",
        accountType: "bank_cash",
        hasEtoroConnect: true,
      }),
    ).toBe("/log?accountId=cash-etoro");
    expect(
      accountHubLedgerViewHref({
        id: "port-1",
        accountType: "bank_portfolio",
      }),
    ).toBe("/log?accountId=port-1");
  });
});

describe("accountHubShowsOpeningBalanceRow", () => {
  it("keeps opening only on empty manual cash", () => {
    expect(
      accountHubShowsOpeningBalanceRow({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 0,
      }),
    ).toBe(true);
    expect(
      accountHubShowsOpeningBalanceRow({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 1,
      }),
    ).toBe(false);
    expect(
      accountHubShowsOpeningBalanceRow({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 0,
        connectionStatus: "connected",
      }),
    ).toBe(false);
    expect(
      accountHubShowsOpeningBalanceRow({
        id: "port-1",
        accountType: "bank_portfolio",
        positionCount: 0,
        connectionStatus: "manual",
      }),
    ).toBe(false);
    expect(
      accountHubShowsOpeningBalanceRow({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 0,
        hasBtcWatchConnection: false,
      }),
    ).toBe(false);
  });
});

describe("accountHubNavActions", () => {
  it("sends other (loan / membership) to Actuals, not logbook", () => {
    expect(
      accountHubNavActions({
        id: "loan-1",
        accountType: "other",
        positionCount: 0,
      }),
    ).toEqual([
      { id: "add_booking", href: accountHubActualsCreateHref("loan-1") },
      { id: "view_actuals", href: accountHubActualsHref("loan-1") },
    ]);
  });

  it("hides fleet and withdrawal for empty cash accounts", () => {
    expect(
      accountHubNavActions({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 0,
      }),
    ).toEqual([
      { id: "add_booking", href: accountHubActualsCreateHref("cash-1") },
      { id: "view_actuals", href: accountHubActualsHref("cash-1") },
    ]);
  });

  it("sends AIS-connected cash to Actuals and hides logbook opening paths", () => {
    expect(
      accountHubNavActions({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 0,
        connectionStatus: "connected",
      }),
    ).toEqual([
      { id: "add_booking", href: accountHubActualsCreateHref("cash-1") },
      { id: "view_actuals", href: accountHubActualsHref("cash-1") },
    ]);
    expect(
      accountHubNavActions({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 2,
        connectionStatus: "connected",
      }),
    ).toEqual([
      { id: "add_booking", href: accountHubActualsCreateHref("cash-1") },
      { id: "view_actuals", href: accountHubActualsHref("cash-1") },
    ]);
    expect(
      accountHubNavActions({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 2,
        connectionStatus: "manual",
        hasBankLink: true,
      }),
    ).toEqual([
      { id: "add_booking", href: accountHubActualsCreateHref("cash-1") },
      { id: "view_actuals", href: accountHubActualsHref("cash-1") },
    ]);
    expect(
      accountHubAisOwnsCash({
        accountType: "bank_cash",
        connectionStatus: "connected",
      }),
    ).toBe(true);
    expect(
      accountHubAisOwnsCash({
        accountType: "bank_cash",
        connectionStatus: "manual",
        hasBankLink: true,
      }),
    ).toBe(true);
    expect(
      accountHubAisOwnsCash({
        accountType: "other",
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toBe(true);
  });

  it("books an empty membership as an opening balance and a funded one as a payment in", () => {
    expect(
      accountHubNavActions({
        id: "share-1",
        accountType: "membership",
        positionCount: 0,
      }),
    ).toEqual([
      {
        id: "add_booking",
        href: "/log?create=1&accountId=share-1&type=opening_balance&symbol=EUR",
      },
      { id: "view_logbook", href: "/log?accountId=share-1" },
    ]);
    expect(
      accountHubNavActions({
        id: "share-1",
        accountType: "membership",
        positionCount: 1,
      }).map((action) => action.id),
    ).toEqual([
      "add_booking",
      "record_withdrawal",
      "view_fleet_positions",
      "view_logbook",
    ]);
  });

  it("offers withdrawal without cash fleet for single-class funded cash", () => {
    expect(
      accountHubNavActions({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 1,
      }),
    ).toEqual([
      { id: "add_booking", href: accountHubActualsCreateHref("cash-1") },
      {
        id: "record_withdrawal",
        href: "/log?create=1&accountId=cash-1&type=transfer_out",
      },
      { id: "view_actuals", href: accountHubActualsHref("cash-1") },
    ]);
  });

  it("offers cash fleet only when treasury has multiple asset classes", () => {
    expect(
      accountHubNavActions({
        id: "cash-1",
        accountType: "bank_cash",
        positionCount: 1,
        cashValue: 100,
        btcValue: 50,
        equitiesValue: 0,
      }),
    ).toEqual([
      { id: "add_booking", href: accountHubActualsCreateHref("cash-1") },
      {
        id: "record_withdrawal",
        href: "/log?create=1&accountId=cash-1&type=transfer_out",
      },
      {
        id: "view_cash_in_fleet",
        href: "/fleet?view=cash&accountId=cash-1",
      },
      { id: "view_actuals", href: accountHubActualsHref("cash-1") },
    ]);
  });

  it("hides fleet for empty BTC wallets", () => {
    expect(
      accountHubNavActions({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 0,
      }),
    ).toEqual([
      {
        id: "add_booking",
        href: "/log?create=1&accountId=btc-1&type=opening_balance&symbol=BTC",
      },
      { id: "view_logbook", href: "/log?accountId=btc-1" },
    ]);
  });

  it("offers withdrawal + btc fleet for funded manual BTC wallets", () => {
    expect(
      accountHubNavActions({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 2,
      }),
    ).toEqual([
      {
        id: "add_booking",
        href: "/log?create=1&accountId=btc-1&type=transfer_in&symbol=BTC",
      },
      {
        id: "record_withdrawal",
        href: "/log?create=1&accountId=btc-1&type=transfer_out",
      },
      {
        id: "view_btc_holdings",
        href: "/fleet?view=btc&accountId=btc-1",
      },
      { id: "view_logbook", href: "/log?accountId=btc-1" },
    ]);
  });

  it("hides withdrawal on funded watch-connected BTC wallets", () => {
    expect(
      accountHubNavActions({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 2,
        hasBtcWatchConnection: true,
      }),
    ).toEqual([
      {
        id: "view_btc_holdings",
        href: "/fleet?view=btc&accountId=btc-1",
      },
      { id: "view_logbook", href: "/log?accountId=btc-1" },
    ]);
  });

  it("routes BTC exchange holdings to fleet btc without withdrawal", () => {
    expect(
      accountHubNavActions({
        id: "ex-1",
        accountType: "btc_exchange",
        positionCount: 1,
      }),
    ).toEqual([
      {
        id: "add_booking",
        href: "/log?create=1&accountId=ex-1&type=buy&symbol=BTC",
      },
      {
        id: "view_btc_holdings",
        href: "/fleet?view=btc&accountId=ex-1",
      },
      { id: "view_logbook", href: "/log?accountId=ex-1" },
    ]);
  });

  it("routes portfolio holdings to fleet without view preset", () => {
    expect(
      accountHubNavActions({
        id: "port-1",
        accountType: "bank_portfolio",
        positionCount: 3,
      }),
    ).toEqual([
      { id: "add_booking", href: "/log?create=1&accountId=port-1" },
      {
        id: "view_fleet_positions",
        href: "/fleet?accountId=port-1",
      },
      { id: "view_logbook", href: "/log?accountId=port-1" },
    ]);
  });

  it("routes an end-value depot to the Holdings sheet", () => {
    expect(
      accountHubNavActions({
        id: "end-1",
        accountType: "bank_portfolio",
        statementBook: true,
        positionCount: 2,
      }),
    ).toEqual([
      {
        id: "enter_statement",
        href: "/fleet?accountId=end-1&statement=1",
      },
      {
        id: "view_fleet_positions",
        href: "/fleet?view=statement&accountId=end-1",
      },
    ]);
  });

  it("hides fleet for empty portfolio accounts", () => {
    expect(
      accountHubNavActions({
        id: "port-1",
        accountType: "bank_portfolio",
        positionCount: 0,
      }),
    ).toEqual([
      { id: "add_booking", href: "/log?create=1&accountId=port-1" },
      { id: "view_logbook", href: "/log?accountId=port-1" },
    ]);
  });
});

describe("accountHubFundingActionVariant / suppress opening", () => {
  it("hides funding CTA on empty watch-connected BTC wallet", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "btc_wallet",
        positionCount: 0,
        hasBtcWatchConnection: true,
      }),
    ).toBe("hidden");
    expect(
      accountHubSuppressOpeningBalance({
        accountType: "btc_wallet",
        hasBtcWatchConnection: true,
      }),
    ).toBe(true);
  });

  it("demotes empty BTC without zpub to secondary (gold is Connect)", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "btc_wallet",
        positionCount: 0,
        hasBtcWatchConnection: false,
      }),
    ).toBe("secondary");
  });

  it("hides logbook funding on illiquid types", () => {
    expect(
      accountHubSuppressOpeningBalance({
        accountType: "home",
      }),
    ).toBe(true);
    expect(
      accountHubFundingActionVariant({
        accountType: "property",
        positionCount: 0,
      }),
    ).toBe("hidden");
  });

  it("hides logbook funding on other (loan / membership)", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "other",
        positionCount: 0,
      }),
    ).toBe("hidden");
    expect(
      accountHubSuppressOpeningBalance({
        accountType: "other",
      }),
    ).toBe(true);
  });

  it("keeps cash empty as primary opening balance", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "bank_cash",
        positionCount: 0,
      }),
    ).toBe("primary");
  });

  it("hides withdrawal on an eToro Cash Giro", () => {
    const ids = accountHubNavActions({
      id: "cash-etoro",
      accountType: "bank_cash",
      positionCount: 1,
      hasEtoroConnect: true,
      connectionStatus: "connected",
    }).map((row) => row.id);
    expect(ids).not.toContain("record_withdrawal");
    expect(ids).not.toContain("add_booking");
    expect(ids).toContain("view_logbook");
    expect(ids).not.toContain("view_actuals");
  });

  it("hides withdrawal on a WealthAPI Cash Giro", () => {
    const ids = accountHubNavActions({
      id: "cash-wealthapi",
      accountType: "bank_cash",
      positionCount: 1,
      hasWealthapiConnect: true,
      connectionStatus: "connected",
    }).map((row) => row.id);
    expect(ids).not.toContain("record_withdrawal");
    expect(ids).not.toContain("add_booking");
    expect(ids).toContain("view_logbook");
    expect(ids).not.toContain("view_actuals");
  });

  it("hides Add transaction on a connected eToro depot", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "bank_portfolio",
        positionCount: 3,
        connectionStatus: "connected",
        hasEtoroConnect: true,
      }),
    ).toBe("hidden");
    expect(
      accountHubSuppressOpeningBalance({
        accountType: "bank_portfolio",
        connectionStatus: "connected",
      }),
    ).toBe(true);
  });

  it("keeps Add transaction on a manual depot", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "bank_portfolio",
        positionCount: 0,
        connectionStatus: "manual",
      }),
    ).toBe("primary");
  });

  it("hides opening balance when AIS owns the cash account", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "bank_cash",
        positionCount: 0,
        connectionStatus: "connected",
      }),
    ).toBe("hidden");
    expect(
      accountHubFundingActionVariant({
        accountType: "bank_cash",
        positionCount: 0,
        connectionStatus: "manual",
        hasBankLink: true,
      }),
    ).toBe("hidden");
    expect(
      accountHubSuppressOpeningBalance({
        accountType: "bank_cash",
        connectionStatus: "error",
      }),
    ).toBe(true);
  });

  it("hides deposit when watch-connected and funded", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "btc_wallet",
        positionCount: 1,
        hasBtcWatchConnection: true,
      }),
    ).toBe("hidden");
  });

  it("hides funding while watch status is still loading (null)", () => {
    expect(
      accountHubFundingActionVariant({
        accountType: "btc_wallet",
        positionCount: 0,
        hasBtcWatchConnection: null,
      }),
    ).toBe("hidden");
    expect(
      accountHubNavActions({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 2,
        hasBtcWatchConnection: null,
      }),
    ).toEqual([
      {
        id: "view_btc_holdings",
        href: "/fleet?view=btc&accountId=btc-1",
      },
      { id: "view_logbook", href: "/log?accountId=btc-1" },
    ]);
  });
});

describe("accountHubShowAisLinkError / header meta", () => {
  it("never shows AIS error chrome on BTC accounts", () => {
    expect(
      accountHubShowAisLinkError({
        accountType: "btc_wallet",
        connectionStatus: "error",
      }),
    ).toBe(false);
    expect(
      accountHubShowAisLinkError({
        accountType: "btc_exchange",
        connectionStatus: "error",
      }),
    ).toBe(false);
  });

  it("shows soft AIS error only for bank error status", () => {
    expect(
      accountHubShowAisLinkError({
        accountType: "bank_cash",
        connectionStatus: "error",
      }),
    ).toBe(true);
    expect(
      accountHubShowAisLinkError({
        accountType: "bank_cash",
        connectionStatus: "connected",
      }),
    ).toBe(false);
    expect(
      accountHubShowAisLinkError({
        accountType: "bank_portfolio",
        connectionStatus: "manual",
      }),
    ).toBe(false);
  });

  it("builds quiet header meta without badge noise", () => {
    expect(
      buildAccountHubHeaderMeta({
        typeLabel: "BTC Wallet",
        sourceLabel: "Manual",
        ownerLabel: "Max",
      }),
    ).toBe("BTC Wallet · Manual · Max");
    expect(
      buildAccountHubHeaderMeta({
        typeLabel: "Bank Cash",
        sourceLabel: "Connected",
        currencyCode: "usd",
      }),
    ).toBe("Bank Cash · Connected · USD");
    expect(
      buildAccountHubHeaderMeta({
        typeLabel: "Bank Cash",
        ibanLabel: "DE52 ···· 0043",
      }),
    ).toBe("Bank Cash · DE52 ···· 0043");
  });

  it("hides Details when AIS is linked or in error", () => {
    expect(accountHubShowsIdentitySection("connected")).toBe(false);
    expect(accountHubShowsIdentitySection("error")).toBe(false);
    expect(accountHubShowsIdentitySection("manual")).toBe(true);
    expect(accountHubShowsIdentitySection("disconnected")).toBe(true);
    expect(accountHubShowsIdentitySection(null)).toBe(true);
  });
});

describe("accountHubShowsBtcWatchStatus", () => {
  it("shows Watch-only on every Bitcoin wallet, SHA-256 and XBT alike", () => {
    for (const network of [null, "bitcoin", "xbt"]) {
      expect(accountHubShowsBtcWatchStatus("btc_wallet")).toBe(true);
      expect(btcWalletChainOrBitcoin(network)).toBe(
        network === "xbt" ? "xbt" : "bitcoin",
      );
    }
  });

  it("hides Watch-only on an exchange and on non-Bitcoin accounts", () => {
    for (const type of [
      "btc_exchange",
      "bank_cash",
      "bank_portfolio",
      "loan",
    ]) {
      expect(accountHubShowsBtcWatchStatus(type)).toBe(false);
    }
  });
});

describe("accountHubLogbookEventsHintKey", () => {
  it("maps account types to hint keys", () => {
    expect(accountHubLogbookEventsHintKey("bank_cash")).toBe("cash");
    expect(accountHubLogbookEventsHintKey("loan")).toBe("other");
    expect(accountHubLogbookEventsHintKey("membership")).toBe("default");
    expect(accountHubLogbookEventsHintKey("other")).toBe("other");
    expect(accountHubLogbookEventsHintKey("btc_wallet")).toBe("btcWallet");
    expect(accountHubLogbookEventsHintKey("btc_exchange")).toBe("btc");
    expect(accountHubLogbookEventsHintKey("bank_portfolio")).toBe("default");
  });
});

describe("accountHubHoldingsLabelKey", () => {
  it("uses qty for BTC, ledger for cash, positions for portfolio", () => {
    expect(accountHubHoldingsLabelKey("bank_cash")).toBe("ledger");
    expect(accountHubHoldingsLabelKey("other")).toBe("ledger");
    expect(accountHubHoldingsLabelKey("btc_wallet")).toBe("qty");
    expect(accountHubHoldingsLabelKey("btc_exchange")).toBe("qty");
    expect(accountHubHoldingsLabelKey("bank_portfolio")).toBe("default");
  });
});

describe("accountHubActivityStatsAriaKey", () => {
  it("is type-aware for the stats region label", () => {
    expect(accountHubActivityStatsAriaKey("bank_cash")).toBe("eventsOnly");
    expect(accountHubActivityStatsAriaKey("other")).toBe("eventsOnly");
    expect(accountHubActivityStatsAriaKey("btc_wallet")).toBe("withQty");
    expect(accountHubActivityStatsAriaKey("btc_exchange")).toBe("withQty");
    expect(accountHubActivityStatsAriaKey("bank_portfolio")).toBe(
      "withPositions",
    );
  });
});

describe("account hub calm stats helpers", () => {
  it("hides holdings/qty stat only for cash; shows BTC qty and depot counts", () => {
    expect(accountHubShowsPositionCount("bank_cash")).toBe(false);
    expect(accountHubShowsPositionCount("other")).toBe(false);
    expect(accountHubShowsPositionCount("btc_wallet")).toBe(true);
    expect(accountHubShowsPositionCount("bank_portfolio")).toBe(true);
    expect(accountHubShowsPositionCount("btc_exchange")).toBe(true);
  });

  it("shows event count on cash, depot, and BTC (not illiquid)", () => {
    expect(accountHubShowsEventCount("bank_cash")).toBe(true);
    expect(accountHubShowsEventCount("other")).toBe(true);
    expect(accountHubShowsEventCount("btc_wallet")).toBe(true);
    expect(accountHubShowsEventCount("bank_portfolio")).toBe(true);
    expect(accountHubShowsEventCount("home")).toBe(false);
  });

  it("counts Verlauf on broker-cash, Istwerte on normal cash", () => {
    expect(
      accountHubEventsCount({
        accountType: "bank_cash",
        transactionCount: 7,
        actualsCount: 42,
        hasEtoroConnect: true,
      }),
    ).toBe(7);
    expect(
      accountHubEventsCount({
        accountType: "bank_cash",
        transactionCount: 7,
        actualsCount: 42,
      }),
    ).toBe(42);
  });

  it("shows net flow only for active equity books (not cash/BTC)", () => {
    expect(accountHubShowsNetFlow("bank_portfolio", 5)).toBe(true);
    expect(accountHubShowsNetFlow("bank_cash", 5)).toBe(false);
    expect(accountHubShowsNetFlow("other", 5)).toBe(false);
    expect(accountHubShowsNetFlow("btc_wallet", 5)).toBe(false);
    expect(accountHubShowsNetFlow("btc_exchange", 5)).toBe(false);
    expect(accountHubShowsNetFlow("bank_portfolio", 0)).toBe(false);
  });

  it("shows cost vs live for BTC accounts and computes unrealized", () => {
    expect(accountHubShowsCostVsLive("btc_wallet")).toBe(true);
    expect(accountHubShowsCostVsLive("btc_exchange")).toBe(true);
    expect(accountHubShowsCostVsLive("bank_cash")).toBe(false);
    expect(accountHubUnrealizedVsCost(3545, 3800)).toBeCloseTo(-255);
    expect(accountHubUnrealizedVsCost(100, 0)).toBeNull();
  });

  it("hides near-zero unrealized P&L in the hub", () => {
    expect(accountHubShowUnrealizedPnl(0)).toBe(false);
    expect(accountHubShowUnrealizedPnl(0.001)).toBe(false);
    expect(accountHubShowUnrealizedPnl(null)).toBe(false);
    expect(accountHubShowUnrealizedPnl(12.5)).toBe(true);
    expect(accountHubShowUnrealizedPnl(-3)).toBe(true);
  });

  it("hides Kaufwert block when cost ≈ live value (chain FX noise)", () => {
    expect(
      accountHubShowCostBasisBlock({
        marketValue: 4293.02,
        costBasisBase: 4293.02,
      }),
    ).toBe(false);
    expect(
      accountHubShowCostBasisBlock({
        marketValue: 4300,
        costBasisBase: 4295,
      }),
    ).toBe(false);
    expect(
      accountHubShowCostBasisBlock({
        marketValue: 5000,
        costBasisBase: 4000,
      }),
    ).toBe(true);
    expect(
      accountHubShowCostBasisBlock({
        marketValue: 100,
        costBasisBase: 0,
      }),
    ).toBe(false);
  });

  it("labels cash as balance (Saldo); depot/BTC/other as value (Wert)", () => {
    expect(accountHubValueLabelKey("bank_cash")).toBe("cash");
    expect(accountHubValueLabelKey("bank_portfolio")).toBe("default");
    expect(accountHubValueLabelKey("btc_wallet")).toBe("default");
    expect(accountHubValueLabelKey("btc_exchange")).toBe("default");
    expect(accountHubValueLabelKey("other")).toBe("default");
    expect(accountHubValueLabelKey("home")).toBe("yourValue");
  });

  it("hides fleet, actuals, and logbook on illiquid hubs", () => {
    expect(
      accountHubNavActions({
        id: "home-1",
        accountType: "home",
        positionCount: 0,
      }),
    ).toEqual([]);
  });

  it("shows treasury composition only with multiple asset classes", () => {
    expect(
      accountHubShowsTreasuryComposition({
        cashValue: 100,
        btcValue: 0,
        equitiesValue: 0,
      }),
    ).toBe(false);
    expect(
      accountHubShowsTreasuryComposition({
        cashValue: 100,
        btcValue: 50,
        equitiesValue: 0,
      }),
    ).toBe(true);
    expect(
      accountHubShowsTreasuryComposition({
        cashValue: 0,
        btcValue: 50,
        equitiesValue: 0,
        xbtValue: 40,
      }),
    ).toBe(true);
    expect(
      accountHubShowsTreasuryComposition({
        cashValue: 0,
        btcValue: 0,
        equitiesValue: 0,
        xbtValue: 40,
      }),
    ).toBe(false);
  });
});

describe("manual Kredit Restschuld on the hub", () => {
  it("edits a manual loan and leaves bank loans, cash, and membership alone", () => {
    expect(accountHubEditsManualLoanPrincipal({ accountType: "loan" })).toBe(
      true,
    );
    expect(
      accountHubEditsManualLoanPrincipal({
        accountType: "loan",
        connectionStatus: "disconnected",
      }),
    ).toBe(true);
    expect(
      accountHubEditsManualLoanPrincipal({
        accountType: "loan",
        connectionStatus: "connected",
      }),
    ).toBe(false);
    expect(
      accountHubEditsManualLoanPrincipal({
        accountType: "loan",
        connectionStatus: "error",
      }),
    ).toBe(false);
    expect(
      accountHubEditsManualLoanPrincipal({
        accountType: "loan",
        hasBankLink: true,
      }),
    ).toBe(false);
    expect(
      accountHubEditsManualLoanPrincipal({
        accountType: "loan",
        aisRemoteKind: "loan",
      }),
    ).toBe(false);
    expect(
      accountHubEditsManualLoanPrincipal({ accountType: "membership" }),
    ).toBe(false);
    expect(accountHubEditsManualLoanPrincipal({ accountType: "other" })).toBe(
      false,
    );
    expect(
      accountHubEditsManualLoanPrincipal({ accountType: "bank_cash" }),
    ).toBe(false);
    expect(accountHubSuppressOpeningBalance({ accountType: "loan" })).toBe(
      true,
    );
  });

  it("stores a nonnegative Restschuld and fills a blank Stichtag with today", () => {
    expect(
      manualLoanPrincipalPatch({
        amountText: "10.000,50",
        asOf: "",
        today: "2026-10-03",
      }),
    ).toEqual({
      ok: true,
      remainingPrincipal: 10000.5,
      remainingPrincipalAsOf: "2026-10-03",
    });
    expect(
      manualLoanPrincipalPatch({
        amountText: "0",
        asOf: "2026-03-12",
        today: "2026-10-03",
      }),
    ).toEqual({
      ok: true,
      remainingPrincipal: 0,
      remainingPrincipalAsOf: "2026-03-12",
    });
    expect(
      manualLoanPrincipalPatch({
        amountText: "  ",
        asOf: "2026-03-12",
        today: "2026-10-03",
      }),
    ).toEqual({
      ok: true,
      remainingPrincipal: null,
      remainingPrincipalAsOf: null,
    });
    expect(
      manualLoanPrincipalPatch({
        amountText: "-5",
        asOf: "2026-03-12",
        today: "2026-10-03",
      }).ok,
    ).toBe(false);
    expect(
      manualLoanPrincipalPatch({
        amountText: "abc",
        asOf: "2026-03-12",
        today: "2026-10-03",
      }).ok,
    ).toBe(false);
  });

  it("treats an empty draft as unchanged and a typed amount as a change", () => {
    expect(
      manualLoanPrincipalDraftChanged({
        amountText: "",
        asOf: "2026-10-03",
        today: "2026-10-03",
        storedAmount: null,
        storedAsOf: null,
      }),
    ).toBe(false);
    expect(
      manualLoanPrincipalDraftChanged({
        amountText: "10000",
        asOf: "2027-02-25",
        today: "2026-10-03",
        storedAmount: 10000,
        storedAsOf: "2027-02-25",
      }),
    ).toBe(false);
    expect(
      manualLoanPrincipalDraftChanged({
        amountText: "9000",
        asOf: "2027-02-25",
        today: "2026-10-03",
        storedAmount: 10000,
        storedAsOf: "2027-02-25",
      }),
    ).toBe(true);
    expect(
      manualLoanPrincipalDraftChanged({
        amountText: "",
        asOf: "2027-02-25",
        today: "2026-10-03",
        storedAmount: 10000,
        storedAsOf: "2027-02-25",
      }),
    ).toBe(true);
  });
});

describe("Darlehensbetrag (loan original principal)", () => {
  it("reads a typed amount, blank clears", () => {
    expect(loanOriginalPrincipalPatch("400.000,00")).toEqual({
      ok: true,
      originalPrincipal: 400000,
    });
    expect(loanOriginalPrincipalPatch("  ")).toEqual({
      ok: true,
      originalPrincipal: null,
    });
  });

  it("rejects zero, negative and unreadable amounts (DB holds only > 0)", () => {
    expect(loanOriginalPrincipalPatch("0").ok).toBe(false);
    expect(loanOriginalPrincipalPatch("-5").ok).toBe(false);
    expect(loanOriginalPrincipalPatch("abc").ok).toBe(false);
  });

  it("changed only when the stored amount differs", () => {
    expect(
      loanOriginalPrincipalDraftChanged({
        amountText: "400000",
        stored: "400000.00",
      }),
    ).toBe(false);
    expect(
      loanOriginalPrincipalDraftChanged({
        amountText: "380000",
        stored: 400000,
      }),
    ).toBe(true);
    expect(
      loanOriginalPrincipalDraftChanged({ amountText: "", stored: 400000 }),
    ).toBe(true);
    expect(
      loanOriginalPrincipalDraftChanged({ amountText: "", stored: null }),
    ).toBe(false);
    // An invalid draft never counts as a change, so Save stays off.
    expect(
      loanOriginalPrincipalDraftChanged({ amountText: "0", stored: null }),
    ).toBe(false);
  });
});

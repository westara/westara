import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  accountTypeFeedsActuals,
  cashLogbookTransactionType,
  defaultTransactionTypeForAccountType,
  LEDGER_LOGBOOK_TRANSACTION_TYPES,
  normalizeLedgerTransactionType,
  orderedTransactionTypesForAccountType,
  primaryLogbookActionForAccount,
  quickLogActionForAccount,
} from "@/lib/captain/accounts/logbook-defaults-shared";

describe("accountTypeFeedsActuals", () => {
  it("allows cash and other, not depot or BTC", () => {
    expect(accountTypeFeedsActuals("bank_cash")).toBe(true);
    expect(accountTypeFeedsActuals("loan")).toBe(true);
    expect(accountTypeFeedsActuals("other")).toBe(true);
    expect(accountTypeFeedsActuals("membership")).toBe(false);
    expect(accountTypeFeedsActuals("bank_portfolio")).toBe(false);
    expect(accountTypeFeedsActuals("btc_wallet")).toBe(false);
    expect(accountTypeFeedsActuals("btc_exchange")).toBe(false);
    expect(accountTypeFeedsActuals("home")).toBe(false);
    expect(accountTypeFeedsActuals("property")).toBe(false);
    expect(accountTypeFeedsActuals("vehicle")).toBe(false);
    expect(accountTypeFeedsActuals("valuable")).toBe(false);
    expect(accountTypeFeedsActuals(null)).toBe(false);
  });
});

describe("orderedTransactionTypesForAccountType", () => {
  it("limits cash ledgers to opening balance and transfers", () => {
    expect(orderedTransactionTypesForAccountType("bank_cash")).toEqual(
      LEDGER_LOGBOOK_TRANSACTION_TYPES,
    );
    expect(orderedTransactionTypesForAccountType("btc_wallet")).toEqual(
      LEDGER_LOGBOOK_TRANSACTION_TYPES,
    );
    expect(orderedTransactionTypesForAccountType("membership")).toEqual(
      LEDGER_LOGBOOK_TRANSACTION_TYPES,
    );
    expect(LEDGER_LOGBOOK_TRANSACTION_TYPES).toEqual([
      "opening_balance",
      "transfer_in",
      "transfer_out",
    ]);
  });

  it("drops unsupported types when switching to a cash ledger", () => {
    expect(normalizeLedgerTransactionType("bank_cash", "buy")).toBe(
      "opening_balance",
    );
    expect(normalizeLedgerTransactionType("bank_cash", "transfer_out")).toBe(
      "transfer_out",
    );
    expect(normalizeLedgerTransactionType("bank_cash", "fee")).toBe(
      "opening_balance",
    );
    expect(normalizeLedgerTransactionType("membership", "buy")).toBe(
      "opening_balance",
    );
  });
});

describe("cashLogbookTransactionType", () => {
  it("uses opening balance for empty cash accounts", () => {
    expect(cashLogbookTransactionType(0)).toBe("opening_balance");
  });

  it("uses transfer_in when positions exist", () => {
    expect(cashLogbookTransactionType(2)).toBe("transfer_in");
  });
});

describe("primaryLogbookActionForAccount", () => {
  it("does not send a loan or leftover other to the logbook", () => {
    expect(
      primaryLogbookActionForAccount({
        id: "loan-1",
        accountType: "loan",
        positionCount: 0,
      }),
    ).toBeNull();
    expect(
      primaryLogbookActionForAccount({
        id: "other-1",
        accountType: "other",
        positionCount: 0,
      }),
    ).toBeNull();
  });

  it("routes an empty membership share to opening balance", () => {
    const action = primaryLogbookActionForAccount({
      id: "share-1",
      accountType: "membership",
      positionCount: 0,
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "opening_balance",
        labelKey: "setOpeningBalance",
      }),
    );
    expect(action?.href).toContain("type=opening_balance");
    expect(action?.href).toContain("symbol=EUR");
  });

  it("routes a funded membership share to a payment in", () => {
    const action = primaryLogbookActionForAccount({
      id: "share-1",
      accountType: "membership",
      positionCount: 1,
      nativeCurrency: "EUR",
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "transfer_in",
        labelKey: "recordDeposit",
      }),
    );
    expect(action?.href).toContain("symbol=EUR");
  });

  it("routes empty cash accounts to opening balance", () => {
    const action = primaryLogbookActionForAccount({
      id: "cash-1",
      accountType: "bank_cash",
      positionCount: 0,
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "opening_balance",
        labelKey: "setOpeningBalance",
      }),
    );
    expect(action?.href).toContain("type=opening_balance");
    expect(action?.href).toContain("symbol=EUR");
  });

  it("routes funded cash accounts to deposit", () => {
    const action = primaryLogbookActionForAccount({
      id: "cash-1",
      accountType: "bank_cash",
      positionCount: 1,
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "transfer_in",
        labelKey: "recordDeposit",
      }),
    );
  });

  it("puts multi-fiat cash native currency on the create href", () => {
    const action = primaryLogbookActionForAccount({
      id: "cash-usd",
      accountType: "bank_cash",
      positionCount: 0,
      nativeCurrency: "USD",
    });
    expect(action).not.toBeNull();
    expect(action?.href).toContain("symbol=USD");
    expect(action?.href).toContain("accountId=cash-usd");
  });

  it("routes empty BTC wallets to opening balance", () => {
    const action = primaryLogbookActionForAccount({
      id: "btc-1",
      accountType: "btc_wallet",
      positionCount: 0,
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "opening_balance",
        labelKey: "setOpeningBalance",
      }),
    );
    expect(action?.href).toContain("type=opening_balance");
    expect(action?.href).toContain("symbol=BTC");
  });

  it("suppresses Add transaction when the depot has a live eToro book", () => {
    expect(
      primaryLogbookActionForAccount({
        id: "dep-1",
        accountType: "bank_portfolio",
        positionCount: 2,
        connectionStatus: "connected",
        hasEtoroConnect: true,
      }),
    ).toBeNull();
  });

  it("suppresses Add transaction when the depot has a live WealthAPI book", () => {
    expect(
      primaryLogbookActionForAccount({
        id: "dep-1",
        accountType: "bank_portfolio",
        positionCount: 2,
        connectionStatus: "connected",
        hasWealthapiConnect: true,
      }),
    ).toBeNull();
  });

  it("keeps Add transaction on a manual depot", () => {
    expect(
      primaryLogbookActionForAccount({
        id: "dep-1",
        accountType: "bank_portfolio",
        positionCount: 0,
        connectionStatus: "manual",
      }),
    ).toEqual(
      expect.objectContaining({
        labelKey: "addTransaction",
        transactionType: "buy",
      }),
    );
  });

  it("suppresses all hub funding when BTC has watch-only (empty or funded)", () => {
    expect(
      primaryLogbookActionForAccount({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 0,
        hasBtcWatchConnection: true,
      }),
    ).toBeNull();
    expect(
      primaryLogbookActionForAccount({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 2,
        hasBtcWatchConnection: true,
      }),
    ).toBeNull();
  });

  it("suppresses hub funding while watch status is loading (null)", () => {
    expect(
      primaryLogbookActionForAccount({
        id: "btc-1",
        accountType: "btc_wallet",
        positionCount: 0,
        hasBtcWatchConnection: null,
      }),
    ).toBeNull();
  });

  it("routes funded BTC wallets to deposit", () => {
    const action = primaryLogbookActionForAccount({
      id: "btc-1",
      accountType: "btc_wallet",
      positionCount: 1,
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "transfer_in",
        labelKey: "recordDeposit",
      }),
    );
  });

  it("routes empty BTC exchanges to opening balance", () => {
    const action = primaryLogbookActionForAccount({
      id: "btc-1",
      accountType: "btc_exchange",
      positionCount: 0,
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "opening_balance",
        labelKey: "setOpeningBalance",
      }),
    );
    expect(action?.href).toContain("type=opening_balance");
  });

  it("routes funded BTC exchanges to buy", () => {
    const action = primaryLogbookActionForAccount({
      id: "btc-1",
      accountType: "btc_exchange",
      positionCount: 2,
    });
    expect(action).toEqual(
      expect.objectContaining({
        transactionType: "buy",
        labelKey: "logBtcTrade",
      }),
    );
  });
});

describe("quickLogActionForAccount", () => {
  it("does not default a loan to a logbook buy", () => {
    expect(quickLogActionForAccount({ accountType: "loan" })).toBeNull();
    expect(quickLogActionForAccount({ accountType: "other" })).toBeNull();
  });

  it("uses an opening balance and the share currency when the membership is empty", () => {
    const action = quickLogActionForAccount({
      accountType: "membership",
      positionCount: 0,
      nativeCurrency: "EUR",
    });
    expect(action).toEqual({
      transactionType: "opening_balance",
      symbol: "EUR",
    });
  });

  it("uses a payment in once the membership has a balance", () => {
    const action = quickLogActionForAccount({
      accountType: "membership",
      positionCount: 1,
    });
    expect(action?.transactionType).toBe("transfer_in");
    expect(action?.symbol).toBe("EUR");
  });

  it("defaults unknown position count to deposit for cash", () => {
    const action = quickLogActionForAccount({ accountType: "bank_cash" });
    expect(action?.transactionType).toBe("transfer_in");
    expect(action?.symbol).toBe("EUR");
  });

  it("uses multi-fiat cash native currency as symbol", () => {
    const action = quickLogActionForAccount({
      accountType: "bank_cash",
      nativeCurrency: "USD",
    });
    expect(action?.symbol).toBe("USD");
    expect(action?.transactionType).toBe("transfer_in");
  });

  it("matches form default transaction type for cash", () => {
    expect(defaultTransactionTypeForAccountType("bank_cash")).toBe(
      "opening_balance",
    );
  });

  it("defaults BTC wallets to deposit with BTC symbol", () => {
    const action = quickLogActionForAccount({ accountType: "btc_wallet" });
    expect(action?.transactionType).toBe("transfer_in");
    expect(action?.symbol).toBe("BTC");
  });

  it("books a BLAKE2b wallet deposit as BTCB2", () => {
    const action = quickLogActionForAccount({
      accountType: "btc_wallet",
      network: "xbt",
    });
    expect(action?.symbol).toBe("BTCB2");
    const opening = primaryLogbookActionForAccount({
      id: "xbt-1",
      accountType: "btc_wallet",
      positionCount: 0,
      network: "xbt",
      hasBtcWatchConnection: false,
    });
    expect(opening?.href).toContain("symbol=BTCB2");
  });

  it("routes empty BTC exchanges to opening balance", () => {
    const action = quickLogActionForAccount({
      accountType: "btc_exchange",
      positionCount: 0,
    });
    expect(action).toEqual({
      transactionType: "opening_balance",
      symbol: "BTC",
    });
  });

  it("routes funded BTC exchanges to buy", () => {
    const action = quickLogActionForAccount({
      accountType: "btc_exchange",
      positionCount: 1,
    });
    expect(action).toEqual({
      transactionType: "buy",
      symbol: "BTC",
    });
  });

  it("uses portfolio-base currency (never BTC) for wallet ledger", async () => {
    const {
      ledgerBaseValueHint,
      ledgerBaseValueLabel,
      ledgerCurrencyForAccountType,
      ledgerQuantityFieldLabel,
      ledgerSymbolForAccountType,
    } = await import("@/lib/captain/accounts/logbook-defaults-shared");
    // Fiat total is base; quantity unit is BTC — currency code is base.
    expect(ledgerCurrencyForAccountType("btc_wallet", "EUR")).toBe("EUR");
    expect(ledgerCurrencyForAccountType("btc_wallet", "USD")).toBe("USD");
    // Guard: account.nativeCurrency wrongly set to BTC → fall back to EUR.
    expect(ledgerCurrencyForAccountType("btc_wallet", "BTC")).toBe("EUR");
    expect(ledgerCurrencyForAccountType("bank_cash", "EUR")).toBe("EUR");
    expect(ledgerSymbolForAccountType("btc_wallet", "eth")).toBe("BTC");
    expect(ledgerSymbolForAccountType("btc_wallet", "eth", "xbt")).toBe(
      "BTCB2",
    );
    expect(ledgerQuantityFieldLabel("btc_wallet", "EUR", "xbt")).toBe(
      "Bitcoin XBT amount",
    );
    expect(ledgerSymbolForAccountType("bank_cash", "EUR")).toBe("EUR");
    expect(ledgerQuantityFieldLabel("btc_wallet")).toBe("Bitcoin BTC amount");
    expect(ledgerQuantityFieldLabel("bank_cash", "EUR")).toBe("Amount (EUR)");
    expect(ledgerBaseValueLabel("EUR")).toBe("Fiat price (EUR)");
    expect(ledgerBaseValueHint("btc_wallet", "EUR")).toMatch(
      /not the price per Bitcoin/i,
    );
    expect(ledgerBaseValueHint("btc_wallet", "EUR")).toMatch(/^Amount paid/i);
    expect(ledgerBaseValueHint("btc_wallet", "EUR")).not.toMatch(
      /purchase|cost basis when live/i,
    );
    expect(ledgerBaseValueHint("bank_cash", "EUR")).toMatch(/Total amount/i);
  });

  it("derives portfolio-base price per 1 BTC from total and amount", async () => {
    const {
      formatLedgerBtcUnitPricePreview,
      ledgerBtcPricePerUnit,
      ledgerPricePerBtcLabel,
    } = await import("@/lib/captain/accounts/logbook-defaults-shared");
    expect(ledgerBtcPricePerUnit(0.5, 27_500)).toBe(55_000);
    expect(ledgerBtcPricePerUnit(2, 80_000)).toBe(40_000);
    expect(ledgerBtcPricePerUnit(0.5, -27_500)).toBe(55_000);
    expect(ledgerBtcPricePerUnit(0, 27_500)).toBeNull();
    expect(ledgerBtcPricePerUnit(-1, 27_500)).toBeNull();
    expect(ledgerBtcPricePerUnit(null, 27_500)).toBeNull();
    expect(ledgerBtcPricePerUnit(1, null)).toBeNull();
    expect(ledgerBtcPricePerUnit(Number.NaN, 27_500)).toBeNull();
    expect(ledgerPricePerBtcLabel("EUR")).toBe("Price per Bitcoin BTC (EUR)");

    const filled = formatLedgerBtcUnitPricePreview({
      btcAmount: 0.5,
      fiatTotal: 27_500,
      baseCurrency: "EUR",
      formatLocale: "de-DE",
    });
    expect(filled.pricePerBtc).toBe(55_000);
    expect(filled.formatted).toMatch(/55\.000/);

    const empty = formatLedgerBtcUnitPricePreview({
      btcAmount: null,
      fiatTotal: 27_500,
      baseCurrency: "EUR",
    });
    expect(empty.pricePerBtc).toBeNull();
    expect(empty.formatted).toBe("—");
  });

  it("matches form default transaction type for BTC wallets", () => {
    expect(defaultTransactionTypeForAccountType("btc_wallet")).toBe(
      "opening_balance",
    );
  });
});

describe("primaryLogbookActionForAccount labelKey i18n parity", () => {
  const locales = [
    "da",
    "de",
    "el",
    "en",
    "es",
    "fr",
    "it",
    "nl",
    "pl",
    "pt",
    "ru",
  ] as const;
  const keys = [
    "setOpeningBalance",
    "recordDeposit",
    "logBtcTrade",
    "addTransaction",
  ] as const;

  it("returns an i18n key, not English copy", () => {
    const action = primaryLogbookActionForAccount({
      id: "share-1",
      accountType: "membership",
      positionCount: 0,
    });
    expect(action?.labelKey).toBe("setOpeningBalance");
    expect(action).not.toHaveProperty("label");
  });

  it.each(locales)("%s has every primaryActions label", (locale) => {
    const messages = JSON.parse(
      readFileSync(join(process.cwd(), "messages", `${locale}.json`), "utf8"),
    ) as {
      accounts: { detail: { primaryActions: Record<string, string> } };
    };
    for (const key of keys) {
      expect(
        messages.accounts.detail.primaryActions[key]?.trim().length,
      ).toBeGreaterThan(0);
    }
  });
});

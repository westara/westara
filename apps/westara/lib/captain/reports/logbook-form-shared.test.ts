import { describe, expect, it } from "vitest";
import {
  buildLogbookTransactionPayload,
  formatLogbookDateInput,
  nextLogbookUpdateSymbol,
  normalizeLedgerSubmitValues,
  normalizeLogbookName,
  normalizeLogbookSymbol,
  parseOptionalNumber,
  prepareLogbookSubmitValues,
  resolveLogbookCurrencyOnAccountChange,
  shouldShowLogbookInstrumentFeed,
  stockSplitNotesRepairHint,
  toDecimalString,
  toFormValues,
} from "@/lib/captain/reports/logbook-form-shared";

describe("nextLogbookUpdateSymbol", () => {
  it("keeps a legacy BTC row when the wallet form stamps BTCB2", () => {
    expect(
      nextLogbookUpdateSymbol({
        accountType: "btc_wallet",
        network: "xbt",
        patchSymbol: "BTCB2",
        existingSymbol: "BTC",
      }),
    ).toBe("BTC");
  });

  it("keeps the stored symbol when the patch omits one", () => {
    expect(
      nextLogbookUpdateSymbol({
        accountType: "btc_wallet",
        network: "xbt",
        patchSymbol: undefined,
        existingSymbol: "BTC",
      }),
    ).toBe("BTC");
  });

  it("follows the chain when the booking moves to another account", () => {
    expect(
      nextLogbookUpdateSymbol({
        accountType: "btc_wallet",
        network: "xbt",
        patchSymbol: "BTCB2",
        existingSymbol: "BTC",
        accountChanged: true,
      }),
    ).toBe("BTCB2");
  });

  it("stores a real equity symbol change on the same account", () => {
    expect(
      nextLogbookUpdateSymbol({
        accountType: "brokerage",
        network: null,
        patchSymbol: "MSFT",
        existingSymbol: "AAPL",
      }),
    ).toBe("MSFT");
  });
});

import {
  buildLogbookPageCount,
  buildLogbookSearchPattern,
  computeLogbookTotals,
  escapeLogbookIlikePattern,
  type LogbookRow,
  mapLogbookFilterTotals,
  mapLogbookTypeTotals,
  normalizeLogbookListParams,
  normalizeLogbookSearchQuery,
  normalizeLogbookSort,
  parseLogbookYearFilter,
} from "@/lib/captain/reports/logbook-shared";

const sampleRow: LogbookRow = {
  id: "tx-1",
  transactionDate: "2026-01-15",
  transactionType: "buy",
  symbol: "BTC",
  name: "Bitcoin",
  quantity: 1,
  price: 50000,
  amountEur: 50000,
  fee: 5,
  tax: 0,
  currency: "EUR",
  accountId: "acct-1",
  accountName: "Kraken",
  accountColor: "#ff0000",
  exchange: "Kraken",
  notes: null,
};

describe("resolveLogbookCurrencyOnAccountChange", () => {
  it("keeps EUR when user overrides a USD-native account", () => {
    expect(
      resolveLogbookCurrencyOnAccountChange({
        prevAccountId: "acct-1",
        nextAccountId: "acct-1",
        prevCurrency: "EUR",
        accountCurrency: "USD",
        forceApply: true,
        isCreate: true,
        currencyTouched: true,
      }),
    ).toBe("EUR");
  });

  it("applies account native currency on first account pick", () => {
    expect(
      resolveLogbookCurrencyOnAccountChange({
        prevAccountId: "",
        nextAccountId: "acct-1",
        prevCurrency: "EUR",
        accountCurrency: "USD",
        forceApply: true,
        isCreate: true,
        currencyTouched: false,
      }),
    ).toBe("USD");
  });

  it("resets currency when switching to another account", () => {
    expect(
      resolveLogbookCurrencyOnAccountChange({
        prevAccountId: "acct-1",
        nextAccountId: "acct-2",
        prevCurrency: "USD",
        accountCurrency: "EUR",
        forceApply: false,
        isCreate: true,
        currencyTouched: true,
      }),
    ).toBe("EUR");
  });
});

describe("prepareLogbookSubmitValues", () => {
  it("chains ledger and BTC exchange opening normalization", () => {
    const values = {
      accountId: "acct-1",
      symbol: "btc",
      name: "",
      transactionType: "opening_balance" as const,
      transactionDate: "2026-01-15",
      quantity: "1,5",
      price: "40.000,00",
      amountEur: "60.000,00",
      currency: "USD",
      fee: "",
      tax: "",
      exchange: "",
      notes: "",
      splitFromQty: "",
      splitToQty: "",
    };

    expect(
      prepareLogbookSubmitValues(values, "btc_exchange", "EUR"),
    ).toMatchObject({
      symbol: "BTC",
      currency: "EUR",
      price: "40.000,00",
    });
  });
});

describe("shouldShowLogbookInstrumentFeed", () => {
  it("hides feed UI for bank cash accounts", () => {
    expect(shouldShowLogbookInstrumentFeed("bank_cash", "EUR")).toBe(false);
    expect(shouldShowLogbookInstrumentFeed("bank_cash", "AAPL")).toBe(false);
  });

  it("hides feed UI for BTC wallet accounts", () => {
    expect(shouldShowLogbookInstrumentFeed("btc_wallet", "BTC")).toBe(false);
    expect(shouldShowLogbookInstrumentFeed("btc_wallet", "AAPL")).toBe(false);
  });

  it("shows feed UI for BTC exchange accounts with tradable symbols", () => {
    expect(shouldShowLogbookInstrumentFeed("btc_exchange", "BTC")).toBe(true);
  });

  it("hides feed UI for BTC exchange opening balance", () => {
    expect(
      shouldShowLogbookInstrumentFeed("btc_exchange", "BTC", "opening_balance"),
    ).toBe(false);
  });

  it("hides feed UI for cash ledger symbols", () => {
    expect(shouldShowLogbookInstrumentFeed("bank_portfolio", "EUR")).toBe(
      false,
    );
    expect(shouldShowLogbookInstrumentFeed(undefined, "CASH")).toBe(false);
  });

  it("shows feed UI for tradable symbols on portfolio accounts", () => {
    expect(shouldShowLogbookInstrumentFeed("bank_portfolio", "AAPL")).toBe(
      true,
    );
  });
});

describe("buildLogbookTransactionPayload EUR signs", () => {
  it("normalizes buy EUR to negative cash outflow", () => {
    const values = toFormValues(sampleRow);
    values.amountEur = "50000";
    const result = buildLogbookTransactionPayload(values);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Cash-flow: buys are outflows (−).
    expect(result.payload.amountEur).toBe(-50000);
  });

  it("normalizes sell EUR to positive cash inflow", () => {
    const values = toFormValues({
      ...sampleRow,
      transactionType: "sell",
      amountEur: -1500,
    });
    values.amountEur = "1500";
    const result = buildLogbookTransactionPayload(values);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.amountEur).toBe(1500);
  });

  it("normalizes sell quantity to negative", () => {
    const values = toFormValues({
      ...sampleRow,
      transactionType: "sell",
      quantity: -2,
    });
    values.quantity = "2";
    const result = buildLogbookTransactionPayload(values);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.quantity).toBe(-2);
  });
});

describe("normalizeLogbookName", () => {
  it("trims and nulls empty names", () => {
    expect(normalizeLogbookName("  Bitcoin  ")).toBe("Bitcoin");
    expect(normalizeLogbookName("   ")).toBeNull();
  });
});

describe("normalizeLogbookSymbol", () => {
  it("uppercases and trims symbols", () => {
    expect(normalizeLogbookSymbol(" eth ")).toBe("ETH");
  });
});

describe("toDecimalString", () => {
  it("serializes dot decimals for Postgres numeric columns", () => {
    expect(toDecimalString(1.88)).toBe("1.88");
    expect(toDecimalString(1.88000001)).toBe("1.88000001");
    expect(toDecimalString(0)).toBe("0");
    expect(toDecimalString(-0)).toBe("0");
    expect(toDecimalString(null)).toBeNull();
    expect(toDecimalString(Number.NaN)).toBeNull();
  });
});

describe("parseOptionalNumber", () => {
  it("parses German numeric strings", () => {
    expect(parseOptionalNumber("12,5")).toBe(12.5);
    expect(parseOptionalNumber("1.234,56")).toBeCloseTo(1234.56, 2);
    expect(parseOptionalNumber("50.000,00")).toBeCloseTo(50000, 2);
  });
});

describe("formatLogbookDateInput", () => {
  it("normalizes ISO timestamps to date input format", () => {
    expect(formatLogbookDateInput("2026-01-15T00:00:00.000Z")).toBe(
      "2026-01-15",
    );
  });
});

describe("toFormValues", () => {
  it("maps a logbook row into form values", () => {
    expect(toFormValues(sampleRow)).toMatchObject({
      accountId: "acct-1",
      symbol: "BTC",
      name: "Bitcoin",
      transactionType: "buy",
      amountEur: "50000,00",
    });
  });

  it("leaves fee and tax empty on Open Banking snapshot Kaufs", () => {
    const values = toFormValues({
      ...sampleRow,
      fee: 0,
      tax: 0,
      notes: "Open Banking depot",
    });
    expect(values.fee).toBe("");
    expect(values.tax).toBe("");
  });

  it("loads sell amount as a positive magnitude for the form", () => {
    const values = toFormValues({
      ...sampleRow,
      transactionType: "sell",
      amountEur: -1500,
      quantity: -2,
    });
    expect(values.amountEur).toBe("1500,00");
    expect(values.quantity).toBe("2");
  });

  it("clears unit price when hydrating BTC wallet ledger rows", () => {
    const values = toFormValues(
      {
        ...sampleRow,
        transactionType: "opening_balance",
        quantity: 0.5,
        price: 55_000,
        amountEur: 27_500,
        amount: 27_500,
        currency: "BTC",
        symbol: "btc",
      },
      undefined,
      "opening_balance",
      [{ id: "acct-1", accountType: "btc_wallet", nativeCurrency: "EUR" }],
      { baseCurrency: "EUR" },
    );
    expect(values.quantity).toBe("0,5");
    expect(values.amountEur).toBe("27500,00");
    expect(values.price).toBe("");
    expect(values.symbol).toBe("BTC");
    // Legacy currency=BTC rows hydrate to portfolio base so G/V badge stays off.
    expect(values.currency).toBe("EUR");
  });

  it("hydrates multi-fiat cash: quantity native, amountEur portfolio base", () => {
    const values = toFormValues(
      {
        ...sampleRow,
        accountId: "acct-usd",
        transactionType: "opening_balance",
        symbol: "USD",
        quantity: 150,
        amount: 150,
        amountEur: 130.02,
        currency: "USD",
        price: null,
      },
      undefined,
      "opening_balance",
      [{ id: "acct-usd", accountType: "bank_cash", nativeCurrency: "USD" }],
      { baseCurrency: "EUR" },
    );
    expect(values.quantity).toBe("150");
    expect(values.currency).toBe("USD");
    // Must not reload native USD into the base EUR field (looks like save failed).
    expect(values.amountEur).toBe("130,02");
  });
});

describe("buildLogbookTransactionPayload", () => {
  it("builds a payload from valid form values", () => {
    const result = buildLogbookTransactionPayload(toFormValues(sampleRow));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toMatchObject({
      accountId: "acct-1",
      symbol: "BTC",
      name: "Bitcoin",
      transactionType: "buy",
      quantity: 1,
      amountEur: -50000,
      exchange: "Kraken",
    });
  });

  it("builds a stock split payload with auto-generated notes", () => {
    const values = toFormValues({
      ...sampleRow,
      transactionType: "stock_split",
      symbol: "A2JEXP",
      name: "BOOKING HOLDINGS",
      quantity: 125,
      amountEur: 0,
      notes: "stock_split:5:125",
    });
    expect(values.splitFromQty).toBe("5");
    expect(values.splitToQty).toBe("125");

    const result = buildLogbookTransactionPayload(values);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toMatchObject({
      transactionType: "stock_split",
      symbol: "A2JEXP",
      quantity: 125,
      amountEur: 0,
      price: null,
      fee: 0,
      tax: 0,
      notes: "stock_split:5:125",
    });
  });

  it("keeps BTC qty separate from portfolio-base value on ledger submit", () => {
    const values = toFormValues(null, "acct-1", "opening_balance", [
      { id: "acct-1", accountType: "btc_wallet", nativeCurrency: "EUR" },
    ]);
    values.quantity = "0,5";
    values.amountEur = "27.500,00";
    values.price = "1";
    values.currency = "BTC";
    values.symbol = "eth";

    const normalized = normalizeLedgerSubmitValues(values, "btc_wallet", "EUR");
    expect(normalized.amountEur).toBe("27.500,00");
    expect(normalized.price).toBe("");
    expect(normalized.quantity).toBe("0,5");
    expect(normalized.symbol).toBe("BTC");
    expect(normalized.currency).toBe("EUR");
  });

  it("defaults new BTC wallet form to symbol BTC and base currency", () => {
    const values = toFormValues(
      null,
      "acct-1",
      "opening_balance",
      [{ id: "acct-1", accountType: "btc_wallet", nativeCurrency: "BTC" }],
      { baseCurrency: "EUR" },
    );
    expect(values.symbol).toBe("BTC");
    expect(values.currency).toBe("EUR");
  });

  it("books a BLAKE2b wallet opening as BTCB2", () => {
    const values = toFormValues(
      null,
      "acct-xbt",
      "opening_balance",
      [
        {
          id: "acct-xbt",
          accountType: "btc_wallet",
          nativeCurrency: "EUR",
          network: "xbt",
        },
      ],
      { baseCurrency: "EUR" },
    );
    values.quantity = "1";
    values.amountEur = "1,00";
    const prepared = prepareLogbookSubmitValues(
      values,
      "btc_wallet",
      "EUR",
      "xbt",
    );
    expect(prepared.symbol).toBe("BTCB2");
    expect(prepared.currency).toBe("EUR");
    expect(values.symbol).toBe("BTCB2");
  });

  it("hides the instrument feed and books a membership share as its currency", () => {
    expect(
      shouldShowLogbookInstrumentFeed("membership", "EUR", "opening_balance"),
    ).toBe(false);
    const values = toFormValues(null, "acct-1", "buy", [
      { id: "acct-1", accountType: "membership", nativeCurrency: "EUR" },
    ]);
    expect(values.transactionType).toBe("opening_balance");
    expect(values.symbol).toBe("EUR");
    values.quantity = "250";
    values.amountEur = "";
    values.symbol = "AAPL";
    const normalized = normalizeLedgerSubmitValues(values, "membership", "EUR");
    expect(normalized.symbol).toBe("EUR");
    expect(normalized.currency).toBe("EUR");
    expect(normalized.price).toBe("1");
    expect(normalized.amountEur).toBe("250");
    const built = buildLogbookTransactionPayload(normalized, {
      accountType: "membership",
      baseCurrency: "EUR",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.payload.symbol).toBe("EUR");
    expect(built.payload.price).toBe(1);
    expect(built.payload.quantity).toBe(250);
    expect(built.payload.amountEur).toBe(250);
  });

  it("rejects a negative opening on a membership share", () => {
    const values = toFormValues(null, "acct-1", "opening_balance", [
      { id: "acct-1", accountType: "membership", nativeCurrency: "EUR" },
    ]);
    values.quantity = "-250";
    values.amountEur = "";
    const prepared = normalizeLedgerSubmitValues(values, "membership", "EUR");
    expect(
      buildLogbookTransactionPayload(prepared, {
        accountType: "membership",
        baseCurrency: "EUR",
      }).ok,
    ).toBe(false);
  });

  it("syncs cash ledger base value when account currency matches portfolio base", () => {
    const values = toFormValues(null, "acct-1", "opening_balance", [
      { id: "acct-1", accountType: "bank_cash", nativeCurrency: "EUR" },
    ]);
    values.quantity = "1.500,00";
    values.amountEur = "";

    const normalized = normalizeLedgerSubmitValues(values, "bank_cash", "EUR");
    expect(normalized.amountEur).toBe("1.500,00");
    expect(normalized.price).toBe("1");
    expect(normalized.symbol).toBe("EUR");
  });

  it("forces cash symbol to trade currency on multi-fiat submit", () => {
    const values = toFormValues(null, "acct-usd", "opening_balance", [
      { id: "acct-usd", accountType: "bank_cash", nativeCurrency: "USD" },
    ]);
    values.symbol = "EUR"; // stale after account switch
    values.currency = "USD";
    values.quantity = "100";
    values.amountEur = "92,00";

    const normalized = normalizeLedgerSubmitValues(values, "bank_cash", "EUR");
    expect(normalized.symbol).toBe("USD");
    expect(normalized.currency).toBe("USD");
    expect(normalized.amountEur).toBe("92,00");
  });

  it.each([
    ["3.214", 3214],
    ["1.250.000", 1_250_000],
    ["3214,80", 3214.8],
    ["3.214,80", 3214.8],
    ["-3.214", -3214],
  ])("reads the cash amount %s as money in both columns", (typed, amount) => {
    const values = toFormValues(null, "acct-1", "opening_balance", [
      { id: "acct-1", accountType: "bank_cash", nativeCurrency: "EUR" },
    ]);
    values.quantity = typed;
    const built = buildLogbookTransactionPayload(
      normalizeLedgerSubmitValues(values, "bank_cash", "EUR"),
      { accountType: "bank_cash", baseCurrency: "EUR" },
    );
    expect(built).toMatchObject({
      ok: true,
      payload: { quantity: amount, amountEur: Math.abs(amount) },
    });
  });

  it("opens a stored cash row to the cent, so saving it cannot scale it", () => {
    const accounts = [
      { id: "acct-1", accountType: "bank_cash", nativeCurrency: "EUR" },
    ];
    const values = toFormValues(
      {
        ...sampleRow,
        accountId: "acct-1",
        symbol: "EUR",
        transactionType: "transfer_in",
        quantity: 12.345,
        price: 1,
        amount: 12.35,
        amountEur: 12.35,
        currency: "EUR",
      },
      "acct-1",
      "transfer_in",
      accounts,
    );
    const built = buildLogbookTransactionPayload(
      normalizeLedgerSubmitValues(values, "bank_cash", "EUR"),
      { accountType: "bank_cash", baseCurrency: "EUR" },
    );
    expect(built).toMatchObject({
      ok: true,
      payload: { quantity: 12.35, amountEur: 12.35 },
    });
  });

  it("reads fee and tax as money and keeps share and BTC decimals", () => {
    const values = toFormValues(sampleRow);
    values.fee = "1.250";
    values.tax = "3.214,80";
    values.quantity = "1.234";
    expect(buildLogbookTransactionPayload(values)).toMatchObject({
      ok: true,
      payload: { fee: 1250, tax: 3214.8, quantity: 1.234 },
    });

    const btc = toFormValues(null, "acct-btc", "opening_balance", [
      { id: "acct-btc", accountType: "btc_wallet", nativeCurrency: "EUR" },
    ]);
    btc.quantity = "1.234";
    btc.amountEur = "5.000";
    expect(
      buildLogbookTransactionPayload(
        normalizeLedgerSubmitValues(btc, "btc_wallet", "EUR"),
        { accountType: "btc_wallet", baseCurrency: "EUR" },
      ),
    ).toMatchObject({
      ok: true,
      payload: { quantity: 1.234, amountEur: 5000 },
    });
  });

  it.each([
    ["0,125", "0.050"],
    ["0.125", "0,050"],
  ])("keeps a fee of %s and a tax of %s below one euro", (fee, tax) => {
    const values = toFormValues(sampleRow);
    values.fee = fee;
    values.tax = tax;
    expect(buildLogbookTransactionPayload(values)).toMatchObject({
      ok: true,
      payload: { fee: 0.125, tax: 0.05 },
    });
  });

  it("keeps a negative Giro opening balance and a positive base amount", () => {
    const values = toFormValues(null, "acct-1", "opening_balance", [
      { id: "acct-1", accountType: "bank_cash", nativeCurrency: "EUR" },
    ]);
    values.quantity = "-420,50";
    values.amountEur = "";
    const prepared = normalizeLedgerSubmitValues(values, "bank_cash", "EUR");
    const built = buildLogbookTransactionPayload(prepared, {
      accountType: "bank_cash",
      baseCurrency: "EUR",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.payload.quantity).toBeCloseTo(-420.5);
    expect(built.payload.amountEur).toBeCloseTo(420.5);
    expect(built.payload.symbol).toBe("EUR");
  });

  it("keeps a negative foreign-cash quantity and a positive portfolio-base value", () => {
    const values = toFormValues(null, "acct-usd", "opening_balance", [
      { id: "acct-usd", accountType: "bank_cash", nativeCurrency: "USD" },
    ]);
    values.currency = "USD";
    values.quantity = "-150";
    values.amountEur = "130,02";
    const prepared = normalizeLedgerSubmitValues(values, "bank_cash", "EUR");
    const built = buildLogbookTransactionPayload(prepared, {
      accountType: "bank_cash",
      baseCurrency: "EUR",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.payload.quantity).toBe(-150);
    expect(built.payload.amountEur).toBeCloseTo(130.02);
    expect(built.payload.currency).toBe("USD");
  });

  it("rejects a negative opening quantity on shares and BTC", () => {
    const equity = toFormValues(null, "acct-1", "opening_balance", [
      { id: "acct-1", accountType: "bank_portfolio", nativeCurrency: "EUR" },
    ]);
    equity.symbol = "AAPL";
    equity.quantity = "-2";
    equity.amountEur = "300";
    expect(
      buildLogbookTransactionPayload(equity, {
        accountType: "bank_portfolio",
      }).ok,
    ).toBe(false);

    const btc = toFormValues(null, "acct-btc", "opening_balance", [
      { id: "acct-btc", accountType: "btc_wallet", nativeCurrency: "EUR" },
    ]);
    btc.quantity = "-0,1";
    btc.amountEur = "5000";
    const prepared = normalizeLedgerSubmitValues(btc, "btc_wallet", "EUR");
    expect(
      buildLogbookTransactionPayload(prepared, { accountType: "btc_wallet" })
        .ok,
    ).toBe(false);
  });

  it("shows a stored overdraft when editing a cash opening", () => {
    const values = toFormValues(
      {
        ...sampleRow,
        transactionType: "opening_balance",
        symbol: "EUR",
        quantity: -40,
        amountEur: 40,
        price: 1,
      },
      "acct-1",
      "opening_balance",
      [{ id: "acct-1", accountType: "bank_cash", nativeCurrency: "EUR" }],
    );
    expect(values.quantity.startsWith("-")).toBe(true);
    expect(parseOptionalNumber(values.quantity)).toBe(-40);
  });

  it("flags legacy split rows missing ratio notes", () => {
    expect(
      stockSplitNotesRepairHint({
        ...sampleRow,
        transactionType: "stock_split",
        notes: null,
      }),
    ).toMatch(/missing ratio metadata/i);
    expect(
      stockSplitNotesRepairHint({
        ...sampleRow,
        transactionType: "stock_split",
        notes: "stock_split:5:125",
      }),
    ).toBeNull();
  });

  it("rejects stock split when before and after shares match", () => {
    const values = toFormValues(sampleRow);
    values.transactionType = "stock_split";
    values.splitFromQty = "10";
    values.splitToQty = "10";
    expect(buildLogbookTransactionPayload(values)).toEqual({
      ok: false,
      code: "splitQtySame",
      message: "Shares after the split must differ from shares before",
    });
  });

  it("rejects invalid symbols", () => {
    const values = toFormValues(sampleRow);
    values.symbol = "   ";
    expect(buildLogbookTransactionPayload(values)).toEqual({
      ok: false,
      code: "invalidSymbol",
      message: "Enter a valid ticker",
    });
  });

  it("requires portfolio-base total for multi-fiat cash", () => {
    const values = toFormValues(null, "acct-usd", "opening_balance", [
      { id: "acct-usd", accountType: "bank_cash", nativeCurrency: "USD" },
    ]);
    values.symbol = "USD";
    values.currency = "USD";
    values.quantity = "150";
    values.amountEur = "";
    const prepared = prepareLogbookSubmitValues(values, "bank_cash", "EUR");
    expect(
      buildLogbookTransactionPayload(prepared, {
        accountType: "bank_cash",
        baseCurrency: "EUR",
      }),
    ).toEqual({
      ok: false,
      code: "baseTotalRequired",
      message: "Enter the total in EUR",
      params: { code: "EUR" },
    });
  });

  it("requires portfolio-base total for BTC wallet ledger", () => {
    const values = toFormValues(null, "acct-btc", "opening_balance", [
      { id: "acct-btc", accountType: "btc_wallet", nativeCurrency: "EUR" },
    ]);
    values.quantity = "0,5";
    values.amountEur = "";
    const prepared = prepareLogbookSubmitValues(values, "btc_wallet", "EUR");
    expect(
      buildLogbookTransactionPayload(prepared, {
        accountType: "btc_wallet",
        baseCurrency: "EUR",
      }),
    ).toEqual({
      ok: false,
      code: "baseTotalRequired",
      message: "Enter the total in EUR",
      params: { code: "EUR" },
    });
  });
});

describe("normalizeLogbookListParams", () => {
  it("clamps page size and defaults page to 1", () => {
    expect(
      normalizeLogbookListParams({ page: 0, pageSize: 500 }),
    ).toMatchObject({
      page: 1,
      pageSize: 500,
      enrichRealized: true,
    });
    expect(
      normalizeLogbookListParams({ page: 1, pageSize: 50_000 }).pageSize,
    ).toBe(10_000);
    expect(
      normalizeLogbookListParams({
        page: 1,
        pageSize: 50,
        enrichRealized: false,
      }).enrichRealized,
    ).toBe(false);
  });

  it("trims and drops empty search queries", () => {
    expect(
      normalizeLogbookListParams({ query: "  btc  ", page: 1, pageSize: 50 }),
    ).toMatchObject({
      query: "btc",
    });
    expect(
      normalizeLogbookListParams({ query: "   ", page: 1, pageSize: 50 }),
    ).toMatchObject({
      query: undefined,
    });
  });
});

describe("normalizeLogbookSearchQuery", () => {
  it("caps search length at 128 characters", () => {
    const long = "a".repeat(200);
    expect(normalizeLogbookSearchQuery(long)?.length).toBe(128);
  });
});

describe("escapeLogbookIlikePattern", () => {
  it("escapes LIKE wildcards", () => {
    expect(escapeLogbookIlikePattern("100%_\\")).toBe("100\\%\\_\\\\");
    expect(buildLogbookSearchPattern("100%")).toBe("%100\\%%");
  });
});

describe("normalizeLogbookSort", () => {
  it("defaults invalid sort params", () => {
    expect(normalizeLogbookSort(undefined, undefined)).toEqual({
      sortBy: "transactionDate",
      sortDir: "desc",
    });
    expect(normalizeLogbookSort("invalid", "sideways")).toEqual({
      sortBy: "transactionDate",
      sortDir: "desc",
    });
  });

  it("accepts valid sort columns and directions", () => {
    expect(normalizeLogbookSort("symbol", "asc")).toEqual({
      sortBy: "symbol",
      sortDir: "asc",
    });
    expect(normalizeLogbookSort("amountEur", "desc")).toEqual({
      sortBy: "amountEur",
      sortDir: "desc",
    });
  });
});

describe("parseLogbookYearFilter", () => {
  it("accepts valid years and rejects invalid values", () => {
    expect(parseLogbookYearFilter("2024")).toBe(2024);
    expect(parseLogbookYearFilter(2025)).toBe(2025);
    expect(parseLogbookYearFilter("all")).toBeUndefined();
    expect(parseLogbookYearFilter("")).toBeUndefined();
    expect(parseLogbookYearFilter("20.24")).toBeUndefined();
    expect(parseLogbookYearFilter(1800)).toBeUndefined();
  });
});

describe("mapLogbookTypeTotals", () => {
  it("sorts and maps per-type aggregates", () => {
    expect(
      mapLogbookTypeTotals([
        {
          transactionType: "dividend",
          count: 2,
          totalQuantity: "0",
          totalFee: "0",
          totalTax: "25",
          totalAmountEur: "250",
        },
        {
          transactionType: "sell",
          count: 1,
          totalQuantity: "-5",
          totalFee: "10",
          totalTax: "0",
          totalAmountEur: "-10000",
        },
        {
          transactionType: "buy",
          count: 3,
          totalQuantity: "12.5",
          totalFee: "15",
          totalTax: "0",
          totalAmountEur: "50000",
        },
      ]),
    ).toEqual([
      {
        transactionType: "buy",
        count: 3,
        totalQuantity: 12.5,
        totalFee: 15,
        totalTax: 0,
        totalAmountEur: 50000,
        quantityCurrencies: [],
        quantityUnit: "none" as const,
        quantityByCurrency: [],
      },
      {
        transactionType: "sell",
        count: 1,
        totalQuantity: -5,
        totalFee: 10,
        totalTax: 0,
        totalAmountEur: -10000,
        quantityCurrencies: [],
        quantityUnit: "none" as const,
        quantityByCurrency: [],
      },
      {
        transactionType: "dividend",
        count: 2,
        totalQuantity: 0,
        totalFee: 0,
        totalTax: 25,
        totalAmountEur: 250,
        quantityCurrencies: [],
        quantityUnit: "none" as const,
        quantityByCurrency: [],
      },
    ]);
  });
});

describe("mapLogbookFilterTotals", () => {
  it("maps aggregate strings to numbers", () => {
    expect(
      mapLogbookFilterTotals({
        totalQuantity: "12.5",
        totalFee: "5",
        totalTax: "2.5",
        totalAmountEur: "1500.25",
      }),
    ).toEqual({
      totalQuantity: 12.5,
      totalFee: 5,
      totalTax: 2.5,
      totalAmountEur: 1500.25,
      byType: [],
      bySymbol: [],
      quantityCurrencies: [],
      quantityUnit: "none" as const,
      quantityByCurrency: [],
    });
  });

  it("includes per-type breakdown", () => {
    expect(
      mapLogbookFilterTotals(
        {
          totalQuantity: "7.5",
          totalFee: "12",
          totalTax: "5",
          totalAmountEur: "40250",
        },
        [
          {
            transactionType: "sell",
            count: 1,
            totalQuantity: "-5",
            totalFee: "10",
            totalTax: "0",
            totalAmountEur: "-10000",
          },
          {
            transactionType: "buy",
            count: 1,
            totalQuantity: "12.5",
            totalFee: "2",
            totalTax: "5",
            totalAmountEur: "50000",
          },
        ],
      ),
    ).toEqual({
      totalQuantity: 7.5,
      totalFee: 12,
      totalTax: 5,
      totalAmountEur: 40250,
      byType: [
        {
          transactionType: "buy",
          count: 1,
          totalQuantity: 12.5,
          totalFee: 2,
          totalTax: 5,
          totalAmountEur: 50000,
          quantityCurrencies: [],
          quantityUnit: "none" as const,
          quantityByCurrency: [],
        },
        {
          transactionType: "sell",
          count: 1,
          totalQuantity: -5,
          totalFee: 10,
          totalTax: 0,
          totalAmountEur: -10000,
          quantityCurrencies: [],
          quantityUnit: "none" as const,
          quantityByCurrency: [],
        },
      ],
      bySymbol: [],
      quantityCurrencies: [],
      quantityUnit: "none" as const,
      quantityByCurrency: [],
    });
  });
});

describe("buildLogbookPageCount", () => {
  it("returns at least one page", () => {
    expect(buildLogbookPageCount(0, 50)).toBe(1);
    expect(buildLogbookPageCount(51, 50)).toBe(2);
  });
});

describe("computeLogbookTotals", () => {
  it("aggregates counts and net flow", () => {
    const totals = computeLogbookTotals([
      sampleRow,
      {
        ...sampleRow,
        id: "tx-2",
        transactionType: "sell",
        amountEur: -10000,
      },
      {
        ...sampleRow,
        id: "tx-3",
        transactionType: "dividend",
        amountEur: 250,
      },
    ]);

    expect(totals.count).toBe(3);
    expect(totals.buyCount).toBe(1);
    expect(totals.sellCount).toBe(1);
    expect(totals.dividendCount).toBe(1);
    expect(totals.netFlowEur).toBe(40250);
  });
});

describe("transactionQuantityDelta", () => {
  it("returns signed deltas by event type", async () => {
    const { logbookCountsTowardPositionQuantity, transactionQuantityDelta } =
      await import("@/lib/captain/reports/logbook-shared");
    expect(transactionQuantityDelta("buy", 10)).toBe(10);
    expect(transactionQuantityDelta("opening_balance", 10)).toBe(10);
    expect(transactionQuantityDelta("opening_balance", -40)).toBe(-40);
    expect(transactionQuantityDelta("sell", 10)).toBe(-10);
    expect(transactionQuantityDelta("dividend", 10)).toBe(0);
    expect(transactionQuantityDelta("transfer_in", 2.5)).toBe(2.5);
    expect(transactionQuantityDelta("transfer_out", 2.5)).toBe(-2.5);
    expect(transactionQuantityDelta("stock_split", 125)).toBe(0);
    expect(logbookCountsTowardPositionQuantity("buy")).toBe(true);
    expect(logbookCountsTowardPositionQuantity("stock_split")).toBe(false);
    expect(logbookCountsTowardPositionQuantity("dividend")).toBe(false);
    expect(logbookCountsTowardPositionQuantity("fee")).toBe(false);
  });
});

describe("logbookRowMatchesFilters", () => {
  it("matches account, type, year, and query filters", async () => {
    const { logbookRowMatchesFilters } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const row = {
      id: "1",
      transactionDate: "2024-06-01",
      transactionType: "buy",
      symbol: "AAPL",
      name: "Apple Inc.",
      quantity: 1,
      price: 100,
      amountEur: 100,
      fee: null,
      tax: null,
      currency: "EUR",
      accountId: "acct-1",
      accountName: "Brokerage",
      accountColor: null,
      exchange: "XETRA",
      notes: null,
    };

    expect(
      logbookRowMatchesFilters(row, {
        accountIds: ["acct-1"],
        transactionTypes: ["buy"],
        years: [2024],
        query: "apple",
      }),
    ).toBe(true);
    expect(
      logbookRowMatchesFilters(row, {
        transactionTypes: ["buy", "sell"],
      }),
    ).toBe(true);
    expect(
      logbookRowMatchesFilters(row, {
        transactionTypes: ["sell"],
      }),
    ).toBe(false);
    expect(
      logbookRowMatchesFilters(row, { accountIds: ["other"], query: "apple" }),
    ).toBe(false);
    expect(logbookRowMatchesFilters(row, { years: [2023] })).toBe(false);
  });

  it("hides unscoped cash opening snapshots; keeps them on a cash account", async () => {
    const { logbookRowMatchesFilters } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const cashOpen = {
      id: "2",
      transactionDate: "2026-08-17",
      transactionType: "opening_balance",
      symbol: "EUR",
      name: "Bargeld",
      quantity: 1332.75,
      price: 1,
      amountEur: 1332.75,
      fee: null,
      tax: null,
      currency: "EUR",
      accountId: "giro-1",
      accountName: "Revolut",
      accountColor: null,
      exchange: null,
      notes: "Bank statement closing",
    };

    expect(logbookRowMatchesFilters(cashOpen, {})).toBe(false);
    expect(logbookRowMatchesFilters(cashOpen, { accountIds: ["giro-1"] })).toBe(
      true,
    );
    expect(
      logbookRowMatchesFilters(cashOpen, {
        transactionTypes: ["opening_balance"],
      }),
    ).toBe(true);
  });
});

describe("applyLogbookListPatch", () => {
  it("prepends rows that match active filters", async () => {
    const { applyLogbookListPatch } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const list = {
      rows: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
      pageCount: 1,
      filterTotals: {
        totalQuantity: 0,
        totalFee: 0,
        totalTax: 0,
        totalAmountEur: 0,
        byType: [],
        bySymbol: [],
        quantityCurrencies: [],
        quantityUnit: "none" as const,
        quantityByCurrency: [],
      },
    };
    const row = {
      id: "tx-1",
      transactionDate: "2024-01-15",
      transactionType: "buy",
      symbol: "AAPL",
      name: "Apple",
      quantity: 1,
      price: 100,
      amountEur: 100,
      fee: 5,
      tax: 2,
      currency: "EUR",
      accountId: "acct-1",
      accountName: "Brokerage",
      accountColor: null,
      exchange: null,
      notes: null,
    };

    const next = applyLogbookListPatch(
      list,
      { op: "upsert", row },
      { accountId: "acct-1" },
    );
    expect(next.rows).toHaveLength(1);
    expect(next.totalCount).toBe(1);
    expect(next.filterTotals.totalAmountEur).toBe(100);
    expect(next.filterTotals.totalFee).toBe(5);
    expect(next.filterTotals.totalTax).toBe(2);
    expect(next.filterTotals.byType).toHaveLength(1);
    expect(next.filterTotals.quantityCurrencies).toEqual(["EUR"]);
  });

  it("ignores dividend quantity in filter totals", async () => {
    const { applyLogbookListPatch } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const list = {
      rows: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
      pageCount: 1,
      filterTotals: {
        totalQuantity: 0,
        totalFee: 0,
        totalTax: 0,
        totalAmountEur: 0,
        byType: [],
        bySymbol: [],
        quantityCurrencies: [],
        quantityUnit: "none" as const,
        quantityByCurrency: [],
      },
    };
    const row = {
      id: "tx-div",
      transactionDate: "2024-06-01",
      transactionType: "dividend",
      symbol: "BDT",
      name: "BDT",
      quantity: 100,
      price: null,
      amountEur: 250,
      fee: null,
      tax: 25,
      currency: "EUR",
      accountId: "acct-1",
      accountName: "Brokerage",
      accountColor: null,
      exchange: null,
      notes: null,
    };

    const next = applyLogbookListPatch(list, { op: "upsert", row }, {});
    expect(next.filterTotals.totalQuantity).toBe(0);
    expect(next.filterTotals.totalAmountEur).toBe(250);
    expect(next.filterTotals.byType[0]?.totalQuantity).toBe(0);
  });

  it("updates filter totals when a matching row is removed", async () => {
    const { applyLogbookListPatch } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const row = {
      id: "tx-1",
      transactionDate: "2024-01-15",
      transactionType: "buy",
      symbol: "AAPL",
      name: "Apple",
      quantity: 2,
      price: 100,
      amountEur: 200,
      fee: 3,
      tax: 1,
      currency: "EUR",
      accountId: "acct-1",
      accountName: "Brokerage",
      accountColor: null,
      exchange: null,
      notes: null,
    };
    const list = {
      rows: [row],
      totalCount: 1,
      page: 1,
      pageSize: 25,
      pageCount: 1,
      filterTotals: {
        totalQuantity: 2,
        totalFee: 3,
        totalTax: 1,
        totalAmountEur: 200,
        quantityCurrencies: ["EUR"],
        quantityUnit: "shares" as const,
        quantityByCurrency: [{ currency: "EUR", quantity: 2 }],
        byType: [
          {
            transactionType: "buy",
            count: 1,
            totalQuantity: 2,
            totalFee: 3,
            totalTax: 1,
            totalAmountEur: 200,
            quantityCurrencies: ["EUR"],
            quantityUnit: "shares" as const,
            quantityByCurrency: [],
          },
        ],
        bySymbol: [
          {
            symbol: "AAPL",
            name: "Apple",
            count: 1,
            totalQuantity: 2,
            totalFee: 3,
            totalTax: 1,
            totalAmountEur: 200,
            byType: [
              {
                transactionType: "buy",
                count: 1,
                totalQuantity: 2,
                totalFee: 3,
                totalTax: 1,
                totalAmountEur: 200,
                quantityCurrencies: ["EUR"],
                quantityUnit: "shares" as const,
                quantityByCurrency: [],
              },
            ],
          },
        ],
      },
    };

    const next = applyLogbookListPatch(
      list,
      { op: "remove", rowId: row.id, row },
      {},
    );
    expect(next.rows).toHaveLength(0);
    expect(next.filterTotals.totalAmountEur).toBe(0);
    expect(next.filterTotals.totalFee).toBe(0);
    expect(next.filterTotals.totalTax).toBe(0);
    expect(next.filterTotals.byType).toHaveLength(0);
    expect(next.filterTotals.bySymbol).toHaveLength(0);
  });

  it("updates bySymbol buckets on upsert", async () => {
    const { applyLogbookListPatch } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const list = {
      rows: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
      pageCount: 1,
      filterTotals: {
        totalQuantity: 0,
        totalFee: 0,
        totalTax: 0,
        totalAmountEur: 0,
        byType: [],
        bySymbol: [],
        quantityCurrencies: [],
        quantityUnit: "none" as const,
        quantityByCurrency: [],
      },
    };
    const row = {
      id: "tx-1",
      transactionDate: "2024-01-15",
      transactionType: "buy",
      symbol: "AAPL",
      name: "Apple",
      quantity: 1,
      price: 100,
      amountEur: 100,
      fee: 5,
      tax: 2,
      currency: "EUR",
      accountId: "acct-1",
      accountName: "Brokerage",
      accountColor: null,
      exchange: null,
      notes: null,
    };

    const next = applyLogbookListPatch(list, { op: "upsert", row }, {});
    expect(next.filterTotals.bySymbol).toHaveLength(1);
    expect(next.filterTotals.bySymbol[0]?.symbol).toBe("AAPL");
    expect(next.filterTotals.bySymbol[0]?.totalAmountEur).toBe(100);
    expect(next.filterTotals.bySymbol[0]?.byType).toHaveLength(1);
  });
});

describe("applyReplayNetQuantitiesToSymbolTotals", () => {
  it("overrides SQL delta sums with replay-aware net qty", async () => {
    const { applyReplayNetQuantitiesToSymbolTotals, mapLogbookSymbolTotals } =
      await import("@/lib/captain/reports/logbook-shared");

    const bySymbol = mapLogbookSymbolTotals([
      {
        symbol: "A2JEXP",
        name: "BOOKING HOLDINGS",
        transactionType: "buy",
        count: 10,
        totalQuantity: "5",
        totalFee: "0",
        totalTax: "0",
        totalAmountEur: "10000",
      },
      {
        symbol: "A2JEXP",
        name: "BOOKING HOLDINGS",
        transactionType: "stock_split",
        count: 1,
        totalQuantity: "0",
        totalFee: "0",
        totalTax: "0",
        totalAmountEur: "0",
      },
    ]);

    const patched = applyReplayNetQuantitiesToSymbolTotals(
      bySymbol,
      new Map([["A2JEXP", 125]]),
    );

    expect(patched[0]?.totalQuantity).toBe(125);
  });
});

describe("applyReplayNetQuantitiesToFilterTotals", () => {
  it("replaces SQL grand-total qty with replay nets after a stock split", async () => {
    const { applyReplayNetQuantitiesToFilterTotals, mapLogbookFilterTotals } =
      await import("@/lib/captain/reports/logbook-shared");

    // Recorded lots: +78 buy / -38 sell = 40. Split 5→125 leaves 160 current shares.
    const totals = mapLogbookFilterTotals(
      {
        totalQuantity: "40",
        totalFee: "500",
        totalTax: "100",
        totalAmountEur: "-33000",
        quantityUnit: "shares",
      },
      [
        {
          transactionType: "buy",
          count: 9,
          totalQuantity: "78",
          totalFee: "300",
          totalTax: "0",
          totalAmountEur: "-78000",
        },
        {
          transactionType: "sell",
          count: 6,
          totalQuantity: "-38",
          totalFee: "200",
          totalTax: "100",
          totalAmountEur: "45000",
        },
        {
          transactionType: "stock_split",
          count: 1,
          totalQuantity: "0",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "0",
        },
      ],
      [
        {
          symbol: "A2JEXP",
          name: "BOOKING HOLDINGS",
          transactionType: "buy",
          count: 9,
          totalQuantity: "78",
          totalFee: "300",
          totalTax: "0",
          totalAmountEur: "-78000",
        },
        {
          symbol: "A2JEXP",
          name: "BOOKING HOLDINGS",
          transactionType: "sell",
          count: 6,
          totalQuantity: "-38",
          totalFee: "200",
          totalTax: "100",
          totalAmountEur: "45000",
        },
        {
          symbol: "A2JEXP",
          name: "BOOKING HOLDINGS",
          transactionType: "stock_split",
          count: 1,
          totalQuantity: "0",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "0",
        },
      ],
    );

    const patched = applyReplayNetQuantitiesToFilterTotals(
      totals,
      new Map([["A2JEXP", 160]]),
    );

    expect(patched.totalQuantity).toBe(160);
    expect(patched.bySymbol[0]?.totalQuantity).toBe(160);
    expect(
      patched.byType.find((row) => row.transactionType === "buy")
        ?.totalQuantity,
    ).toBe(78);
    expect(
      patched.byType.find((row) => row.transactionType === "sell")
        ?.totalQuantity,
    ).toBe(-38);
  });

  it("sums replay nets across tickers and keeps unreplayed neighbors", async () => {
    const { applyReplayNetQuantitiesToFilterTotals, mapLogbookFilterTotals } =
      await import("@/lib/captain/reports/logbook-shared");

    const totals = mapLogbookFilterTotals(
      {
        totalQuantity: "50",
        totalFee: "0",
        totalTax: "0",
        totalAmountEur: "0",
        quantityUnit: "shares",
      },
      [
        {
          transactionType: "buy",
          count: 10,
          totalQuantity: "88",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "0",
        },
        {
          transactionType: "sell",
          count: 6,
          totalQuantity: "-38",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "0",
        },
      ],
      [
        {
          symbol: "A2JEXP",
          name: "BOOKING HOLDINGS",
          transactionType: "buy",
          count: 9,
          totalQuantity: "78",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "0",
        },
        {
          symbol: "A2JEXP",
          name: "BOOKING HOLDINGS",
          transactionType: "sell",
          count: 6,
          totalQuantity: "-38",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "0",
        },
        {
          symbol: "AAPL",
          name: "Apple",
          transactionType: "buy",
          count: 1,
          totalQuantity: "10",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "0",
        },
      ],
    );

    const patched = applyReplayNetQuantitiesToFilterTotals(
      totals,
      new Map([["A2JEXP", 160]]),
    );

    expect(patched.totalQuantity).toBe(170);
    expect(
      patched.bySymbol.find((row) => row.symbol === "A2JEXP")?.totalQuantity,
    ).toBe(160);
    expect(
      patched.bySymbol.find((row) => row.symbol === "AAPL")?.totalQuantity,
    ).toBe(10);
    expect(
      patched.byType.find((row) => row.transactionType === "buy")
        ?.totalQuantity,
    ).toBe(88);
    expect(
      patched.byType.find((row) => row.transactionType === "sell")
        ?.totalQuantity,
    ).toBe(-38);
  });

  it("keeps SQL qty when bySymbol is empty", async () => {
    const { applyReplayNetQuantitiesToFilterTotals, mapLogbookFilterTotals } =
      await import("@/lib/captain/reports/logbook-shared");

    const totals = mapLogbookFilterTotals({
      totalQuantity: "40",
      totalFee: "0",
      totalTax: "0",
      totalAmountEur: "0",
      quantityUnit: "shares",
    });

    const patched = applyReplayNetQuantitiesToFilterTotals(
      totals,
      new Map([["A2JEXP", 160]]),
    );

    expect(patched.bySymbol).toEqual([]);
    expect(patched.totalQuantity).toBe(40);
  });

  it("keeps cash footer qty on the currency breakdown", async () => {
    const { applyReplayNetQuantitiesToFilterTotals, mapLogbookFilterTotals } =
      await import("@/lib/captain/reports/logbook-shared");

    const totals = mapLogbookFilterTotals(
      {
        totalQuantity: "1000",
        totalFee: "0",
        totalTax: "0",
        totalAmountEur: "1000",
        quantityUnit: "cash",
        quantityCurrencies: ["EUR"],
        quantityByCurrency: [{ currency: "EUR", quantity: 1000 }],
      },
      [],
      [
        {
          symbol: "EUR",
          name: "Euro",
          transactionType: "opening_balance",
          count: 1,
          totalQuantity: "1000",
          totalFee: "0",
          totalTax: "0",
          totalAmountEur: "1000",
        },
      ],
    );

    const patched = applyReplayNetQuantitiesToFilterTotals(
      totals,
      new Map([["EUR", 900]]),
    );

    expect(patched.totalQuantity).toBe(1000);
    expect(patched.quantityByCurrency).toEqual([
      { currency: "EUR", quantity: 1000 },
    ]);
  });
});

describe("applyLogbookListPatch replay override", () => {
  it("applies replayNetBySymbol on optimistic patches", async () => {
    const { applyLogbookListPatch } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const list = {
      rows: [],
      totalCount: 1,
      page: 1,
      pageSize: 25,
      pageCount: 1,
      filterTotals: {
        totalQuantity: 5,
        totalFee: 0,
        totalTax: 0,
        totalAmountEur: 10000,
        quantityCurrencies: ["EUR"],
        quantityUnit: "shares" as const,
        quantityByCurrency: [],
        byType: [],
        bySymbol: [
          {
            symbol: "A2JEXP",
            name: "BOOKING",
            count: 2,
            totalQuantity: 5,
            totalFee: 0,
            totalTax: 0,
            totalAmountEur: 10000,
            byType: [],
          },
          {
            symbol: "AAPL",
            name: "Apple",
            count: 1,
            totalQuantity: 10,
            totalFee: 0,
            totalTax: 0,
            totalAmountEur: 1500,
            byType: [],
          },
        ],
      },
    };
    const row = {
      id: "tx-split",
      transactionDate: "2026-04-08",
      transactionType: "stock_split",
      symbol: "A2JEXP",
      name: "BOOKING",
      quantity: 125,
      price: null,
      amountEur: 0,
      fee: null,
      tax: null,
      currency: "EUR",
      accountId: "acct-1",
      accountName: "Depot",
      accountColor: null,
      exchange: null,
      notes: "stock_split:5:125",
    };

    const next = applyLogbookListPatch(
      list,
      { op: "upsert", row, replayNetBySymbol: { A2JEXP: 125 } },
      {},
    );

    expect(
      next.filterTotals.bySymbol.find((row) => row.symbol === "A2JEXP")
        ?.totalQuantity,
    ).toBe(125);
    expect(
      next.filterTotals.bySymbol.find((row) => row.symbol === "AAPL")
        ?.totalQuantity,
    ).toBe(10);
    expect(next.filterTotals.totalQuantity).toBe(135);
  });
});

describe("mapLogbookSymbolTotals", () => {
  it("rolls up symbol and type aggregates", async () => {
    const { mapLogbookSymbolTotals } = await import(
      "@/lib/captain/reports/logbook-shared"
    );

    const totals = mapLogbookSymbolTotals([
      {
        symbol: "AAPL",
        name: "Apple",
        transactionType: "buy",
        count: 2,
        totalQuantity: 3,
        totalFee: 1,
        totalTax: 0,
        totalAmountEur: 300,
      },
      {
        symbol: "AAPL",
        name: "Apple",
        transactionType: "dividend",
        count: 1,
        totalQuantity: 0,
        totalFee: 0,
        totalTax: 0,
        totalAmountEur: 10,
      },
      {
        symbol: "MSFT",
        name: "Microsoft",
        transactionType: "sell",
        count: 1,
        totalQuantity: -1,
        totalFee: 0.5,
        totalTax: 0,
        totalAmountEur: 200,
      },
    ]);

    expect(totals).toHaveLength(2);
    expect(totals[0]?.symbol).toBe("AAPL");
    expect(totals[0]?.count).toBe(3);
    expect(totals[0]?.totalAmountEur).toBe(310);
    expect(totals[0]?.byType).toHaveLength(2);
    expect(totals[1]?.symbol).toBe("MSFT");
  });
});

describe("applyLogbookTotalsPatch", () => {
  it("increments global totals on create and decrements on delete", async () => {
    const { applyLogbookTotalsPatch } = await import(
      "@/lib/captain/reports/logbook-shared"
    );
    const totals = {
      count: 0,
      buyCount: 0,
      sellCount: 0,
      dividendCount: 0,
      netFlowEur: 0,
    };
    const row = {
      id: "tx-1",
      transactionDate: "2024-01-15",
      transactionType: "buy",
      symbol: "AAPL",
      name: "Apple",
      quantity: 1,
      price: 100,
      amountEur: 100,
      fee: null,
      tax: null,
      currency: "EUR",
      accountId: "acct-1",
      accountName: "Brokerage",
      accountColor: null,
      exchange: null,
      notes: null,
    };

    const created = applyLogbookTotalsPatch(totals, { op: "upsert", row }, []);
    expect(created.count).toBe(1);
    expect(created.buyCount).toBe(1);
    expect(created.netFlowEur).toBe(100);

    const removed = applyLogbookTotalsPatch(
      created,
      { op: "remove", rowId: row.id, row },
      [row],
    );
    expect(removed.count).toBe(0);
    expect(removed.buyCount).toBe(0);
    expect(removed.netFlowEur).toBe(0);
  });
});

describe("depot sell price precision (card 355332756)", () => {
  const sellRow: LogbookRow = {
    ...sampleRow,
    id: "tx-sell",
    transactionType: "sell",
    symbol: "FIXT",
    name: "Fixture Penny AG",
    quantity: -10000,
    price: 0.750086,
    amountEur: 7500.86,
    amount: 7500.86,
    fee: 0,
    tax: 0,
    exchange: null,
  };

  it("edit hydrates the stored 6-decimal price, not the broker's 0,7501", () => {
    const values = toFormValues(sellRow);
    expect(values.price).toBe("0,750086");
    expect(values.amountEur).toBe("7500,86");
    expect(values.quantity).toBe("10000");
  });

  it("save keeps 6 price decimals and the amount to the cent", () => {
    const result = buildLogbookTransactionPayload(toFormValues(sellRow));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.price).toBe(0.750086);
    expect(result.payload.amountEur).toBe(7500.86);
    expect(result.payload.quantity).toBe(-10000);
  });

  it.each(["-0,75", "abc"])(
    "rejects price %s with a clear message",
    (price) => {
      const values = { ...toFormValues(sellRow), price };
      expect(buildLogbookTransactionPayload(values)).toEqual({
        ok: false,
        code: "invalidPrice",
        message: "Enter a price of 0 or more",
      });
    },
  );

  it("blank price still saves (amount carries the trade)", () => {
    const values = { ...toFormValues(sellRow), price: "" };
    const result = buildLogbookTransactionPayload(values);
    expect(result.ok && result.payload.price).toBeNull();
  });
});

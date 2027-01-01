import { describe, expect, it } from "vitest";

import { parseGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import {
  btcOpeningBaseCurrencyHint,
  btcOpeningBasePriceFromRow,
  formatBtcQuantityAsSats,
  isBtcExchangeOpeningBalanceForm,
  normalizeBtcExchangeOpeningSubmitValues,
} from "@/lib/captain/reports/logbook-btc-opening-shared";
import {
  buildLogbookTransactionPayload,
  prepareLogbookSubmitValues,
  toFormValues,
} from "@/lib/captain/reports/logbook-form-shared";
import { applyLogbookTradeMath } from "@/lib/captain/reports/logbook-trade-math-shared";

describe("isBtcExchangeOpeningBalanceForm", () => {
  it("matches btc exchange opening balance for BTC", () => {
    expect(
      isBtcExchangeOpeningBalanceForm("btc_exchange", "opening_balance", "BTC"),
    ).toBe(true);
    expect(
      isBtcExchangeOpeningBalanceForm("btc_wallet", "opening_balance", "BTC"),
    ).toBe(false);
  });
});

describe("btcOpeningBaseCurrencyHint", () => {
  it("states portfolio base for amounts", () => {
    expect(btcOpeningBaseCurrencyHint("EUR")).toMatch(/Amounts in EUR/i);
  });
});

describe("normalizeBtcExchangeOpeningSubmitValues", () => {
  it("forces portfolio base currency on submit", () => {
    const values = {
      currency: "USD",
      transactionType: "opening_balance" as const,
      symbol: "BTC",
      quantity: "1",
    };
    expect(
      normalizeBtcExchangeOpeningSubmitValues(values, "btc_exchange", "EUR"),
    ).toMatchObject({ currency: "EUR" });
  });
});

describe("btcOpeningBasePriceFromRow", () => {
  it("derives base price from stored base amount for legacy USD rows", () => {
    expect(
      btcOpeningBasePriceFromRow({
        quantity: 1.5,
        amountBase: 60000,
        storedPrice: 42000.5,
        rowCurrency: "USD",
        baseCurrency: "EUR",
      }),
    ).toBeCloseTo(40000, 0);
  });
});

describe("formatBtcQuantityAsSats", () => {
  it("formats satoshis for fractional BTC", () => {
    expect(formatBtcQuantityAsSats(1.5, "de-DE")).toBe("150.000.000 sats");
  });
});

describe("BTC exchange opening balance in portfolio base", () => {
  it("derives per-BTC price from qty and total paid in EUR", () => {
    const result = applyLogbookTradeMath(
      { quantity: "1,5", price: "", amountEur: "60.000,00" },
      "amount",
      { amountEur: "60.000,00" },
    );
    expect(parseGermanMoneyInput(result.price)).toBeCloseTo(40000, 0);
  });

  it("builds payload with EUR base currency", () => {
    const values = toFormValues(
      null,
      "acct-1",
      "opening_balance",
      [{ id: "acct-1", accountType: "btc_exchange", nativeCurrency: "USD" }],
      { baseCurrency: "EUR" },
    );
    values.quantity = "1,5";
    values.price = "40.000,00";
    values.amountEur = "60.000,00";

    const built = buildLogbookTransactionPayload(values, {
      accountType: "btc_exchange",
      baseCurrency: "EUR",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.payload).toMatchObject({
      symbol: "BTC",
      transactionType: "opening_balance",
      quantity: 1.5,
      price: 40000,
      amountEur: 60000,
      currency: "EUR",
    });
  });

  it("defaults create form currency to portfolio base", () => {
    const values = toFormValues(
      null,
      "acct-1",
      "opening_balance",
      [{ id: "acct-1", accountType: "btc_exchange", nativeCurrency: "USD" }],
      { baseCurrency: "EUR" },
    );
    expect(values.currency).toBe("EUR");
  });

  it("rejects opening balance without total paid", () => {
    const values = toFormValues(
      null,
      "acct-1",
      "opening_balance",
      [{ id: "acct-1", accountType: "btc_exchange", nativeCurrency: "USD" }],
      { baseCurrency: "EUR" },
    );
    values.quantity = "1,5";
    values.price = "40.000,00";
    values.amountEur = "";

    const built = buildLogbookTransactionPayload(values, {
      accountType: "btc_exchange",
      baseCurrency: "EUR",
    });
    expect(built).toEqual({
      ok: false,
      code: "btcOpeningTotalRequired",
      message: "Enter the amount paid for cost basis",
    });
  });

  it("rejects opening balance when currency is not portfolio base", () => {
    const values = toFormValues(
      null,
      "acct-1",
      "opening_balance",
      [{ id: "acct-1", accountType: "btc_exchange", nativeCurrency: "USD" }],
      { baseCurrency: "EUR" },
    );
    values.quantity = "1,5";
    values.price = "40.000,00";
    values.amountEur = "60.000,00";
    values.currency = "USD";

    const submitValues = prepareLogbookSubmitValues(
      values,
      "btc_exchange",
      "EUR",
    );
    expect(submitValues.currency).toBe("EUR");

    const built = buildLogbookTransactionPayload(
      { ...values, currency: "USD" },
      { accountType: "btc_exchange", baseCurrency: "EUR" },
    );
    expect(built).toEqual({
      ok: false,
      code: "btcOpeningBaseCurrency",
      message: "Enter amounts in EUR",
      params: { code: "EUR" },
    });
  });
});

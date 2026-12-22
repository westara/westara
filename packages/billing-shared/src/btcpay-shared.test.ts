import { describe, expect, it } from "vitest";

import {
  BTCPAY_RENEWAL_LOOKBACK_DAYS,
  btcpayInvoiceMatchesAttempt,
  btcpayRenewalPeriodWindow,
  collectInactiveBtcpayPaymentMethodIds,
  copyPayloadForBtcpayMethod,
  eurosToCents,
  formatBtcpayAmountEur,
  inferBtcpayPaymentMethodKind,
  isBtcpayFailedWebhookType,
  isBtcpayRemoteSettledStatus,
  isBtcpaySettledWebhookType,
  mapBtcpayPaymentMethods,
  mapBtcpayRemoteStatus,
  nextSubscriptionPeriodEnd,
  shortenBtcpayDestination,
} from "./btcpay-shared";

describe("btcpay-shared", () => {
  it("formats EUR amounts for Greenfield", () => {
    expect(formatBtcpayAmountEur(12.99)).toBe("12.99");
    expect(formatBtcpayAmountEur(17)).toBe("17.00");
    expect(eurosToCents(12.99)).toBe(1299);
  });

  it("rejects non-positive amounts", () => {
    expect(() => formatBtcpayAmountEur(0)).toThrow("INVALID_BTCPAY_AMOUNT");
    expect(() => eurosToCents(-1)).toThrow("INVALID_BTCPAY_AMOUNT");
  });

  it("maps remote invoice statuses", () => {
    expect(mapBtcpayRemoteStatus("Settled")).toBe("settled");
    expect(mapBtcpayRemoteStatus("Expired")).toBe("expired");
    expect(mapBtcpayRemoteStatus("Processing")).toBe("processing");
    expect(mapBtcpayRemoteStatus("New")).toBe("pending");
    // Confirmed is intermediate (on-chain) — not final for fulfillment UI.
    expect(mapBtcpayRemoteStatus("Confirmed")).toBe("processing");
  });

  it("treats only Settled/Complete as final for activation", () => {
    expect(isBtcpayRemoteSettledStatus("Settled")).toBe(true);
    expect(isBtcpayRemoteSettledStatus("Complete")).toBe(true);
    expect(isBtcpayRemoteSettledStatus("Confirmed")).toBe(false);
    expect(isBtcpayRemoteSettledStatus("Processing")).toBe(false);
    expect(isBtcpayRemoteSettledStatus("Paid")).toBe(false);
  });

  it("classifies webhook types", () => {
    expect(isBtcpaySettledWebhookType("InvoiceSettled")).toBe(true);
    expect(isBtcpaySettledWebhookType("InvoicePaymentSettled")).toBe(true);
    expect(isBtcpayFailedWebhookType("InvoiceExpired")).toBe(true);
    expect(isBtcpayFailedWebhookType("InvoiceInvalid")).toBe(true);
    expect(isBtcpaySettledWebhookType("InvoiceCreated")).toBe(false);
  });

  it("extends period from prior end when still in the future", () => {
    const now = new Date("2026-07-01T12:00:00.000Z");
    const prior = new Date("2026-07-20T00:00:00.000Z");
    const end = nextSubscriptionPeriodEnd({
      now,
      priorPeriodEnd: prior,
      periodDays: 30,
    });
    expect(end.toISOString()).toBe("2026-08-19T00:00:00.000Z");
  });

  it("extends from now when prior end is past", () => {
    const now = new Date("2026-07-15T12:00:00.000Z");
    const prior = new Date("2026-07-01T00:00:00.000Z");
    const end = nextSubscriptionPeriodEnd({
      now,
      priorPeriodEnd: prior,
      periodDays: 30,
    });
    expect(end.toISOString()).toBe("2026-08-14T12:00:00.000Z");
  });

  it("builds a timestamptz-safe renewal floor and horizon in JS", () => {
    const now = new Date("2026-08-26T08:01:28.729Z");
    const { floor, horizon } = btcpayRenewalPeriodWindow({
      now,
      leadDays: 5,
    });
    expect(BTCPAY_RENEWAL_LOOKBACK_DAYS).toBe(14);
    expect(floor.toISOString()).toBe("2026-08-12T08:01:28.729Z");
    expect(horizon.toISOString()).toBe("2026-08-31T08:01:28.729Z");
  });

  it("validates remote invoice against local attempt", () => {
    const base = {
      remoteAmount: "12.99",
      remoteCurrency: "EUR",
      remoteStatus: "Settled",
      remoteMetadata: {
        household_id: "hh-1",
        target_plan_id: "saas_pro",
      },
      expectedAmountCents: 1299,
      expectedCurrency: "EUR",
      expectedHouseholdId: "hh-1",
      expectedPlanId: "saas_pro",
    };
    expect(btcpayInvoiceMatchesAttempt(base)).toEqual({ ok: true });
    expect(
      btcpayInvoiceMatchesAttempt({ ...base, remoteAmount: "1.00" }),
    ).toEqual({ ok: false, reason: "AMOUNT_MISMATCH" });
    expect(
      btcpayInvoiceMatchesAttempt({ ...base, remoteAmount: null }),
    ).toEqual({ ok: false, reason: "AMOUNT_MISSING" });
    expect(
      btcpayInvoiceMatchesAttempt({ ...base, remoteStatus: "Processing" }),
    ).toEqual({ ok: false, reason: "NOT_SETTLED" });
    expect(
      btcpayInvoiceMatchesAttempt({ ...base, remoteStatus: "Confirmed" }),
    ).toEqual({ ok: false, reason: "NOT_SETTLED" });
    expect(
      btcpayInvoiceMatchesAttempt({
        ...base,
        remoteMetadata: { household_id: "other", target_plan_id: "saas_pro" },
      }),
    ).toEqual({ ok: false, reason: "HOUSEHOLD_MISMATCH" });
  });

  it("classifies Greenfield v1 and v2 payment methods", () => {
    expect(inferBtcpayPaymentMethodKind({ paymentMethodId: "BTC-LN" })).toBe(
      "lightning",
    );
    expect(
      inferBtcpayPaymentMethodKind({
        paymentMethod: "BTC-LightningNetwork",
      }),
    ).toBe("lightning");
    expect(
      inferBtcpayPaymentMethodKind({
        paymentLink: "lightning:lnbc1abc",
      }),
    ).toBe("lightning");
    expect(inferBtcpayPaymentMethodKind({ destination: "lnbc1abc" })).toBe(
      "lightning",
    );
    expect(inferBtcpayPaymentMethodKind({ paymentMethodId: "BTC-CHAIN" })).toBe(
      "onchain",
    );
    expect(inferBtcpayPaymentMethodKind({ paymentMethod: "BTC" })).toBe(
      "onchain",
    );
    expect(inferBtcpayPaymentMethodKind({ destination: "bc1qabc" })).toBe(
      "onchain",
    );
    expect(
      inferBtcpayPaymentMethodKind({ paymentMethodId: "LBTC-CHAIN" }),
    ).toBe(null);
  });

  it("maps payment methods lightning-first and skips inactive/unknown", () => {
    expect(mapBtcpayPaymentMethods(null)).toEqual([]);
    expect(
      mapBtcpayPaymentMethods([
        {
          paymentMethodId: "BTC-CHAIN",
          destination: "bc1qpayaddress0001",
          paymentLink: "bitcoin:bc1qpayaddress0001?amount=0.0002",
          due: "0.0002",
          cryptoCode: "BTC",
        },
        {
          paymentMethodId: "BTC-LN",
          destination: "lnbc1invoice",
          due: "0.0002",
        },
        {
          paymentMethodId: "BTC-LN",
          destination: "lnbc1duplicate",
        },
        {
          paymentMethodId: "BTC-CHAIN",
          activated: false,
          destination: "bc1qinactive",
        },
        { paymentMethodId: "LBTC-CHAIN", destination: "lq1skip" },
      ]),
    ).toEqual([
      {
        kind: "lightning",
        paymentLink: "lightning:lnbc1invoice",
        destination: "lnbc1invoice",
        amountCrypto: "0.0002",
        cryptoCode: "BTC",
      },
      {
        kind: "onchain",
        paymentLink: "bitcoin:bc1qpayaddress0001?amount=0.0002",
        destination: "bc1qpayaddress0001",
        amountCrypto: "0.0002",
        cryptoCode: "BTC",
      },
    ]);
  });

  it("unwraps wrapped payment-method payloads and lists inactive ids", () => {
    expect(
      collectInactiveBtcpayPaymentMethodIds({
        paymentMethods: [
          { paymentMethodId: "BTC-LN", activated: false },
          { paymentMethodId: "BTC-CHAIN", activated: true },
        ],
      }),
    ).toEqual(["BTC-LN"]);
  });

  it("copies BIP21 for on-chain and bolt11 for Lightning", () => {
    expect(
      copyPayloadForBtcpayMethod({
        kind: "onchain",
        paymentLink: "bitcoin:bc1qpay?amount=0.0002",
        destination: "bc1qpay",
        amountCrypto: "0.0002",
        cryptoCode: "BTC",
      }),
    ).toBe("bitcoin:bc1qpay?amount=0.0002");
    expect(
      copyPayloadForBtcpayMethod({
        kind: "lightning",
        paymentLink: "lightning:lnbc1invoice",
        destination: "lnbc1invoice",
        amountCrypto: "0.0002",
        cryptoCode: "BTC",
      }),
    ).toBe("lnbc1invoice");
  });

  it("shortens long destinations and leaves short ones intact", () => {
    expect(shortenBtcpayDestination("bc1qshort")).toBe("bc1qshort");
    expect(
      shortenBtcpayDestination("bc1qvrndln2r7n29f6rtycxjrdxmrp0y2z2extra", {
        head: 10,
        tail: 6,
      }),
    ).toBe("bc1qvrndln…2extra");
  });
});

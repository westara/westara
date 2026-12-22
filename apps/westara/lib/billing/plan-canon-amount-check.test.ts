import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pricesRetrieve = vi.hoisted(() => vi.fn());
const loggerWarn = vi.hoisted(() => vi.fn());
const stripeClientBox = vi.hoisted(() => ({
  client: null as object | null,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () =>
    stripeClientBox.client ?? {
      prices: { retrieve: pricesRetrieve },
    },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: loggerWarn,
    error: vi.fn(),
  },
}));

import {
  resetStripePriceAmountCacheForTests,
  setStripePriceAmountCacheClockForTests,
  warnIfStripePricesDivergeFromCanon,
} from "@/lib/billing/plan-canon-amount-check";

const RETRIEVE_OPTIONS = {
  timeout: 1500,
  maxNetworkRetries: 0,
} as const;

const SUCCESS_TTL_MS = 60 * 60 * 1000;
const ERROR_TTL_MS = 5 * 60 * 1000;

const soloMonth = {
  planId: "saas_pro",
  interval: "month" as const,
  priceId: "price_solo_month",
};

describe("warnIfStripePricesDivergeFromCanon", () => {
  beforeEach(() => {
    pricesRetrieve.mockReset();
    loggerWarn.mockReset();
    stripeClientBox.client = null;
    resetStripePriceAmountCacheForTests();
  });

  it("emits a structured warn when a retrieved Stripe amount disagrees with the canon", async () => {
    pricesRetrieve.mockResolvedValue({ unit_amount: 1111, currency: "eur" });
    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    expect(pricesRetrieve).toHaveBeenCalledWith(
      "price_solo_month",
      undefined,
      RETRIEVE_OPTIONS,
    );
    expect(loggerWarn).toHaveBeenCalledWith(
      "billing.plans.canon_amount_mismatch",
      expect.objectContaining({
        planId: "saas_pro",
        interval: "month",
        stripeAmountMinor: 1111,
        stripeCurrency: "eur",
        canonAmountMinor: 1299,
        canonCurrency: "EUR",
      }),
    );
  });

  it("logs the mismatch through a real Stripe client whose HTTP is intercepted", async () => {
    const fetchMock = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            id: "price_solo_month",
            object: "price",
            active: true,
            currency: "eur",
            unit_amount: 1111,
            type: "recurring",
            livemode: false,
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              "request-id": "req_test_canon",
            },
          },
        ),
    );
    stripeClientBox.client = new Stripe("sk_test_dummy", {
      httpClient: Stripe.createFetchHttpClient(
        fetchMock as unknown as typeof fetch,
      ),
      maxNetworkRetries: 2,
    });

    await warnIfStripePricesDivergeFromCanon([soloMonth]);

    expect(pricesRetrieve).not.toHaveBeenCalled();
    expect(loggerWarn).toHaveBeenCalledWith(
      "billing.plans.canon_amount_mismatch",
      expect.objectContaining({
        planId: "saas_pro",
        interval: "month",
        stripeAmountMinor: 1111,
        stripeCurrency: "eur",
        canonAmountMinor: 1299,
        canonCurrency: "EUR",
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/v1/prices/price_solo_month");
    expect((init?.method ?? "GET").toUpperCase()).toBe("GET");
  });

  it("stays quiet when Stripe matches the canon or the retrieve is unavailable", async () => {
    pricesRetrieve.mockResolvedValue({ unit_amount: 1299, currency: "eur" });
    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    expect(loggerWarn).not.toHaveBeenCalled();

    resetStripePriceAmountCacheForTests();
    pricesRetrieve.mockRejectedValue(new Error("stripe down"));
    await warnIfStripePricesDivergeFromCanon([
      {
        planId: "saas_pro",
        interval: "year",
        priceId: "price_solo_year",
      },
    ]);
    expect(loggerWarn).not.toHaveBeenCalled();
  });

  it("retrieves every price in parallel", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    pricesRetrieve.mockImplementation(async (priceId: string) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await gate;
      inFlight -= 1;
      return {
        unit_amount: priceId === "price_family_month" ? 1799 : 1299,
        currency: "eur",
      };
    });

    const pending = warnIfStripePricesDivergeFromCanon([
      soloMonth,
      {
        planId: "saas_family",
        interval: "month",
        priceId: "price_family_month",
      },
    ]);
    await vi.waitFor(() => {
      expect(pricesRetrieve).toHaveBeenCalledTimes(2);
    });
    expect(maxInFlight).toBe(2);
    expect(pricesRetrieve).toHaveBeenCalledWith(
      "price_solo_month",
      undefined,
      RETRIEVE_OPTIONS,
    );
    expect(pricesRetrieve).toHaveBeenCalledWith(
      "price_family_month",
      undefined,
      RETRIEVE_OPTIONS,
    );
    release();
    await pending;
    expect(loggerWarn).not.toHaveBeenCalled();
  });

  it("caches a successful retrieve for one hour", async () => {
    let now = 1_000_000;
    setStripePriceAmountCacheClockForTests(() => now);
    pricesRetrieve.mockResolvedValue({ unit_amount: 1299, currency: "eur" });

    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    now += SUCCESS_TTL_MS - 1;
    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    expect(pricesRetrieve).toHaveBeenCalledTimes(1);

    now += 1;
    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    expect(pricesRetrieve).toHaveBeenCalledTimes(2);
  });

  it("caches a failed retrieve for five minutes, then retries", async () => {
    let now = 5_000;
    setStripePriceAmountCacheClockForTests(() => now);
    pricesRetrieve.mockRejectedValue(new Error("stripe down"));

    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    now += ERROR_TTL_MS - 1;
    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    expect(pricesRetrieve).toHaveBeenCalledTimes(1);
    expect(loggerWarn).not.toHaveBeenCalled();

    now += 1;
    pricesRetrieve.mockResolvedValue({ unit_amount: 1111, currency: "eur" });
    await warnIfStripePricesDivergeFromCanon([soloMonth]);
    expect(pricesRetrieve).toHaveBeenCalledTimes(2);
    expect(loggerWarn).toHaveBeenCalledWith(
      "billing.plans.canon_amount_mismatch",
      expect.objectContaining({
        stripeAmountMinor: 1111,
        canonAmountMinor: 1299,
      }),
    );
  });
});

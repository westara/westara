import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SelectFields = Record<string, unknown>;

const btcpayDb = vi.hoisted(() => ({
  settled: [] as Array<{
    planId: string;
    kind: string;
    amountCents: number;
    settledAt: Date;
    periodEnd: Date | null;
  }>,
  inserted: [] as Array<Record<string, unknown>>,
}));
const listAmountEuros = vi.hoisted(() => ({ value: 12.99 }));
const createBtcpayInvoice = vi.hoisted(() =>
  vi.fn(async (_input: { amount: string }) => ({
    id: "inv_new",
    status: "New",
    checkoutLink: "https://pay.example.test/i/inv_new",
  })),
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/btcpay-client", () => ({
  BtcpayClientError: class BtcpayClientError extends Error {},
  createBtcpayInvoice,
  markBtcpayInvoiceInvalid: vi.fn(async () => true),
}));
vi.mock("@/lib/billing/btcpay-activate", () => ({
  abandonOtherOpenBtcpayInvoices: vi.fn(),
}));
vi.mock("@/lib/billing/billing-analytics", () => ({
  logBillingAnalytics: vi.fn(),
}));
vi.mock("@/lib/billing/config", () => ({
  getAppBaseUrl: () => "https://app.example.test",
  getBtcpayPeriodDays: () => 30,
  getBtcpayGraceDays: () => 3,
  getBtcpayPlanAmountEuros: () => listAmountEuros.value,
}));
vi.mock("@/lib/billing/mode", () => ({
  assertBtcpayConfiguredForCheckout: vi.fn(),
  assertSaaSSubscriptionsEnabled: vi.fn(),
}));
vi.mock("@/lib/billing/refuse-demo-billing", () => ({
  refuseDemoSubscription: vi.fn(async () => undefined),
}));
vi.mock("@/lib/billing/signup-trial", () => ({
  expireSignupTrialIfNeeded: vi.fn(),
}));
vi.mock("@/lib/billing/withdrawal-consent-audit", () => ({
  recordWithdrawalConsentAudit: vi.fn(),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: vi.fn(async () => ({})),
}));
vi.mock("@/lib/billing/load-saas-billing-row", () => ({
  hasStripeActiveSubscription: () => false,
  householdHasActivePaidSubscription: () => true,
  loadSaasBillingRow: vi.fn(async () => ({
    planId: "saas_pro",
    billingMode: "subscription",
    paymentMethod: "btcpay",
    subscriptionStatus: "active",
    stripeSubscriptionId: null,
  })),
}));

/** Answers each select by the columns it asks for. */
function selectChain(fields: SelectFields) {
  const rows = (): unknown[] => {
    if ("email" in fields) return [{ email: "captain@example.test" }];
    if ("amountCents" in fields) return btcpayDb.settled;
    return [];
  };
  const chain = {
    from: () => chain,
    where: () => chain,
    orderBy: () => chain,
    limit: async () => rows(),
  };
  return chain;
}

vi.mock("@/lib/db", () => {
  const db = {
    select: (fields: SelectFields) => selectChain(fields),
    execute: async () => undefined,
    insert: () => ({
      values: async (row: Record<string, unknown>) => {
        btcpayDb.inserted.push(row);
      },
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
    transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { withServiceDb: async (fn: (d: unknown) => unknown) => fn(db) };
});

import {
  createBtcpayRenewalInvoiceForHousehold,
  isPostgresUniqueViolation,
} from "@/lib/billing/btcpay-checkout";

describe("isPostgresUniqueViolation", () => {
  it("detects Postgres 23505 on error and nested cause", () => {
    expect(isPostgresUniqueViolation({ code: "23505" })).toBe(true);
    expect(
      isPostgresUniqueViolation({
        message: "wrapped",
        cause: { code: "23505" },
      }),
    ).toBe(true);
    expect(isPostgresUniqueViolation({ code: "23503" })).toBe(false);
    expect(
      isPostgresUniqueViolation({
        message: "wrapped",
        cause: { code: "23503" },
      }),
    ).toBe(false);
    expect(isPostgresUniqueViolation(new Error("nope"))).toBe(false);
    expect(isPostgresUniqueViolation(null)).toBe(false);
    expect(isPostgresUniqueViolation(undefined)).toBe(false);
  });
});

describe("BTCPay renewal amount (founder price, AGB Ziffer 6 Abs. 3)", () => {
  const day = 24 * 60 * 60 * 1000;
  function settled(
    iso: string,
    overrides: Partial<(typeof btcpayDb.settled)[number]> = {},
  ) {
    const settledAt = new Date(iso);
    return {
      planId: "saas_pro",
      kind: "renewal",
      amountCents: 1299,
      settledAt,
      periodEnd: new Date(settledAt.getTime() + 30 * day),
      ...overrides,
    };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-01T12:00:00Z"));
    btcpayDb.settled = [];
    btcpayDb.inserted = [];
    createBtcpayInvoice.mockClear();
    // The list amount went up after the founder window.
    listAmountEuros.value = 15.99;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function renew(): Promise<void> {
    await createBtcpayRenewalInvoiceForHousehold({
      householdId: "00000000-0000-4000-8000-000000000001",
      ownerUserId: "user_1",
      planId: "saas_pro",
    });
  }

  it("founder renewal keeps the booked amount after the list amount changed", async () => {
    // Booked 20 Dec 2026, renewed without a break (one renewal paid late,
    // inside the grace windows).
    btcpayDb.settled = [
      settled("2027-02-18T00:00:00Z"),
      settled("2027-01-22T00:00:00Z"),
      settled("2026-12-20T00:00:00Z", { kind: "checkout" }),
    ];

    await renew();

    expect(createBtcpayInvoice).toHaveBeenCalledTimes(1);
    expect(createBtcpayInvoice.mock.calls[0]?.[0]).toMatchObject({
      amount: "12.99",
    });
    expect(btcpayDb.inserted[0]).toMatchObject({
      kind: "renewal",
      amountCents: 1299,
    });
  });

  it("non-founder renewal (booked after the cutoff) uses the list amount", async () => {
    btcpayDb.settled = [
      settled("2027-02-10T00:00:00Z", { kind: "checkout", amountCents: 1599 }),
    ];

    await renew();

    expect(createBtcpayInvoice.mock.calls[0]?.[0]).toMatchObject({
      amount: "15.99",
    });
    expect(btcpayDb.inserted[0]).toMatchObject({ amountCents: 1599 });
  });

  it("a break ends the founder price: renewal uses the list amount", async () => {
    btcpayDb.settled = [
      // New booking after the founder run expired (period end 31 Dec 2026).
      settled("2027-02-10T00:00:00Z", { kind: "checkout", amountCents: 1599 }),
      settled("2026-12-01T00:00:00Z", { kind: "checkout" }),
    ];

    await renew();

    expect(createBtcpayInvoice.mock.calls[0]?.[0]).toMatchObject({
      amount: "15.99",
    });
  });

  it("a plan change ends the founder price: renewal uses the list amount", async () => {
    btcpayDb.settled = [
      settled("2027-02-10T00:00:00Z", { amountCents: 1299 }),
      settled("2027-01-11T00:00:00Z", { kind: "checkout", amountCents: 1299 }),
      // Family before the switch to Solo, without a gap.
      settled("2026-12-15T00:00:00Z", {
        planId: "saas_family",
        kind: "checkout",
        amountCents: 1799,
      }),
    ];

    await renew();

    expect(createBtcpayInvoice.mock.calls[0]?.[0]).toMatchObject({
      amount: "15.99",
    });
  });
});

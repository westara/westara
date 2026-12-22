import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withServiceDbMock = vi.fn();
const invoicesListMock = vi.hoisted(() => vi.fn());
const stripeConfigured = vi.hoisted(() => ({ value: false }));

vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: async () => "sandbox" as const,
  readStripeAccountMode: () => "sandbox" as const,
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
  // Settings load uses the owner role. The row names sandbox explicitly.
  withOwnerDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                flags: {},
                billing: { stripeMode: "sandbox" },
                btcWatch: {},
                connectors: {},
                updatedAt: null,
                updatedBy: null,
              },
            ],
          }),
        }),
      }),
    }),
}));

vi.mock("@/lib/billing/config", () => ({
  getBtcpayBaseUrl: () => "https://pay.example",
  getStripeSecretKey: () => "sk_test_x",
  isStripeConfigured: () => stripeConfigured.value,
}));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    invoices: { list: invoicesListMock },
  }),
  stripeIdMode: () => "sandbox" as const,
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import {
  getOpsArchivedTenantPayments,
  getOpsTenantPayments,
} from "@/lib/ops/tenant-payments";

const HOUSEHOLD_ID = "11111111-1111-1111-1111-111111111111";

function archiveLookupDb(
  row: {
    householdId: string;
    stripeCustomerId: string | null;
    stripeCustomerIdSandbox?: string | null;
  } | null,
) {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (row ? [row] : []),
        }),
      }),
    }),
  };
}

function householdLookupDb(
  row: {
    householdId: string;
    stripeCustomerId: string | null;
    stripeCustomerIdSandbox?: string | null;
  } | null,
) {
  return {
    select: () => ({
      from: () => ({
        leftJoin: () => ({
          where: () => ({
            limit: async () => (row ? [row] : []),
          }),
        }),
      }),
    }),
  };
}

function invoiceAndConsentDb(input: {
  invoices: Array<{
    id: string;
    btcpayInvoiceId: string;
    createdAt: Date;
    status: string;
    kind: string;
    planId: string;
    amountCents: number;
    currency: string;
  }>;
  consents: Array<{
    id: number;
    createdAt: Date;
    metadata: Record<string, unknown> | null;
  }>;
}) {
  let selectCount = 0;
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => {
              selectCount += 1;
              return selectCount === 1 ? input.invoices : input.consents;
            },
          }),
        }),
      }),
    }),
  };
}

describe("getOpsTenantPayments", () => {
  beforeEach(() => {
    stripeConfigured.value = false;
    invoicesListMock.mockReset();
    withServiceDbMock.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns null only when the household is missing", async () => {
    withServiceDbMock.mockImplementationOnce(
      async (fn: (db: unknown) => Promise<unknown>) =>
        fn(householdLookupDb(null)),
    );

    await expect(getOpsTenantPayments(HOUSEHOLD_ID)).resolves.toBeNull();
    expect(invoicesListMock).not.toHaveBeenCalled();
  });

  it("returns an empty snapshot when the household exists without billing", async () => {
    withServiceDbMock
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(
          householdLookupDb({
            householdId: HOUSEHOLD_ID,
            stripeCustomerId: null,
          }),
        ),
      )
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(invoiceAndConsentDb({ invoices: [], consents: [] })),
      );

    await expect(getOpsTenantPayments(HOUSEHOLD_ID)).resolves.toEqual({
      householdId: HOUSEHOLD_ID,
      events: [],
      stripeError: null,
    });
    expect(invoicesListMock).not.toHaveBeenCalled();
  });

  it("maps household-scoped BTCPay and consent rows", async () => {
    withServiceDbMock
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(
          householdLookupDb({
            householdId: HOUSEHOLD_ID,
            stripeCustomerId: null,
          }),
        ),
      )
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(
          invoiceAndConsentDb({
            invoices: [
              {
                id: "row-1",
                btcpayInvoiceId: "inv_btc",
                createdAt: new Date("2026-08-03T00:00:00.000Z"),
                status: "settled",
                kind: "plan_change",
                planId: "saas_pro",
                amountCents: 1299,
                currency: "EUR",
              },
            ],
            consents: [
              {
                id: 9,
                createdAt: new Date("2026-08-02T00:00:00.000Z"),
                metadata: {
                  planId: "saas_family",
                  paymentMethod: "stripe",
                  mode: "upgraded",
                },
              },
            ],
          }),
        ),
      );

    const snapshot = await getOpsTenantPayments(HOUSEHOLD_ID);
    expect(snapshot?.events.map((event) => event.kind)).toEqual([
      "btcpay_invoice",
      "withdrawal_consent",
    ]);
    expect(snapshot?.events[0]?.href).toContain("inv_btc");
    expect(invoicesListMock).not.toHaveBeenCalled();
  });

  it("lists Stripe invoices when the household has a customer id", async () => {
    stripeConfigured.value = true;
    invoicesListMock.mockResolvedValue({
      data: [
        {
          id: "in_1",
          created: 1_723_161_600,
          status: "paid",
          amount_paid: 1799,
          amount_due: 0,
          currency: "eur",
          billing_reason: "subscription_cycle",
        },
      ],
    });
    withServiceDbMock
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(
          householdLookupDb({
            householdId: HOUSEHOLD_ID,
            stripeCustomerId: "cus_live",
            stripeCustomerIdSandbox: "cus_live",
          }),
        ),
      )
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(invoiceAndConsentDb({ invoices: [], consents: [] })),
      );

    const snapshot = await getOpsTenantPayments(HOUSEHOLD_ID);
    expect(invoicesListMock).toHaveBeenCalledWith({
      customer: "cus_live",
      limit: 12,
    });
    expect(snapshot?.events[0]?.kind).toBe("stripe_invoice");
    expect(snapshot?.events[0]?.href).toContain("in_1");
    expect(snapshot?.stripeError).toBeNull();
  });
});

const ARCHIVE_ID = "22222222-2222-4222-8222-222222222222";

describe("getOpsArchivedTenantPayments", () => {
  beforeEach(() => {
    stripeConfigured.value = false;
    invoicesListMock.mockReset();
    withServiceDbMock.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when the archive row is missing", async () => {
    withServiceDbMock.mockImplementationOnce(
      async (fn: (db: unknown) => Promise<unknown>) =>
        fn(archiveLookupDb(null)),
    );

    await expect(getOpsArchivedTenantPayments(ARCHIVE_ID)).resolves.toBeNull();
    expect(invoicesListMock).not.toHaveBeenCalled();
  });

  it("loads Stripe and consent without requiring a live household", async () => {
    stripeConfigured.value = true;
    invoicesListMock.mockResolvedValue({
      data: [
        {
          id: "in_archived",
          created: 1_723_161_600,
          status: "paid",
          amount_paid: 1299,
          amount_due: 0,
          currency: "eur",
          billing_reason: "subscription_create",
        },
      ],
    });
    withServiceDbMock
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(
          archiveLookupDb({
            householdId: HOUSEHOLD_ID,
            stripeCustomerId: "cus_live_archived",
            stripeCustomerIdSandbox: "cus_archived",
          }),
        ),
      )
      .mockImplementationOnce(async (fn: (db: unknown) => Promise<unknown>) =>
        fn(
          invoiceAndConsentDb({
            invoices: [],
            consents: [
              {
                id: 4,
                createdAt: new Date("2026-08-01T00:00:00.000Z"),
                metadata: {
                  planId: "saas_pro",
                  paymentMethod: "stripe",
                  mode: "checkout",
                },
              },
            ],
          }),
        ),
      );

    const snapshot = await getOpsArchivedTenantPayments(ARCHIVE_ID);
    expect(snapshot?.householdId).toBe(HOUSEHOLD_ID);
    expect(snapshot?.events.map((event) => event.kind).sort()).toEqual([
      "stripe_invoice",
      "withdrawal_consent",
    ]);
    expect(invoicesListMock).toHaveBeenCalledWith({
      customer: "cus_archived",
      limit: 12,
    });
  });
});

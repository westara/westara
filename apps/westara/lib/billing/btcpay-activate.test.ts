import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withServiceDbMock = vi.fn();
const getBtcpayInvoiceMock = vi.hoisted(() => vi.fn());
const revalidateMock = vi.hoisted(() => vi.fn(async () => undefined));
const logTransitionMock = vi.hoisted(() => vi.fn());
const credentialsState = vi.hoisted(() => ({ value: true }));

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
}));

vi.mock("@/lib/billing/btcpay-client", () => ({
  getBtcpayInvoice: (...args: unknown[]) => getBtcpayInvoiceMock(...args),
  markBtcpayInvoiceInvalid: vi.fn(async () => true),
}));

vi.mock("@/lib/billing/config", () => ({
  hasBtcpayCredentials: () => credentialsState.value,
}));

vi.mock("@/lib/entitlements/invalidate-entitlements-cache", () => ({
  revalidateEntitlementsForHousehold: revalidateMock,
}));

vi.mock("@/lib/billing/billing-analytics", () => ({
  logBillingSubscriptionTransition: logTransitionMock,
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

const recordBtcpayTaxMock = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/billing/tax-documents", () => ({
  recordPaidBtcpayInvoiceSafe: recordBtcpayTaxMock,
}));

import { activateSubscriptionFromBtcpayInvoice } from "@/lib/billing/btcpay-activate";

const HOUSEHOLD_ID = "11111111-1111-1111-1111-111111111111";
const INVOICE_ID = "inv_settle_1";

type InvoiceLookup = {
  id: string;
  householdId: string;
  planId: string;
  status: string;
  periodDays: number;
  periodEnd: Date | null;
  metadata: Record<string, unknown> | null;
  amountCents: number;
  currency: string;
  settledAt: Date | null;
};

function pendingInvoice(overrides?: Partial<InvoiceLookup>): InvoiceLookup {
  return {
    id: "local-uuid",
    householdId: HOUSEHOLD_ID,
    planId: "saas_pro",
    status: "pending",
    periodDays: 30,
    periodEnd: null,
    metadata: { upgrade_source: "usage_tab" },
    amountCents: 1299,
    currency: "EUR",
    settledAt: null,
    ...overrides,
  };
}

function settledRemoteInvoice(amount = "12.99") {
  return {
    id: INVOICE_ID,
    checkoutLink: "https://pay.example/i/1",
    status: "Settled",
    amount,
    currency: "EUR",
    metadata: {
      household_id: HOUSEHOLD_ID,
      target_plan_id: "saas_pro",
    },
  };
}

/**
 * Mock the two withServiceDb call sites in activate:
 * 1) outer invoice lookup (select/limit)
 * 2) transaction settle (execute, select×2, update claim + optional household)
 */
function mockActivateDb(options: {
  invoice: InvoiceLookup | null;
  claimLoses?: boolean;
  household?: {
    planId: string;
    billingMode: string;
    subscriptionStatus: string;
    currentPeriodEnd: Date | null;
  };
}) {
  const householdWrites: Array<Record<string, unknown>> = [];
  const claimAttempts: Array<Record<string, unknown>> = [];

  const household = options.household ?? {
    planId: "saas_free",
    billingMode: "none",
    subscriptionStatus: "none",
    currentPeriodEnd: null,
  };

  let callIndex = 0;

  withServiceDbMock.mockImplementation(
    async (fn: (db: unknown) => Promise<unknown>) => {
      callIndex += 1;

      // Third+ calls: abandon leftover open invoices (select + optional updates).
      if (callIndex >= 3) {
        const db = {
          select: () => ({
            from: () => ({
              where: async () => [],
            }),
          }),
          update: () => ({
            set: () => ({
              where: async () => undefined,
            }),
          }),
        };
        return fn(db);
      }

      // First call: invoice lookup only.
      if (callIndex === 1) {
        const db = {
          select: () => ({
            from: () => ({
              where: () => ({
                limit: async () => (options.invoice ? [options.invoice] : []),
              }),
            }),
          }),
        };
        return fn(db);
      }

      // Second call: transaction settle.
      let txSelects = 0;
      const tx = {
        execute: vi.fn(async () => undefined),
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => {
                txSelects += 1;
                if (txSelects === 1) {
                  if (!options.invoice) return [];
                  return [
                    {
                      status: options.invoice.status,
                      settledAt: options.invoice.settledAt,
                      periodDays: options.invoice.periodDays,
                      periodEnd: options.invoice.periodEnd,
                    },
                  ];
                }
                return [household];
              },
            }),
          }),
        }),
        update: () => ({
          set: (values: Record<string, unknown>) => ({
            where: () => {
              // Claim path: `.returning()`; household path: `await where()`.
              // Intentional thenable dual API (Drizzle) — not a floating Promise.
              return {
                returning: async () => {
                  claimAttempts.push(values);
                  if (options.claimLoses) return [];
                  return [{ id: options.invoice?.id ?? "claimed" }];
                },
                // biome-ignore lint/suspicious/noThenProperty: Drizzle where() mock is awaitable + .returning()
                then(
                  onFulfilled?: (v: unknown) => unknown,
                  onRejected?: (e: unknown) => unknown,
                ) {
                  householdWrites.push(values);
                  return Promise.resolve(undefined).then(
                    onFulfilled,
                    onRejected,
                  );
                },
              };
            },
          }),
        }),
      };

      const db = {
        transaction: async (inner: (t: typeof tx) => Promise<unknown>) =>
          inner(tx),
      };
      return fn(db);
    },
  );

  return { householdWrites, claimAttempts };
}

describe("activateSubscriptionFromBtcpayInvoice", () => {
  beforeEach(() => {
    credentialsState.value = true;
    getBtcpayInvoiceMock.mockReset();
    revalidateMock.mockClear();
    logTransitionMock.mockClear();
    withServiceDbMock.mockReset();
    recordBtcpayTaxMock.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("throws retryable when local invoice row is missing (create race)", async () => {
    mockActivateDb({ invoice: null });

    await expect(
      activateSubscriptionFromBtcpayInvoice(INVOICE_ID),
    ).rejects.toMatchObject({
      message: "INVOICE_UNKNOWN",
      retryable: true,
    });
    expect(getBtcpayInvoiceMock).not.toHaveBeenCalled();
  });

  it("returns alreadySettled without re-applying when invoice is settled", async () => {
    const settledAt = new Date("2026-07-01T00:00:00.000Z");
    const periodEnd = new Date("2026-07-31T00:00:00.000Z");
    const { householdWrites, claimAttempts } = mockActivateDb({
      invoice: pendingInvoice({
        status: "settled",
        settledAt,
        periodEnd,
      }),
    });

    const result = await activateSubscriptionFromBtcpayInvoice(INVOICE_ID);
    expect(result).toEqual({ applied: true, alreadySettled: true });
    expect(getBtcpayInvoiceMock).not.toHaveBeenCalled();
    expect(recordBtcpayTaxMock).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: HOUSEHOLD_ID,
        sourceId: INVOICE_ID,
        grossCents: 1299,
      }),
    );
    expect(claimAttempts).toHaveLength(0);
    expect(householdWrites).toHaveLength(0);
    expect(revalidateMock).not.toHaveBeenCalled();
  });

  it("does not double-extend when concurrent settle loses the claim", async () => {
    const { householdWrites, claimAttempts } = mockActivateDb({
      invoice: pendingInvoice({ status: "pending" }),
      claimLoses: true,
    });

    getBtcpayInvoiceMock.mockResolvedValue(settledRemoteInvoice());

    const result = await activateSubscriptionFromBtcpayInvoice(INVOICE_ID);
    expect(result).toEqual({ applied: true, alreadySettled: true });
    expect(claimAttempts).toHaveLength(1);
    expect(householdWrites).toHaveLength(0);
    expect(revalidateMock).not.toHaveBeenCalled();
  });

  it("applies plan once when settle claim wins", async () => {
    const { householdWrites, claimAttempts } = mockActivateDb({
      invoice: pendingInvoice({ status: "processing" }),
      claimLoses: false,
    });

    getBtcpayInvoiceMock.mockResolvedValue(settledRemoteInvoice());

    const result = await activateSubscriptionFromBtcpayInvoice(INVOICE_ID);
    expect(result.applied).toBe(true);
    expect(result.alreadySettled).toBe(false);
    expect(claimAttempts).toHaveLength(1);
    expect(householdWrites).toHaveLength(1);
    expect(householdWrites[0]?.planId).toBe("saas_pro");
    expect(householdWrites[0]?.paymentMethod).toBe("btcpay");
    expect(revalidateMock).toHaveBeenCalledWith(HOUSEHOLD_ID);
    expect(recordBtcpayTaxMock).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: HOUSEHOLD_ID,
        sourceId: INVOICE_ID,
        grossCents: 1299,
        currency: "EUR",
      }),
    );
  });

  it("rejects permanent amount mismatch without throwing (keeps webhook claim)", async () => {
    mockActivateDb({
      invoice: pendingInvoice({ amountCents: 1299 }),
    });
    getBtcpayInvoiceMock.mockResolvedValue(settledRemoteInvoice("1.00"));

    const result = await activateSubscriptionFromBtcpayInvoice(INVOICE_ID);
    expect(result).toEqual({ applied: false, alreadySettled: false });
    expect(revalidateMock).not.toHaveBeenCalled();
  });

  it("throws retryable when BTCPay credentials are missing", async () => {
    credentialsState.value = false;
    mockActivateDb({ invoice: pendingInvoice() });

    await expect(
      activateSubscriptionFromBtcpayInvoice(INVOICE_ID),
    ).rejects.toMatchObject({
      message: "BTCPAY_NOT_CONFIGURED",
      retryable: true,
    });
  });
});

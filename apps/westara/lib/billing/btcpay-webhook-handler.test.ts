import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withServiceDbMock = vi.fn();
const claimInserted = vi.hoisted(() => ({ value: true }));
const processedIds = vi.hoisted(() => new Set<string>());
const releaseCalls = vi.hoisted(() => [] as string[]);
const activateMock = vi.hoisted(() =>
  vi.fn(async () => ({ applied: true, alreadySettled: false })),
);
const markFailedMock = vi.hoisted(() => vi.fn(async () => undefined));
const markProcessingMock = vi.hoisted(() => vi.fn(async () => undefined));
const secretState = vi.hoisted(() => ({
  secret: "whsec_test" as string | null,
}));
const subscriptionsEnabled = vi.hoisted(() => ({ value: true }));

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
}));

const storeIdState = vi.hoisted(() => ({
  storeId: "store_westara" as string | null,
}));

vi.mock("@/lib/billing/config", () => ({
  getBtcpayWebhookSecret: () => secretState.secret,
  getBtcpayStoreId: () => storeIdState.storeId,
  isSubscriptionBillingEnabled: () => subscriptionsEnabled.value,
}));

vi.mock("@/lib/billing/btcpay-activate", () => ({
  activateSubscriptionFromBtcpayInvoice: activateMock,
  markBtcpayInvoiceFailed: markFailedMock,
  markBtcpayInvoiceProcessing: markProcessingMock,
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: async () => ({
    billing: { stripeMode: "sandbox" as const },
  }),
  peekPlatformRuntimeSettings: () => ({
    billing: { stripeMode: "sandbox" as const },
  }),
}));

import { createHmac } from "node:crypto";

import { BtcpayActivateError } from "@/lib/billing/btcpay-errors";
import {
  assertBtcpayWebhookStoreMatches,
  BtcpayWebhookVerificationError,
  handleBtcpayWebhook,
} from "@/lib/billing/btcpay-webhook-handler";
import { logger } from "@/lib/logger";

function mockDb() {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () =>
            processedIds.size > 0 ? [{ id: [...processedIds][0] }] : [],
        }),
      }),
    }),
    insert: () => ({
      values: () => ({
        onConflictDoNothing: () => ({
          returning: async () =>
            claimInserted.value ? [{ id: "evt_claimed" }] : [],
        }),
      }),
    }),
    delete: () => ({
      where: async () => {
        releaseCalls.push("released");
      },
    }),
  };
}

function signedBody(payload: object): { body: string; signature: string } {
  const body = JSON.stringify(payload);
  const digest = createHmac("sha256", "whsec_test").update(body).digest("hex");
  return { body, signature: `sha256=${digest}` };
}

describe("handleBtcpayWebhook", () => {
  beforeEach(() => {
    processedIds.clear();
    releaseCalls.length = 0;
    claimInserted.value = true;
    subscriptionsEnabled.value = true;
    secretState.secret = "whsec_test";
    storeIdState.storeId = "store_westara";
    activateMock.mockClear();
    markFailedMock.mockClear();
    markProcessingMock.mockClear();
    activateMock.mockImplementation(async () => ({
      applied: true,
      alreadySettled: false,
    }));
    withServiceDbMock.mockImplementation(
      async (fn: (db: unknown) => Promise<unknown>) => fn(mockDb()),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("rejects invalid signatures", async () => {
    await expect(
      handleBtcpayWebhook("{}", "sha256=deadbeef"),
    ).rejects.toBeInstanceOf(BtcpayWebhookVerificationError);
    expect(activateMock).not.toHaveBeenCalled();
  });

  it("rejects webhooks for a different storeId", async () => {
    const { body, signature } = signedBody({
      deliveryId: "del_wrong_store",
      type: "InvoiceSettled",
      invoiceId: "inv_wrong",
      storeId: "store_other",
      timestamp: 1,
    });
    await expect(handleBtcpayWebhook(body, signature)).rejects.toThrow(
      "BTCPAY_WEBHOOK_STORE_MISMATCH",
    );
    expect(activateMock).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      "btcpay.webhook.store_rejected",
      expect.objectContaining({
        reason: "BTCPAY_WEBHOOK_STORE_MISMATCH",
        expectedSuffix: "tara",
        payloadSuffix: "ther",
      }),
    );
  });

  it("rejects webhooks missing storeId", async () => {
    const { body, signature } = signedBody({
      deliveryId: "del_no_store",
      type: "InvoiceSettled",
      invoiceId: "inv_no_store",
      timestamp: 1,
    });
    await expect(handleBtcpayWebhook(body, signature)).rejects.toThrow(
      "BTCPAY_WEBHOOK_STORE_MISSING",
    );
    expect(activateMock).not.toHaveBeenCalled();
  });

  it("activates on InvoiceSettled", async () => {
    const { body, signature } = signedBody({
      deliveryId: "del_settle_1",
      type: "InvoiceSettled",
      invoiceId: "inv_abc",
      storeId: "store_westara",
      timestamp: 1,
    });
    await handleBtcpayWebhook(body, signature);
    expect(activateMock).toHaveBeenCalledWith("inv_abc");
  });

  it("releases claim when subscriptions are disabled so paid settles can retry", async () => {
    subscriptionsEnabled.value = false;
    const { body, signature } = signedBody({
      deliveryId: "del_subs_off",
      type: "InvoiceSettled",
      invoiceId: "inv_subs_off",
      storeId: "store_westara",
    });
    await expect(handleBtcpayWebhook(body, signature)).rejects.toThrow(
      "BTCPAY_SUBSCRIPTIONS_DISABLED",
    );
    expect(activateMock).not.toHaveBeenCalled();
    expect(releaseCalls).toContain("released");
  });

  it("is idempotent when event already processed", async () => {
    processedIds.add("del_dup");
    const { body, signature } = signedBody({
      deliveryId: "del_dup",
      type: "InvoiceSettled",
      invoiceId: "inv_dup",
      storeId: "store_westara",
    });
    await handleBtcpayWebhook(body, signature);
    expect(activateMock).not.toHaveBeenCalled();
  });

  it("marks expired invoices failed", async () => {
    const { body, signature } = signedBody({
      deliveryId: "del_exp",
      type: "InvoiceExpired",
      invoiceId: "inv_exp",
      storeId: "store_westara",
    });
    await handleBtcpayWebhook(body, signature);
    expect(markFailedMock).toHaveBeenCalledWith("inv_exp", "expired");
    expect(activateMock).not.toHaveBeenCalled();
  });

  it("releases claim when activate is retryable so BTCPay can redeliver", async () => {
    activateMock.mockRejectedValueOnce(
      new BtcpayActivateError("VERIFY_FETCH_FAILED", true),
    );
    const { body, signature } = signedBody({
      deliveryId: "del_fail",
      type: "InvoicePaymentSettled",
      invoiceId: "inv_fail",
      storeId: "store_westara",
    });
    await expect(handleBtcpayWebhook(body, signature)).rejects.toThrow(
      "VERIFY_FETCH_FAILED",
    );
    expect(releaseCalls).toContain("released");
  });

  it("releases claim when local invoice row is not yet written (race)", async () => {
    activateMock.mockRejectedValueOnce(
      new BtcpayActivateError("INVOICE_UNKNOWN", true),
    );
    const { body, signature } = signedBody({
      deliveryId: "del_unknown",
      type: "InvoiceSettled",
      invoiceId: "inv_race",
      storeId: "store_westara",
    });
    await expect(handleBtcpayWebhook(body, signature)).rejects.toThrow(
      "INVOICE_UNKNOWN",
    );
    expect(releaseCalls).toContain("released");
  });

  it("keeps claim on permanent activate failure", async () => {
    activateMock.mockRejectedValueOnce(new Error("unexpected"));
    const { body, signature } = signedBody({
      deliveryId: "del_perm",
      type: "InvoiceSettled",
      invoiceId: "inv_perm",
      storeId: "store_westara",
    });
    await handleBtcpayWebhook(body, signature);
    expect(releaseCalls).not.toContain("released");
  });
});

describe("assertBtcpayWebhookStoreMatches", () => {
  it("accepts matching store ids", () => {
    expect(() =>
      assertBtcpayWebhookStoreMatches("store_a", "store_a"),
    ).not.toThrow();
  });

  it("rejects missing expected store id", () => {
    expect(() => assertBtcpayWebhookStoreMatches("store_a", null)).toThrow(
      "BTCPAY_STORE_ID_NOT_CONFIGURED",
    );
  });

  it("rejects missing payload store id", () => {
    expect(() => assertBtcpayWebhookStoreMatches("", "store_a")).toThrow(
      "BTCPAY_WEBHOOK_STORE_MISSING",
    );
    expect(() => assertBtcpayWebhookStoreMatches(undefined, "store_a")).toThrow(
      "BTCPAY_WEBHOOK_STORE_MISSING",
    );
  });

  it("rejects mismatched store ids", () => {
    expect(() =>
      assertBtcpayWebhookStoreMatches("store_other", "store_a"),
    ).toThrow("BTCPAY_WEBHOOK_STORE_MISMATCH");
  });
});

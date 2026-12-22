import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ userId: null as string | null }));
const stripeApi = vi.hoisted(() => ({
  retrieve: vi.fn(),
  update: vi.fn(),
  invoicesList: vi.fn(),
  refundsCreate: vi.fn(),
}));
const dbState = vi.hoisted(() => {
  const selectResults: unknown[] = [];
  const insertReturning: unknown[][] = [];
  const updateReturning: unknown[][] = [];
  const inserts: unknown[] = [];

  function fakeDb() {
    let mode: "select" | "update" = "select";
    const chain: Record<string, unknown> = {};
    for (const method of [
      "from",
      "innerJoin",
      "leftJoin",
      "where",
      "limit",
      "set",
    ]) {
      chain[method] = () => chain;
    }
    chain.select = () => {
      mode = "select";
      return chain;
    };
    chain.update = () => {
      mode = "update";
      return chain;
    };
    chain.returning = () => Promise.resolve(updateReturning.shift() ?? []);
    // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
    chain.then = (resolve: (value: unknown) => unknown) =>
      resolve(mode === "update" ? undefined : (selectResults.shift() ?? []));
    chain.insert = () => ({
      values: (row: unknown) => {
        inserts.push(row);
        return {
          returning: () => Promise.resolve(insertReturning.shift() ?? []),
          // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
          then: (resolve: (value: unknown) => unknown) => resolve(undefined),
        };
      },
    });
    return chain;
  }

  return { selectResults, insertReturning, updateReturning, inserts, fakeDb };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => unknown) => fn(dbState.fakeDb()),
}));
vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    subscriptions: {
      retrieve: stripeApi.retrieve,
      update: stripeApi.update,
    },
    invoices: { list: stripeApi.invoicesList },
    refunds: { create: stripeApi.refundsCreate, list: stripeApi.refundsCreate },
  }),
  runWithStripeAccountMode: async (_mode: string, fn: () => Promise<unknown>) =>
    fn(),
}));
vi.mock("@/lib/billing/config", () => ({
  isStripeConfigured: () => true,
  getAppBaseUrl: () => "https://app.example.test",
}));
vi.mock("@/lib/billing/tax-documents", () => ({
  recordStripeRefundCreditNoteSafe: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: async () => session.userId,
}));
vi.mock("@/lib/billing/contract-cancellation-email", () => ({
  sendCancellationConfirmationEmail: (...args: unknown[]) => sendMail(...args),
}));
vi.mock("@/lib/request-ip", () => ({
  getClientIp: () => "203.0.113.9",
}));
// Cold settings reads fail closed. Pin sandbox so this file never asks the DB
// and never inherits the empty-row live default.
vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: async () => "sandbox" as const,
  readStripeAccountMode: () => "sandbox" as const,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: async () => ({
    billing: { stripeMode: "sandbox" as const },
  }),
  getPlatformRuntimeSettings: async () => ({
    billing: { stripeMode: "sandbox" as const },
  }),
  peekPlatformRuntimeSettings: () => ({
    billing: { stripeMode: "sandbox" as const },
  }),
}));

import { POST as confirmPost } from "@/app/api/billing/cancellations/confirm/route";
import { POST } from "@/app/api/billing/cancellations/route";
import { STRIPE_SUBSCRIPTION_TAX_OFF } from "@/lib/billing/checkout-tax-shared";
import { cancellationCallerReceipt } from "@/lib/billing/contract-cancellation-notice-shared";
import { hashCancellationConfirmToken } from "@/lib/billing/contract-cancellation-token";

const RECEIPT = cancellationCallerReceipt("de").text;
const EMAIL_LIMIT = 8;
const CAN_ID = "6f1c2a40-7b2e-4c1a-9d3e-0a1b2c3d4e5f";
const CAN_ID_2 = "7a2d3b51-8c3f-4d2b-ae4f-1b2c3d4e5f60";

const OWNER = {
  householdId: "hh_1",
  userId: "user_1",
  accountEmail: "Owner@Owner.test",
  paymentMethod: "stripe",
  stripeSubscriptionId: "sub_1",
  subscriptionStatus: "active",
  periodEnd: new Date("2026-11-12T00:00:00.000Z"),
};

const STORED = {
  id: CAN_ID,
  locale: "de",
  kind: "ordinary",
  reason: null,
  accountName: "Ada Captain",
  accountEmail: "owner@owner.test",
  confirmationEmail: "caller@example.com",
  planChoice: "solo",
  timing: "next_possible",
  requestedEndOn: null,
  userId: "user_1",
  stripeSubscriptionId: "sub_1",
  status: "recorded",
};

const payload = {
  kind: "ordinary" as const,
  name: "Ada Captain",
  accountEmail: "owner@owner.test",
  plan: "solo" as const,
  timing: "next_possible" as const,
  confirmationEmail: "caller@example.com",
  locale: "de" as const,
};

type Mail = { id: string; to: string; subject: string; text: string };

function mails(): Mail[] {
  return sendMail.mock.calls.map((call) => call[0] as Mail);
}

function queueCounts() {
  dbState.selectResults.push([{ n: 0 }], [{ n: 0 }]);
}

function postCancel(body: object) {
  return POST(
    new Request("http://localhost/api/billing/cancellations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function postConfirm(token: string) {
  return confirmPost(
    new Request("http://localhost/api/billing/cancellations/confirm", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    }),
  );
}

function assertNoAccountData(body: unknown) {
  const encoded = JSON.stringify(body);
  expect(encoded).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  expect(encoded).not.toMatch(/2026|2027/);
  expect(encoded.toLowerCase()).not.toMatch(
    /refund|erstatt|solo|familie|family/,
  );
  expect(encoded).not.toContain("€");
  expect(encoded).not.toContain("owner@");
  expect(encoded).not.toContain("caller@");
  expect(encoded).not.toContain("bestaetigen");
  expect(encoded).not.toContain("sub_1");
}

describe("public cancellation does not move Stripe by email alone", () => {
  beforeEach(() => {
    dbState.selectResults.length = 0;
    dbState.insertReturning.length = 0;
    dbState.updateReturning.length = 0;
    dbState.inserts.length = 0;
    sendMail.mockReset();
    sendMail.mockResolvedValue(true);
    stripeApi.retrieve.mockReset();
    stripeApi.update.mockReset();
    stripeApi.invoicesList.mockReset();
    stripeApi.refundsCreate.mockReset();
    stripeApi.retrieve.mockResolvedValue({
      cancel_at_period_end: false,
      cancel_at: null,
      start_date: 1_600_000_000,
      items: {
        data: [
          {
            current_period_start: 1_700_000_000,
            current_period_end: 1_800_000_000,
            price: { recurring: { interval: "month" } },
          },
        ],
      },
    });
    stripeApi.update.mockResolvedValue({
      cancel_at_period_end: true,
      cancel_at: null,
      items: {
        data: [
          {
            current_period_start: 1_700_000_000,
            current_period_end: 1_800_000_000,
          },
        ],
      },
    });
    session.userId = null;
    process.env.NEXTAUTH_SECRET = "test-secret-cancellation";
    delete process.env.E2E_SKIP_RATE_LIMITS;
  });

  it("keeps the claim single-use in the token update", () => {
    const source = readFileSync(
      new URL("./contract-cancellation-db.ts", import.meta.url),
      "utf8",
    );
    expect(source).toContain("isNull(cancellationConfirmTokens.usedAt)");
    expect(source).toContain("gt(cancellationConfirmTokens.expiresAt, now)");
  });

  it("anonymous request never calls Stripe and the body has no dates or refund", async () => {
    queueCounts();
    dbState.selectResults.push([OWNER]);
    dbState.insertReturning.push([{ id: CAN_ID }]);

    const response = await postCancel(payload);
    const body = (await response.json()) as {
      ok: boolean;
      confirmationText: string;
      emailed: boolean;
      requestId: string;
    };

    expect(response.status).toBe(200);
    expect(Object.keys(body).sort()).toEqual([
      "confirmationText",
      "emailed",
      "ok",
      "requestId",
    ]);
    expect(body.confirmationText).toBe(RECEIPT);
    expect(body.emailed).toBe(true);
    assertNoAccountData(body);
    expect(stripeApi.retrieve).not.toHaveBeenCalled();
    expect(stripeApi.update).not.toHaveBeenCalled();
    expect(stripeApi.invoicesList).not.toHaveBeenCalled();
    expect(stripeApi.refundsCreate).not.toHaveBeenCalled();

    const caller = mails().find((mail) => mail.to === "caller@example.com");
    const owner = mails().find((mail) => mail.to === "owner@owner.test");
    expect(caller?.text).toBe(RECEIPT);
    expect(caller?.text).not.toContain("http");
    expect(owner?.to).toBe("owner@owner.test");
    expect(owner?.text).toContain(
      "https://app.example.test/kuendigen/bestaetigen?token=",
    );
    expect(owner?.text).not.toContain("caller@example.com");
    const token = new URL(
      owner?.text.match(/https:\/\/\S+/)?.[0] ?? "",
    ).searchParams.get("token");
    expect(token).toBeTruthy();
    const tokenRow = dbState.inserts.find(
      (row) =>
        row != null &&
        typeof row === "object" &&
        "tokenHash" in row &&
        typeof row.tokenHash === "string",
    ) as { tokenHash: string };
    expect(tokenRow.tokenHash).toBe(hashCancellationConfirmToken(token ?? ""));
    expect(JSON.stringify(dbState.inserts)).not.toContain(token);

    queueCounts();
    dbState.selectResults.push([]);
    dbState.insertReturning.push([{ id: CAN_ID_2 }]);
    const other = await postCancel({
      ...payload,
      accountEmail: "nobody@example.com",
      confirmationEmail: "other@example.com",
    });
    const otherBody = (await other.json()) as { confirmationText: string };
    expect(otherBody.confirmationText).toBe(body.confirmationText);
    assertNoAccountData(otherBody);
    const otherMails = mails().filter(
      (mail) => mail.to === "other@example.com",
    );
    expect(otherMails).toHaveLength(1);
    expect(otherMails[0]?.text).toBe(RECEIPT);
    expect(stripeApi.update).not.toHaveBeenCalled();
    expect(stripeApi.retrieve).not.toHaveBeenCalled();
  });

  it("confirm link cancels once and only once", async () => {
    const garbage = await postConfirm("not-a-token");
    expect(garbage.status).toBe(303);
    expect(garbage.headers.get("location")).toContain("result=invalid");
    expect(stripeApi.update).not.toHaveBeenCalled();

    queueCounts();
    dbState.selectResults.push([OWNER]);
    dbState.insertReturning.push([{ id: CAN_ID }]);
    await postCancel(payload);
    expect(stripeApi.update).not.toHaveBeenCalled();
    expect(stripeApi.retrieve).not.toHaveBeenCalled();

    const owner = mails().find((mail) => mail.to === "owner@owner.test");
    const token = new URL(
      owner?.text.match(/https:\/\/\S+/)?.[0] ?? "",
    ).searchParams.get("token");
    expect(token).toBeTruthy();

    dbState.updateReturning.push([{ cancellationId: CAN_ID }]);
    dbState.selectResults.push([STORED], [OWNER]);
    const before = sendMail.mock.calls.length;
    const first = await postConfirm(token ?? "");
    expect(first.status).toBe(303);
    const location = first.headers.get("location") ?? "";
    expect(location).toContain("result=confirmed");
    expect(location).not.toContain("token=");
    expect(location).not.toContain("owner@");
    expect(location).not.toMatch(/refund|Solo|€/i);
    expect(stripeApi.retrieve).toHaveBeenCalledTimes(1);
    expect(stripeApi.update).toHaveBeenCalledTimes(1);
    expect(stripeApi.update).toHaveBeenCalledWith("sub_1", {
      cancel_at_period_end: true,
      ...STRIPE_SUBSCRIPTION_TAX_OFF,
    });
    expect(stripeApi.refundsCreate).not.toHaveBeenCalled();
    const added = mails().slice(before);
    expect(added).toHaveLength(1);
    expect(added[0]?.to).toBe("owner@owner.test");
    expect(added[0]?.to).not.toBe("caller@example.com");
    expect(dbState.selectResults).toEqual([]);

    dbState.updateReturning.push([]);
    dbState.selectResults.push([
      { usedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) },
    ]);
    const beforeSecond = sendMail.mock.calls.length;
    const second = await postConfirm(token ?? "");
    expect(second.headers.get("location")).toContain("result=already");
    expect(stripeApi.update).toHaveBeenCalledTimes(1);
    expect(stripeApi.retrieve).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls.length).toBe(beforeSecond);
  });

  it("signed-in match cancels directly", async () => {
    session.userId = "user_1";
    queueCounts();
    dbState.selectResults.push([OWNER], [{ email: "owner@owner.test" }]);
    dbState.insertReturning.push([{ id: CAN_ID }]);

    const response = await postCancel(payload);
    const body = (await response.json()) as { confirmationText: string };
    expect(response.status).toBe(200);
    expect(stripeApi.update).toHaveBeenCalledTimes(1);
    expect(stripeApi.update).toHaveBeenCalledWith("sub_1", {
      cancel_at_period_end: true,
      ...STRIPE_SUBSCRIPTION_TAX_OFF,
    });
    expect(body.confirmationText).toContain("Solo");
    expect(body.confirmationText).not.toBe(RECEIPT);
    const caller = mails().find((mail) => mail.to === "caller@example.com");
    const owner = mails().find((mail) => mail.to === "owner@owner.test");
    expect(caller?.text).toBe(RECEIPT);
    expect(caller?.text).not.toContain("Solo");
    expect(owner?.text).toContain("Solo");
    expect(
      dbState.inserts.some(
        (row) => row != null && typeof row === "object" && "tokenHash" in row,
      ),
    ).toBe(false);
  });

  it("mismatched session does not cancel", async () => {
    session.userId = "user_other";
    queueCounts();
    dbState.selectResults.push([OWNER], [{ email: "other@example.com" }]);
    dbState.insertReturning.push([{ id: CAN_ID }]);

    const response = await postCancel(payload);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.confirmationText).toBe(RECEIPT);
    assertNoAccountData(body);
    expect(stripeApi.retrieve).not.toHaveBeenCalled();
    expect(stripeApi.update).not.toHaveBeenCalled();
    expect(stripeApi.refundsCreate).not.toHaveBeenCalled();
    const caller = mails().find((mail) => mail.to === "caller@example.com");
    expect(caller?.text).toBe(RECEIPT);
    expect(mails().some((mail) => mail.to === "other@example.com")).toBe(false);
  });

  it("keeps the declaration rate limit ahead of Stripe", async () => {
    dbState.selectResults.push([{ n: EMAIL_LIMIT }], [{ n: 0 }]);
    const response = await postCancel(payload);
    expect(response.status).toBe(429);
    expect(stripeApi.retrieve).not.toHaveBeenCalled();
    expect(stripeApi.update).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});

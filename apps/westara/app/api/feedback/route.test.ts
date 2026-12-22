import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const withUserDb = vi.fn();
const notifyFeedbackSubmitted = vi.fn();
const notifyFeedbackStaffAlerts = vi.fn();
const sendFeedbackReceiptEmail = vi.fn();
const getUserLocale = vi.fn();
const consumeUserRateLimit = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: (requestId?: string) =>
    Response.json(
      { error: "Unauthorized", ...(requestId ? { requestId } : {}) },
      { status: 401 },
    ),
}));

vi.mock("@/lib/db", () => ({
  withUserDb: (...args: unknown[]) => withUserDb(...args),
}));

vi.mock("@/lib/ops/feedback-webhook", () => ({
  notifyFeedbackSubmitted: (...args: unknown[]) =>
    notifyFeedbackSubmitted(...args),
}));

vi.mock("@/lib/ops/feedback-staff-alerts", () => ({
  notifyFeedbackStaffAlerts: (...args: unknown[]) =>
    notifyFeedbackStaffAlerts(...args),
}));

vi.mock("@/lib/captain/feedback/feedback-receipt-email", () => ({
  sendFeedbackReceiptEmail: (...args: unknown[]) =>
    sendFeedbackReceiptEmail(...args),
}));

vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: (...args: unknown[]) => getUserLocale(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
  isRateLimitExceededError: (err: unknown) =>
    err instanceof Error && err.name === "RateLimitExceededError",
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  resolveRequestId: () => "req-test-feedback",
}));

const inserted: unknown[] = [];

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const baseBody = {
  topic: "general",
  body: "The bridge tiles feel tight.",
  sentiment: "😊",
  page_url: "/bridge",
  screenshot_data: null,
};

describe("POST /api/feedback reply wish", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inserted.length = 0;
    getApiUserId.mockResolvedValue("user-1");
    consumeUserRateLimit.mockResolvedValue(undefined);
    getUserLocale.mockResolvedValue("de");
    sendFeedbackReceiptEmail.mockResolvedValue(true);
    withUserDb.mockImplementation(
      async (_userId: string, fn: (db: unknown) => Promise<unknown>) => {
        const db = {
          insert: () => ({
            values: (vals: unknown) => {
              inserted.push(vals);
              return {
                returning: async () => [
                  {
                    id: "fb-1",
                    createdAt: new Date("2026-10-03T21:04:00.000Z"),
                  },
                ],
              };
            },
          }),
        };
        return fn(db);
      },
    );
  });

  async function submit(reply: unknown, include = true) {
    const { POST } = await import("./route");
    const payload = include
      ? { ...baseBody, reply_requested: reply }
      : { ...baseBody };
    const res = await POST(jsonRequest(payload));
    expect(res.status).toBe(200);
    const stored = inserted.at(-1) as { replyRequested?: boolean };
    return stored.replyRequested;
  }

  it("stores true, false, and garbage as a boolean flag", async () => {
    expect(await submit(true)).toBe(true);
    expect(notifyFeedbackSubmitted).toHaveBeenCalledWith(
      expect.objectContaining({ replyRequested: true }),
    );
    expect(notifyFeedbackStaffAlerts).toHaveBeenCalledWith(
      expect.objectContaining({ replyRequested: true }),
    );
    expect(sendFeedbackReceiptEmail).toHaveBeenCalledWith(
      expect.objectContaining({ replyRequested: true, userId: "user-1" }),
    );

    expect(await submit(false)).toBe(false);
    expect(await submit("yes")).toBe(false);
    expect(await submit(1)).toBe(false);
    expect(await submit(null)).toBe(false);
    expect(await submit(undefined, false)).toBe(false);

    const lastNotify = notifyFeedbackSubmitted.mock.calls.at(-1)?.[0] as {
      replyRequested?: boolean;
    };
    expect(lastNotify.replyRequested).toBe(false);
    const lastMail = sendFeedbackReceiptEmail.mock.calls.at(-1)?.[0] as {
      replyRequested?: boolean;
    };
    expect(lastMail.replyRequested).toBe(false);
  });

  it("stores a page path with no query, hash, or id", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      jsonRequest({
        ...baseBody,
        page_url: "/accounts/3f2a1c4e-8b0d-4e2a-9c11-abcdef012345/tx?x=1#y",
        reply_requested: false,
      }),
    );
    expect(res.status).toBe(200);
    const stored = inserted.at(-1) as { pageUrl?: string | null };
    expect(stored.pageUrl).toBe("/accounts/:id/tx");
    expect(notifyFeedbackSubmitted).toHaveBeenCalledWith(
      expect.objectContaining({ pageUrl: "/accounts/:id/tx" }),
    );
  });
});

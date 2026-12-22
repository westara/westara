import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const getSession = vi.fn();
const assertWithinAuthRateLimit = vi.fn();
const consumeAuthRateLimit = vi.fn();
const assertTurnstileToken = vi.fn();
const submitContractRequest = vi.fn();
const processContractRequest = vi.fn();
const afterCallbacks: (() => Promise<void>)[] = [];

class AuthRateLimitError extends Error {}
class TurnstileError extends Error {}

vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  after: (cb: () => Promise<void>) => {
    afterCallbacks.push(cb);
  },
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
  getSession: () => getSession(),
}));
vi.mock("@/lib/auth/throttle", () => ({
  AuthRateLimitError,
  assertWithinAuthRateLimit: (...a: unknown[]) =>
    assertWithinAuthRateLimit(...a),
  consumeAuthRateLimit: (...a: unknown[]) => consumeAuthRateLimit(...a),
}));
vi.mock("@/lib/auth/turnstile", () => ({
  TurnstileError,
  assertTurnstileToken: (...a: unknown[]) => assertTurnstileToken(...a),
}));
vi.mock("@/lib/billing/contract-request-adapters", () => ({
  productionContractRequestDeps: () => ({}),
}));
vi.mock("@/lib/billing/contract-request-service", () => ({
  clipUserAgent: (v: string | null) => v,
  hashContractRequestIp: () => "hash",
  submitContractRequest: (...a: unknown[]) => submitContractRequest(...a),
  processContractRequest: (...a: unknown[]) => processContractRequest(...a),
}));
vi.mock("@/lib/env", () => ({ authSecret: () => "secret" }));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "de",
}));
vi.mock("@/lib/api/request-id-shared", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/request-id-shared")>()),
  resolveRequestId: () => "req-contract",
}));

function post(body: unknown) {
  return new Request("http://localhost/api/legal/contract-requests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "203.0.113.9",
    },
    body: JSON.stringify(body),
  });
}

const valid = { type: "withdraw", name: "Anna", email: "anna@example.com" };

describe("POST /api/legal/contract-requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    afterCallbacks.length = 0;
    getApiUserId.mockResolvedValue(null);
    getSession.mockResolvedValue(null);
    assertWithinAuthRateLimit.mockResolvedValue(undefined);
    consumeAuthRateLimit.mockResolvedValue(undefined);
    assertTurnstileToken.mockResolvedValue(undefined);
    submitContractRequest.mockResolvedValue({
      receipt: { reference: "ABCDEF1234" },
      processId: "row-1",
    });
  });

  it("accepts a declaration without any session (no login required)", async () => {
    const { POST } = await import("./route");
    const res = await POST(post(valid));
    expect(res.status).toBe(200);
    expect(getApiUserId).not.toHaveBeenCalled();
    expect(getSession).not.toHaveBeenCalled();
    const json = (await res.json()) as { receipt: { reference: string } };
    expect(json.receipt.reference).toBe("ABCDEF1234");
    // Matching/Stripe/mail run after the response.
    expect(processContractRequest).not.toHaveBeenCalled();
    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]?.();
    expect(processContractRequest).toHaveBeenCalledWith("row-1", {});
  });

  it("rate-limits per IP and per email", async () => {
    const { POST } = await import("./route");
    await POST(post(valid));
    expect(assertWithinAuthRateLimit).toHaveBeenCalledWith(
      "contract_request_ip",
      "203.0.113.9",
    );
    expect(assertWithinAuthRateLimit).toHaveBeenCalledWith(
      "contract_request_email",
      "anna@example.com",
    );
    assertWithinAuthRateLimit.mockRejectedValueOnce(
      new AuthRateLimitError("x"),
    );
    const res = await POST(post(valid));
    expect(res.status).toBe(429);
  });

  it("rate-limits the confirmation address too (shared per-address budget)", async () => {
    const { POST } = await import("./route");
    await POST(post({ ...valid, confirmationEmail: "other@example.org" }));
    expect(assertWithinAuthRateLimit).toHaveBeenCalledWith(
      "contract_request_email",
      "other@example.org",
    );
    expect(consumeAuthRateLimit).toHaveBeenCalledWith(
      "contract_request_email",
      "other@example.org",
    );
  });

  it("atomic consume after Turnstile: over the limit → 429, nothing stored", async () => {
    consumeAuthRateLimit.mockRejectedValueOnce(new AuthRateLimitError("x"));
    const { POST } = await import("./route");
    const res = await POST(post(valid));
    expect(res.status).toBe(429);
    expect(submitContractRequest).not.toHaveBeenCalled();
  });

  it("rejects failed Turnstile", async () => {
    assertTurnstileToken.mockRejectedValueOnce(new TurnstileError("bad"));
    const { POST } = await import("./route");
    const res = await POST(post(valid));
    expect(res.status).toBe(403);
    expect(submitContractRequest).not.toHaveBeenCalled();
  });

  it("validates input", async () => {
    const { POST } = await import("./route");
    const res = await POST(post({ ...valid, email: "nope" }));
    expect(res.status).toBe(400);
  });

  it("honeypot hits look successful but are flagged to the service", async () => {
    submitContractRequest.mockResolvedValueOnce({
      receipt: { reference: "DECOY00000" },
      processId: null,
    });
    const { POST } = await import("./route");
    const res = await POST(post({ ...valid, website: "http://spam" }));
    expect(res.status).toBe(200);
    expect(submitContractRequest.mock.calls[0]?.[1]).toMatchObject({
      honeypotTripped: true,
    });
    expect(afterCallbacks).toHaveLength(0);
  });
});

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";

const getApiUserId = vi.fn();
const readCurrentSessionToken = vi.fn();
const writeReissuedSessionCookie = vi.fn();
const revokeOtherCaptainSessions = vi.fn();
const getLiveUserTokenVersion = vi.fn();
const assertWithinAuthRateLimit = vi.fn();
const recordAuthAttempt = vi.fn();
const withServiceDb = vi.fn();
const isCaptainTwoFactorEnabled = vi.fn();

class AuthRateLimitError extends Error {
  readonly retryAfterMs = 60_000;
}

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/captain-session-cookie", () => ({
  readCurrentSessionToken: (...args: unknown[]) =>
    readCurrentSessionToken(...args),
  writeReissuedSessionCookie: (...args: unknown[]) =>
    writeReissuedSessionCookie(...args),
}));

vi.mock("@/lib/auth/captain-sessions", () => ({
  revokeOtherCaptainSessions: (...args: unknown[]) =>
    revokeOtherCaptainSessions(...args),
}));

vi.mock("@/lib/auth/token-version", () => ({
  MISSING_USER_TOKEN_VERSION: -1,
  getLiveUserTokenVersion: (...args: unknown[]) =>
    getLiveUserTokenVersion(...args),
}));

vi.mock("@/lib/auth/throttle", () => ({
  AuthRateLimitError,
  assertWithinAuthRateLimit: (...args: unknown[]) =>
    assertWithinAuthRateLimit(...args),
  recordAuthAttempt: (...args: unknown[]) => recordAuthAttempt(...args),
  clearAuthAttempts: vi.fn(),
}));

/** The captain has a password hash and 2FA off: a password account. */
vi.mock("@/lib/db", () => ({
  withServiceDb: (...args: unknown[]) => withServiceDb(...args),
  withServiceDbTransaction: vi.fn(),
}));

vi.mock("@/lib/auth/two-factor", () => ({
  isCaptainTwoFactorEnabled: (...args: unknown[]) =>
    isCaptainTwoFactorEnabled(...args),
  verifyCaptainTwoFactorSession: vi.fn(async () => false),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

function post(body?: unknown): NextRequest {
  return new NextRequest(
    "http://localhost/api/settings/sessions/revoke-others",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
}

async function callPost(body?: unknown): Promise<Response> {
  const { POST } = await import("./route");
  return POST(post(body));
}

describe("POST /api/settings/sessions/revoke-others", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue(USER_ID);
    readCurrentSessionToken.mockResolvedValue({ sub: USER_ID, sid: SID });
    writeReissuedSessionCookie.mockResolvedValue(undefined);
    getLiveUserTokenVersion.mockResolvedValue(4);
    revokeOtherCaptainSessions.mockResolvedValue({ tokenVersion: 5 });
    assertWithinAuthRateLimit.mockResolvedValue(undefined);
    recordAuthAttempt.mockResolvedValue(undefined);
    withServiceDb.mockResolvedValue([{ passwordHash: "stored-hash" }]);
    isCaptainTwoFactorEnabled.mockResolvedValue(false);
  });

  it("signs out the other devices without a password for a signed-in captain", async () => {
    const res = await callPost();

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(recordAuthAttempt).toHaveBeenCalledWith(
      "session_revoke_others",
      USER_ID,
    );
    expect(revokeOtherCaptainSessions).toHaveBeenCalledWith({
      userId: USER_ID,
      keepSid: SID,
    });
    expect(writeReissuedSessionCookie).toHaveBeenCalledWith({
      token: { sub: USER_ID, sid: SID },
      tokenVersion: 5,
      sid: SID,
    });
    expect(writeReissuedSessionCookie.mock.invocationCallOrder[0]).toBeLessThan(
      revokeOtherCaptainSessions.mock.invocationCallOrder[0],
    );
  });

  it("ignores a password or code in the body", async () => {
    const res = await callPost({ password: "wrong", totp: "000000" });

    expect(res.status).toBe(200);
    expect(revokeOtherCaptainSessions).toHaveBeenCalledTimes(1);
  });

  it("returns 401 without a session and signs out nothing", async () => {
    getApiUserId.mockResolvedValue(null);

    const res = await callPost();

    expect(res.status).toBe(401);
    expect(revokeOtherCaptainSessions).not.toHaveBeenCalled();
    expect(writeReissuedSessionCookie).not.toHaveBeenCalled();
  });

  it("returns 401 when the cookie belongs to another user", async () => {
    readCurrentSessionToken.mockResolvedValue({
      sub: "33333333-3333-4333-8333-333333333333",
      sid: SID,
    });

    const res = await callPost();

    expect(res.status).toBe(401);
    expect(revokeOtherCaptainSessions).not.toHaveBeenCalled();
  });

  it("returns 429 when the per-user limit is used up", async () => {
    assertWithinAuthRateLimit.mockRejectedValue(new AuthRateLimitError());

    const res = await callPost();

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(assertWithinAuthRateLimit).toHaveBeenCalledWith(
      "session_revoke_others",
      USER_ID,
    );
    expect(revokeOtherCaptainSessions).not.toHaveBeenCalled();
  });

  it("restores the current cookie when this device's session is gone", async () => {
    revokeOtherCaptainSessions.mockResolvedValue(null);

    const res = await callPost();

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "SESSION_NOT_CURRENT" });
    expect(writeReissuedSessionCookie).toHaveBeenLastCalledWith({
      token: { sub: USER_ID, sid: SID },
      tokenVersion: 4,
      sid: SID,
    });
  });
});

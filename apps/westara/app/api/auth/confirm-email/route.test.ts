import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const change = vi.hoisted(() => ({ read: vi.fn(), confirm: vi.fn() }));
vi.mock("@/lib/auth/email-change", () => ({
  readEmailChangeLink: change.read,
  confirmEmailChange: change.confirm,
}));
const session = vi.hoisted(() => ({
  userId: null as string | null,
  jwt: null as Record<string, unknown> | null,
  written: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: async () => session.userId,
}));
vi.mock("@/lib/auth/captain-session-cookie", () => ({
  readCurrentSessionToken: async () => session.jwt,
  writeReissuedSessionCookie: session.written,
}));
const limit = vi.hoisted(() => ({ full: "", counted: [] as string[][] }));
vi.mock("@/lib/auth/throttle", () => {
  class AuthRateLimitError extends Error {}
  return {
    AuthRateLimitError,
    consumeAuthRateLimit: async (scope: string, key: string) => {
      if (limit.full === scope) throw new AuthRateLimitError();
      limit.counted.push([scope, key]);
    },
    retryAfterMinutes: () => 15,
  };
});
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { POST } from "./route";

const TOKEN = "a".repeat(64);
const USER = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";
const OPEN = {
  state: "open",
  userId: USER,
  email: "new@example.com",
  currentEmail: "old@example.com",
  hasPassword: true,
};

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("https://app.example/api/auth/confirm-email", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  // The holder of the link may be a stranger.
  expect(text).not.toContain("old@example.com");
  return { status: res.status, code: JSON.parse(text).code };
}

beforeEach(() => {
  vi.resetAllMocks();
  change.read.mockResolvedValue(OPEN);
  change.confirm.mockResolvedValue({
    kind: "confirmed",
    userId: USER,
    email: "new@example.com",
    previousEmail: "old@example.com",
    tokenVersion: 8,
  });
  Object.assign(session, { userId: null, jwt: null });
  Object.assign(limit, { full: "", counted: [] });
});

describe("POST /api/auth/confirm-email", () => {
  it("refuses a broken body, an unknown and an expired link alike", async () => {
    for (const body of ["{", {}, { token: "" }, { token: 1 }]) {
      expect(await post(body)).toEqual({ status: 400, code: "LINK_INVALID" });
    }
    change.read.mockResolvedValue(null);
    expect(await post({ token: TOKEN })).toEqual({
      status: 400,
      code: "LINK_INVALID",
    });
    expect(change.confirm).not.toHaveBeenCalled();
  });

  it("gives the signed-in browser a session with the new address", async () => {
    session.userId = USER;
    session.jwt = { sub: USER, sid: SID, email: "old@example.com" };
    expect((await post({ token: TOKEN })).status).toBe(200);
    expect(change.confirm.mock.calls[0]?.[0].session).toEqual({
      userId: USER,
      sid: SID,
    });
    expect(session.written).toHaveBeenCalledWith({
      token: { sub: USER, sid: SID, email: "new@example.com" },
      tokenVersion: 8,
      sid: SID,
    });
  });

  it("signs nobody in when somebody else is signed in here", async () => {
    session.userId = "33333333-3333-4333-8333-333333333333";
    session.jwt = { sub: session.userId, sid: SID };
    expect((await post({ token: TOKEN, password: "right" })).status).toBe(200);
    expect(session.written).not.toHaveBeenCalled();
  });

  it("still succeeds when the new session cannot be written", async () => {
    session.userId = USER;
    session.jwt = { sub: USER, sid: SID };
    session.written.mockRejectedValue(new Error("no cookie"));
    expect((await post({ token: TOKEN })).status).toBe(200);
  });

  // Counted afterwards, many guesses at once would all pass the check.
  it("counts a password against the account's sign-in budget before trying it", async () => {
    change.confirm.mockImplementation(async () => {
      expect(limit.counted).toContainEqual([
        "login_account",
        "old@example.com",
      ]);
      return { kind: "wrong_password" };
    });
    expect(await post({ token: TOKEN, password: "guess" })).toEqual({
      status: 400,
      code: "WRONG_PASSWORD",
    });
    expect(limit.counted).toHaveLength(2);
  });

  it("leaves the sign-in budget alone without a password", async () => {
    change.confirm.mockResolvedValue({ kind: "password_required" });
    await post({ token: TOKEN });
    expect(limit.counted.map(([scope]) => scope)).toEqual(["verify_email"]);
  });

  it.each(["verify_email", "login_account"])(
    "stops when %s is used up",
    async (scope) => {
      limit.full = scope;
      expect(await post({ token: TOKEN, password: "guess" })).toEqual({
        status: 429,
        code: "RATE_LIMIT",
      });
      expect(change.confirm).not.toHaveBeenCalled();
    },
  );

  it("says what is missing", async () => {
    change.confirm.mockResolvedValue({ kind: "password_required" });
    expect((await post({ token: TOKEN })).code).toBe("PASSWORD_REQUIRED");
    change.confirm.mockResolvedValue({ kind: "taken" });
    expect(await post({ token: TOKEN })).toEqual({
      status: 409,
      code: "EMAIL_EXISTS",
    });
  });

  it("a link that was used answers yes and does nothing", async () => {
    change.read.mockResolvedValue({ ...OPEN, state: "done" });
    expect((await post({ token: TOKEN })).status).toBe(200);
    expect(change.confirm).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const getSession = vi.hoisted(() => vi.fn());
const changeCaptainPassword = vi.hoisted(() => vi.fn());
const setOrReplaceCaptainPasswordWithoutCurrent = vi.hoisted(() => vi.fn());
const assertCaptainTwoFactorProof = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
  getSession: () => getSession(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: (requestId?: string) =>
    Response.json(
      { error: "Unauthorized", ...(requestId ? { requestId } : {}) },
      { status: 401 },
    ),
}));

vi.mock("@/lib/auth/account-security", () => ({
  changeCaptainPassword: (...args: unknown[]) => changeCaptainPassword(...args),
  setOrReplaceCaptainPasswordWithoutCurrent: (...args: unknown[]) =>
    setOrReplaceCaptainPasswordWithoutCurrent(...args),
}));

vi.mock("@/lib/auth/two-factor", () => ({
  assertCaptainTwoFactorProof: (...args: unknown[]) =>
    assertCaptainTwoFactorProof(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: vi.fn(async () => undefined),
  isRateLimitExceededError: () => false,
}));

import { PATCH } from "@/app/api/settings/password/route";

const NOW = 1_700_000_000_000;

function patch(body: unknown) {
  return PATCH(
    new Request("https://westara.test/api/settings/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("PATCH /api/settings/password", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    getApiUserId.mockResolvedValue("user-1");
    getSession.mockResolvedValue({
      user: { id: "user-1" },
      signInProvider: "credentials",
      signInAt: NOW,
    });
    changeCaptainPassword.mockResolvedValue(undefined);
    setOrReplaceCaptainPasswordWithoutCurrent.mockResolvedValue(undefined);
    assertCaptainTwoFactorProof.mockResolvedValue(undefined);
  });

  it("rejects omit-current on a password session", async () => {
    setOrReplaceCaptainPasswordWithoutCurrent.mockRejectedValue(
      new Error("CURRENT_PASSWORD_REQUIRED"),
    );
    const res = await patch({
      newPassword: "next-password-1",
      confirmPassword: "next-password-1",
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      code: "CURRENT_PASSWORD_REQUIRED",
    });
    expect(setOrReplaceCaptainPasswordWithoutCurrent).toHaveBeenCalledWith(
      "user-1",
      "next-password-1",
      false,
    );
    expect(changeCaptainPassword).not.toHaveBeenCalled();
  });

  it("rejects omit-current when the magic-link session is too old", async () => {
    getSession.mockResolvedValue({
      user: { id: "user-1" },
      signInProvider: "email",
      signInAt: NOW - 16 * 60 * 1000,
    });
    setOrReplaceCaptainPasswordWithoutCurrent.mockRejectedValue(
      new Error("CURRENT_PASSWORD_REQUIRED"),
    );
    const res = await patch({
      newPassword: "next-password-1",
      confirmPassword: "next-password-1",
    });
    expect(res.status).toBe(400);
    expect(setOrReplaceCaptainPasswordWithoutCurrent).toHaveBeenCalledWith(
      "user-1",
      "next-password-1",
      false,
    );
  });

  it("replaces without currentPassword on a fresh magic-link session and still checks 2FA", async () => {
    getSession.mockResolvedValue({
      user: { id: "user-1" },
      signInProvider: "email",
      signInAt: NOW - 60_000,
    });
    const res = await patch({
      newPassword: "next-password-1",
      confirmPassword: "next-password-1",
      totpCode: "123456",
    });
    expect(res.status).toBe(200);
    expect(assertCaptainTwoFactorProof).toHaveBeenCalledWith({
      userId: "user-1",
      code: "123456",
      recovery: undefined,
    });
    expect(setOrReplaceCaptainPasswordWithoutCurrent).toHaveBeenCalledWith(
      "user-1",
      "next-password-1",
      true,
    );
    expect(changeCaptainPassword).not.toHaveBeenCalled();
  });

  it("keeps the current-password path for a password session", async () => {
    const res = await patch({
      currentPassword: "old-password-1",
      newPassword: "next-password-1",
      confirmPassword: "next-password-1",
    });
    expect(res.status).toBe(200);
    expect(changeCaptainPassword).toHaveBeenCalledWith(
      "user-1",
      "old-password-1",
      "next-password-1",
    );
    expect(setOrReplaceCaptainPasswordWithoutCurrent).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/logger", () => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { logger } from "@/lib/logger";

import { handleNewSignInEmailResult } from "./new-sign-in-email-outcome";

const USER = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.mocked(logger.error).mockClear();
});

describe("handleNewSignInEmailResult", () => {
  it("is silent when no mail provider is configured (self-hosted / no Resend)", () => {
    // Same result sendCaptainEmail returns on a self-hosted install.
    const sent = handleNewSignInEmailResult(USER, {
      ok: false,
      error: "Email provider is not configured",
      configured: false,
    });
    expect(sent).toBe(false);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("still logs a real send failure from a configured provider", () => {
    const sent = handleNewSignInEmailResult(USER, {
      ok: false,
      error: "Resend 500",
      configured: true,
    });
    expect(sent).toBe(false);
    expect(logger.error).toHaveBeenCalledWith("auth.new_sign_in_email_failed", {
      userId: USER,
      message: "Resend 500",
    });
  });

  it("reports a sent mail", () => {
    expect(handleNewSignInEmailResult(USER, { ok: true })).toBe(true);
    expect(logger.error).not.toHaveBeenCalled();
  });
});

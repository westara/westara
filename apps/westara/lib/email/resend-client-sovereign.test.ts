/**
 * Sovereign registration lockdown — a self-hosted install sends no email.
 * Even with a valid RESEND_API_KEY the Resend SDK is never constructed and
 * no send goes out. SaaS still constructs the client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mode, resendCtor, send } = vi.hoisted(() => ({
  mode: { sovereign: true },
  resendCtor: vi.fn(),
  send: vi.fn(async () => ({ data: { id: "msg-1" }, error: null })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mode.sovereign,
  isSaaS: () => !mode.sovereign,
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
    constructor(key: string) {
      resendCtor(key);
    }
  },
}));

const {
  getResendClient,
  isResendConfigured,
  resetResendClientForTests,
  sendCaptainEmail,
} = await import("@/lib/email/resend-client");

const previousKey = process.env.RESEND_API_KEY;

beforeEach(() => {
  vi.clearAllMocks();
  resetResendClientForTests();
  mode.sovereign = true;
  process.env.RESEND_API_KEY = `re_${"x".repeat(32)}`;
});

afterEach(() => {
  if (previousKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = previousKey;
});

describe("sovereign registration lockdown — Resend", () => {
  it("reports email as not configured and never builds the client", () => {
    expect(isResendConfigured()).toBe(false);
    expect(getResendClient()).toBeNull();
    expect(resendCtor).not.toHaveBeenCalled();
  });

  it("sendCaptainEmail returns not-configured without calling Resend", async () => {
    await expect(
      sendCaptainEmail({
        to: "person@example.net",
        subject: "Hi",
        text: "Hi",
      }),
    ).resolves.toEqual({
      ok: false,
      error: "Email provider is not configured",
      configured: false,
    });
    expect(resendCtor).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("SaaS with the same key still builds the client", () => {
    mode.sovereign = false;
    expect(isResendConfigured()).toBe(true);
    expect(getResendClient()).not.toBeNull();
    expect(resendCtor).toHaveBeenCalledTimes(1);
  });
});

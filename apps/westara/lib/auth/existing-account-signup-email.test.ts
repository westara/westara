import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const sendCaptainEmail = vi.fn();
const isResendConfigured = vi.fn();
const resolveEmailLegalFooter = vi.fn();
const resolveAuthEmailLocale = vi.fn();

vi.mock("@/lib/email/resend-client", () => ({
  sendCaptainEmail: (...args: unknown[]) => sendCaptainEmail(...args),
  isResendConfigured: () => isResendConfigured(),
}));

vi.mock("@/lib/email/email-legal-footer", () => ({
  resolveEmailLegalFooter: (...args: unknown[]) =>
    resolveEmailLegalFooter(...args),
}));

vi.mock("@/lib/auth/auth-email-locale", () => ({
  resolveAuthEmailLocale: () => resolveAuthEmailLocale(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { sendExistingAccountSignupNotice } from "@/lib/auth/existing-account-signup-email";

describe("sendExistingAccountSignupNotice", () => {
  beforeEach(() => {
    sendCaptainEmail.mockReset();
    isResendConfigured.mockReset();
    resolveEmailLegalFooter.mockReset();
    resolveAuthEmailLocale.mockReset();
    resolveAuthEmailLocale.mockResolvedValue("de");
    resolveEmailLegalFooter.mockResolvedValue({
      html: "<p>Nina Beispiel und Max Beispiel GbR</p>",
      text: "Nina Beispiel und Max Beispiel GbR",
    });
    process.env.NEXTAUTH_URL = "https://app.westara.io";
  });

  it("sends a branded sign-in notice for a verified duplicate", async () => {
    isResendConfigured.mockReturnValue(true);
    sendCaptainEmail.mockResolvedValue({ ok: true });

    await sendExistingAccountSignupNotice("  Captain@Westara.io ");

    expect(sendCaptainEmail).toHaveBeenCalledTimes(1);
    const payload = sendCaptainEmail.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(payload.to).toBe("captain@westara.io");
    expect(payload.subject).toMatch(/Westara-Konto/i);
    expect(payload.html).toContain("https://app.westara.io/login?email=");
    expect(payload.html).toContain("captain%40westara.io");
    expect(payload.html).toContain("Anmelden");
    expect(payload.html).toContain("westara-mark-128");
    expect(payload.text).toContain("https://app.westara.io/login?email=");
  });

  it("throws when Resend reports a send failure", async () => {
    isResendConfigured.mockReturnValue(true);
    sendCaptainEmail.mockResolvedValue({ ok: false, error: "rate_limited" });

    await expect(
      sendExistingAccountSignupNotice("captain@westara.io"),
    ).rejects.toThrow(/existing-account signup notice/i);
  });
});

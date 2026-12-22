import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const sendCaptainEmail = vi.fn();
const isResendConfigured = vi.fn();
const resolveRegistrationEnabled = vi.fn();
const resolveEmailLegalFooter = vi.fn();
const resolveLegalMarketingOrigin = vi.fn();

vi.mock("@/lib/email/resend-client", () => ({
  sendCaptainEmail: (...args: unknown[]) => sendCaptainEmail(...args),
  isResendConfigured: () => isResendConfigured(),
}));

vi.mock("@/lib/deployment/registration", () => ({
  resolveRegistrationEnabled: () => resolveRegistrationEnabled(),
}));

vi.mock("@/lib/email/email-legal-footer", () => ({
  resolveEmailLegalFooter: (...args: unknown[]) =>
    resolveEmailLegalFooter(...args),
}));

vi.mock("@/lib/ops/legal-posture", () => ({
  resolveLegalMarketingOrigin: () => resolveLegalMarketingOrigin(),
}));

vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: vi.fn(async () => "de"),
}));

vi.mock("@/lib/db", () => ({
  withServiceDb: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { sendAccountDeleteEmail } from "@/lib/captain/profile/account-delete-email";

describe("sendAccountDeleteEmail", () => {
  beforeEach(() => {
    sendCaptainEmail.mockReset();
    isResendConfigured.mockReset();
    resolveRegistrationEnabled.mockReset();
    resolveEmailLegalFooter.mockReset();
    resolveLegalMarketingOrigin.mockReset();
    resolveRegistrationEnabled.mockResolvedValue(true);
    resolveLegalMarketingOrigin.mockReturnValue("https://www.westara.io");
    resolveEmailLegalFooter.mockResolvedValue({
      html: "<p>Nina Beispiel und Max Beispiel GbR</p>",
      text: "Nina Beispiel und Max Beispiel GbR",
    });
    process.env.NEXTAUTH_URL = "https://app.westara.io";
    process.env.AUTH_URL = "";
  });

  it("sends a branded self-delete receipt and does not throw on success", async () => {
    isResendConfigured.mockReturnValue(true);
    sendCaptainEmail.mockResolvedValue({ ok: true });

    const ok = await sendAccountDeleteEmail({
      to: "erika@example.net",
      kind: "self_account",
      locale: "de",
      email: "erika@example.net",
      deletedAt: new Date("2026-08-19T08:00:00.000Z"),
    });

    expect(ok).toBe(true);
    expect(sendCaptainEmail).toHaveBeenCalledTimes(1);
    const payload = sendCaptainEmail.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(payload.to).toBe("erika@example.net");
    expect(payload.subject).toBe("Dein Westara-Konto wurde gelöscht");
    expect(payload.html).toContain("Family-Tarif");
    expect(payload.html).toContain("https://app.westara.io/sign-up");
    expect(payload.html).toContain('target="_blank"');
    expect(payload.html).toContain("Nina Beispiel und Max Beispiel GbR");
    expect(payload.text).toContain("support@westara.io");
  });

  it("does not put localhost into the CTA when NEXTAUTH_URL is loopback", async () => {
    process.env.NEXTAUTH_URL = "http://localhost:3003";
    process.env.AUTH_URL = "";
    isResendConfigured.mockReturnValue(true);
    sendCaptainEmail.mockResolvedValue({ ok: true });

    await sendAccountDeleteEmail({
      to: "erika@example.net",
      kind: "self_account",
      locale: "en",
      email: "erika@example.net",
      deletedAt: new Date("2026-08-19T08:00:00.000Z"),
    });

    const payload = sendCaptainEmail.mock.calls[0]?.[0] as { html: string };
    expect(payload.html).toContain("https://app.westara.io/sign-up");
    expect(payload.html).not.toContain("localhost");
  });

  it("returns false when Resend is unconfigured and does not send", async () => {
    isResendConfigured.mockReturnValue(false);

    const ok = await sendAccountDeleteEmail({
      to: "erika@example.net",
      kind: "ops_account",
      locale: "en",
      email: "erika@example.net",
      deletedAt: new Date("2026-08-19T08:00:00.000Z"),
    });

    expect(ok).toBe(false);
    expect(sendCaptainEmail).not.toHaveBeenCalled();
  });

  it("bypasses reserved test inboxes in NODE_ENV=test", async () => {
    isResendConfigured.mockReturnValue(true);

    const ok = await sendAccountDeleteEmail({
      to: "vitest-owner@example.com",
      kind: "self_account",
      locale: "en",
      email: "vitest-owner@example.com",
      deletedAt: new Date("2026-08-19T08:00:00.000Z"),
    });

    expect(ok).toBe(true);
    expect(sendCaptainEmail).not.toHaveBeenCalled();
  });

  it("returns false when sendCaptainEmail fails instead of throwing", async () => {
    isResendConfigured.mockReturnValue(true);
    sendCaptainEmail.mockResolvedValue({
      ok: false,
      error: "rate limited",
      configured: true,
    });

    const ok = await sendAccountDeleteEmail({
      to: "erika@example.net",
      kind: "member_household",
      locale: "en",
      email: "erika@example.net",
      deletedAt: new Date("2026-08-19T08:00:00.000Z"),
      householdName: "Beispiel",
    });

    expect(ok).toBe(false);
    expect(sendCaptainEmail).toHaveBeenCalledTimes(1);
  });
});

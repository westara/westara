import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const send = vi.fn(async () => ({ ok: true as const }));
const withServiceDb = vi.fn();
vi.mock("@/lib/email/resend-client", () => ({ sendCaptainEmail: send }));
vi.mock("@/lib/db", () => ({ withServiceDb }));

describe("sendWelcomeE0AfterVerify", () => {
  afterEach(() => {
    delete process.env.EMAIL_WELCOME_E0;
    send.mockClear();
    withServiceDb.mockClear();
  });

  it("does nothing unless EMAIL_WELCOME_E0=1", async () => {
    const { isWelcomeE0Enabled, sendWelcomeE0AfterVerify } = await import(
      "./welcome-email"
    );
    expect(isWelcomeE0Enabled()).toBe(false);
    await sendWelcomeE0AfterVerify("max@example.com");
    expect(withServiceDb).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("never throws when the lookup fails", async () => {
    process.env.EMAIL_WELCOME_E0 = "1";
    withServiceDb.mockRejectedValueOnce(new Error("db down"));
    const { sendWelcomeE0AfterVerify } = await import("./welcome-email");
    await expect(
      sendWelcomeE0AfterVerify("max@example.com"),
    ).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });
});

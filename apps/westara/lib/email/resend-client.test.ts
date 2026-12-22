import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  WESTARA_SUPPORT_FROM,
  WESTARA_TRANSACTIONAL_REPLY_TO,
} from "@/lib/auth/email-provider-shared";
import {
  isRetryableResendSendError,
  resolveCaptainEmailHeaders,
  sendCaptainEmail,
  sendResendWithRetries,
} from "@/lib/email/resend-client";

describe("resolveCaptainEmailHeaders", () => {
  it("keeps a distinct Bcc", () => {
    const headers = resolveCaptainEmailHeaders({
      to: "erika@example.net",
      subject: "Re: Your Westara feedback",
      from: WESTARA_SUPPORT_FROM,
      replyTo: WESTARA_TRANSACTIONAL_REPLY_TO,
      bcc: WESTARA_TRANSACTIONAL_REPLY_TO,
      text: "Hi",
    });
    expect(headers.from).toBe(WESTARA_SUPPORT_FROM);
    expect(headers.replyTo).toBe(WESTARA_TRANSACTIONAL_REPLY_TO);
    expect(headers.bcc).toBe(WESTARA_TRANSACTIONAL_REPLY_TO);
  });

  it("drops Bcc that matches To", () => {
    const headers = resolveCaptainEmailHeaders({
      to: WESTARA_TRANSACTIONAL_REPLY_TO,
      subject: "Re: Your Westara feedback",
      from: WESTARA_SUPPORT_FROM,
      replyTo: WESTARA_TRANSACTIONAL_REPLY_TO,
      bcc: WESTARA_TRANSACTIONAL_REPLY_TO,
      text: "Hi",
    });
    expect(headers.bcc).toBeUndefined();
  });
});

describe("sendCaptainEmail demo guard", () => {
  it("refuses a demo recipient before Resend and before the e2e bypass", async () => {
    const previous = process.env.E2E_SKIP_RATE_LIMITS;
    process.env.E2E_SKIP_RATE_LIMITS = "true";
    try {
      const result = await sendCaptainEmail({
        to: "demo-empty@example.com",
        subject: "Demo",
        text: "no",
      });
      expect(result).toEqual({
        ok: false,
        error: "DEMO_MAIL_BLOCKED",
        configured: true,
      });
      const copied = await sendCaptainEmail({
        to: ["person@example.net", "demo-family@example.com"],
        subject: "Demo",
        text: "no",
      });
      expect(copied.ok).toBe(false);
      const displayName = await sendCaptainEmail({
        to: "Tom Demo <demo-empty@example.com>",
        subject: "Demo",
        text: "no",
      });
      expect(displayName).toMatchObject({ error: "DEMO_MAIL_BLOCKED" });
      const quoted = await sendCaptainEmail({
        to: '"Demo, Tom" <demo-solo-paid@example.com>',
        subject: "Demo",
        text: "no",
      });
      expect(quoted).toMatchObject({ error: "DEMO_MAIL_BLOCKED" });
      const mixedCase = await sendCaptainEmail({
        to: "  Demo-Empty@Example.com  ",
        subject: "Demo",
        text: "no",
      });
      expect(mixedCase).toMatchObject({ error: "DEMO_MAIL_BLOCKED" });
      const bccOnly = await sendCaptainEmail({
        to: "person@example.net",
        bcc: "Demo <demo-family@example.com>",
        subject: "Demo",
        text: "no",
      });
      expect(bccOnly).toMatchObject({ error: "DEMO_MAIL_BLOCKED" });
      const ccOnly = await sendCaptainEmail({
        to: "person@example.net",
        cc: ["demo-edge@example.com"],
        subject: "Demo",
        text: "no",
      });
      expect(ccOnly).toMatchObject({ error: "DEMO_MAIL_BLOCKED" });
      const fromDemo = await sendCaptainEmail({
        to: "person@example.net",
        from: "Westara <demo-empty@example.com>",
        subject: "Demo",
        text: "no",
      });
      expect(fromDemo).toMatchObject({ error: "DEMO_MAIL_BLOCKED" });
      const actor = await sendCaptainEmail({
        to: "person@example.net",
        actor: { email: "demo-family@example.com", userId: "user_demo" },
        subject: "Invite",
        text: "no",
      });
      expect(actor).toMatchObject({ error: "DEMO_MAIL_BLOCKED" });
      const real = await sendCaptainEmail({
        to: "person@example.com",
        actor: { email: "captain@example.net" },
        subject: "Hello",
        text: "Hi",
      });
      expect(real).toEqual({ ok: true });
    } finally {
      if (previous === undefined) delete process.env.E2E_SKIP_RATE_LIMITS;
      else process.env.E2E_SKIP_RATE_LIMITS = previous;
    }
  });
});

describe("isRetryableResendSendError", () => {
  it("retries 429 and 5xx only", () => {
    expect(isRetryableResendSendError({ statusCode: 429 })).toBe(true);
    expect(isRetryableResendSendError({ statusCode: 500 })).toBe(true);
    expect(isRetryableResendSendError({ statusCode: 503 })).toBe(true);
    expect(isRetryableResendSendError({ message: "Too many requests" })).toBe(
      true,
    );
    expect(isRetryableResendSendError({ statusCode: 400 })).toBe(false);
    expect(isRetryableResendSendError({ statusCode: 403 })).toBe(false);
    expect(
      isRetryableResendSendError({
        statusCode: 403,
        message: "The send.westara.io domain is not verified",
      }),
    ).toBe(false);
    expect(isRetryableResendSendError(null)).toBe(false);
  });
});

describe("sendResendWithRetries", () => {
  it("returns on first success", async () => {
    const send = vi.fn().mockResolvedValue({ data: { id: "msg_1" } });
    const sleep = vi.fn();
    const result = await sendResendWithRetries(send, sleep);
    expect(result.data?.id).toBe("msg_1");
    expect(send).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries 429 twice then succeeds", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ error: { statusCode: 429, message: "rate" } })
      .mockResolvedValueOnce({ error: { statusCode: 429, message: "rate" } })
      .mockResolvedValueOnce({ data: { id: "msg_ok" } });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const result = await sendResendWithRetries(send, sleep);
    expect(result.data?.id).toBe("msg_ok");
    expect(send).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenNthCalledWith(1, 200);
    expect(sleep).toHaveBeenNthCalledWith(2, 400);
  });

  it("does not retry a 403 unverified domain", async () => {
    const send = vi.fn().mockResolvedValue({
      error: { statusCode: 403, message: "domain is not verified" },
    });
    const sleep = vi.fn();
    const result = await sendResendWithRetries(send, sleep);
    expect(result.error?.statusCode).toBe(403);
    expect(send).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

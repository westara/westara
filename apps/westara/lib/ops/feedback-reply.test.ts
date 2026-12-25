import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const sendCaptainEmail = vi.fn();
const isResendConfigured = vi.fn();
const getOpsFeedbackDetail = vi.fn();
const claimOpsFeedbackReplySlot = vi.fn();
const revertOpsFeedbackInternalNoteLine = vi.fn();
const consumeUserRateLimit = vi.fn();

vi.mock("@/lib/email/resend-client", () => ({
  sendCaptainEmail: (...args: unknown[]) => sendCaptainEmail(...args),
  isResendConfigured: () => isResendConfigured(),
}));

vi.mock("@/lib/ops/feedback-inbox", () => ({
  getOpsFeedbackDetail: (...args: unknown[]) => getOpsFeedbackDetail(...args),
  claimOpsFeedbackReplySlot: (...args: unknown[]) =>
    claimOpsFeedbackReplySlot(...args),
  revertOpsFeedbackInternalNoteLine: (...args: unknown[]) =>
    revertOpsFeedbackInternalNoteLine(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
  RateLimitExceededError: class RateLimitExceededError extends Error {},
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import {
  WESTARA_SUPPORT_FROM,
  WESTARA_TRANSACTIONAL_REPLY_TO,
} from "@/lib/auth/email-provider-shared";
import { sendOpsFeedbackReply } from "@/lib/ops/feedback-reply";

const DETAIL = {
  id: "fb-1",
  createdAt: "2026-08-13T12:00:00.000Z",
  topic: "general" as const,
  sentiment: "🙂" as const,
  status: "new" as const,
  bodyPreview: "The chart is blank",
  pageUrl: "/bridge",
  hasScreenshot: false,
  userId: "user-1",
  userEmail: "erika@example.net",
  householdId: "hh-1",
  householdName: "Sample Household",
  body: "The chart is blank",
  screenshotDataUrl: null,
  internalNote: "prior note",
  resolvedAt: null,
  resolvedByUserId: null,
  resolvedByEmail: null,
  replyRequested: true,
};

describe("sendOpsFeedbackReply", () => {
  beforeEach(() => {
    sendCaptainEmail.mockReset();
    isResendConfigured.mockReset();
    getOpsFeedbackDetail.mockReset();
    claimOpsFeedbackReplySlot.mockReset();
    revertOpsFeedbackInternalNoteLine.mockReset();
    consumeUserRateLimit.mockReset();
    isResendConfigured.mockReturnValue(true);
    getOpsFeedbackDetail.mockResolvedValue(DETAIL);
    sendCaptainEmail.mockResolvedValue({ ok: true });
    claimOpsFeedbackReplySlot.mockImplementation(
      async (_id: string, line: string) => ({
        ok: true as const,
        entry: {
          ...DETAIL,
          internalNote: `${DETAIL.internalNote}\n${line}`,
        },
      }),
    );
    revertOpsFeedbackInternalNoteLine.mockResolvedValue(undefined);
    consumeUserRateLimit.mockResolvedValue(undefined);
  });

  it("sends From support@westara.io with Reply-To and Bcc support@", async () => {
    const result = await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Custom draft for Nina",
    });
    expect(result.ok).toBe(true);
    expect(sendCaptainEmail).toHaveBeenCalledTimes(1);
    const payload = sendCaptainEmail.mock.calls[0]?.[0] as {
      from: string;
      to: string;
      replyTo: string;
      bcc: string;
      text: string;
    };
    expect(payload.from).toBe(WESTARA_SUPPORT_FROM);
    expect(payload.to).toBe("erika@example.net");
    expect(payload.replyTo).toBe(WESTARA_TRANSACTIONAL_REPLY_TO);
    expect(payload.bcc).toBe(WESTARA_TRANSACTIONAL_REPLY_TO);
    expect(payload.text).toContain("Custom draft for Nina");
    expect(payload.text).toContain("> The chart is blank");
    expect(consumeUserRateLimit).toHaveBeenCalledWith(
      "ops-1",
      "ops_feedback_reply",
    );
  });

  it("reverts the claim stamp when Resend fails", async () => {
    sendCaptainEmail.mockResolvedValue({
      ok: false,
      configured: true,
      error: "boom",
    });
    const result = await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(502);
    expect(claimOpsFeedbackReplySlot).toHaveBeenCalledTimes(1);
    const stamp = claimOpsFeedbackReplySlot.mock.calls[0]?.[1] as string;
    expect(stamp).toMatch(/^Sent EN · looking_into · \d{4}-\d{2}-\d{2}T/);
    expect(revertOpsFeedbackInternalNoteLine).toHaveBeenCalledWith(
      "fb-1",
      stamp,
    );
    expect(consumeUserRateLimit).toHaveBeenCalled();
  });

  it("does not consume the rate limit on 404", async () => {
    getOpsFeedbackDetail.mockResolvedValue(null);
    const result = await sendOpsFeedbackReply({
      feedbackId: "missing",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(404);
    expect(sendCaptainEmail).not.toHaveBeenCalled();
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
    expect(claimOpsFeedbackReplySlot).not.toHaveBeenCalled();
  });

  it("refuses a reply when the account has no email", async () => {
    getOpsFeedbackDetail.mockResolvedValue({
      ...DETAIL,
      userEmail: "   ",
    });
    const result = await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.error).toBe("No email on file for reply");
    }
    expect(sendCaptainEmail).not.toHaveBeenCalled();
  });

  it("refuses a reply the captain did not ask for", async () => {
    getOpsFeedbackDetail.mockResolvedValue({
      ...DETAIL,
      replyRequested: false,
    });
    const result = await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.error).toBe("Reply was not requested");
    }
    expect(sendCaptainEmail).not.toHaveBeenCalled();
    expect(claimOpsFeedbackReplySlot).not.toHaveBeenCalled();
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
  });

  it("does not send when the claim write fails", async () => {
    claimOpsFeedbackReplySlot.mockRejectedValue(new Error("db down"));
    const result = await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(500);
    expect(sendCaptainEmail).not.toHaveBeenCalled();
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
  });

  it("claims the stamp before send so a second tab cannot pass cooldown", async () => {
    await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi",
    });
    expect(claimOpsFeedbackReplySlot).toHaveBeenCalledTimes(1);
    const line = claimOpsFeedbackReplySlot.mock.calls[0]?.[1] as string;
    expect(line).toMatch(/^Sent EN · looking_into · \d{4}-\d{2}-\d{2}T/);
    expect(revertOpsFeedbackInternalNoteLine).not.toHaveBeenCalled();
  });

  it("does not send when another worker already claimed the slot", async () => {
    claimOpsFeedbackReplySlot.mockResolvedValue({
      ok: false,
      status: 409,
      entry: {
        ...DETAIL,
        internalNote: `prior\nSent EN · looking_into · ${new Date().toISOString()}`,
      },
    });
    const result = await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi again",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(409);
    expect(sendCaptainEmail).not.toHaveBeenCalled();
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
    expect(revertOpsFeedbackInternalNoteLine).not.toHaveBeenCalled();
  });

  it("releases the claim when the rate limit rejects", async () => {
    consumeUserRateLimit.mockRejectedValue(new Error("rate limited"));
    await expect(
      sendOpsFeedbackReply({
        feedbackId: "fb-1",
        actorUserId: "ops-1",
        locale: "en",
        template: "looking_into",
        body: "Hi",
      }),
    ).rejects.toThrow("rate limited");
    const stamp = claimOpsFeedbackReplySlot.mock.calls[0]?.[1] as string;
    expect(sendCaptainEmail).not.toHaveBeenCalled();
    expect(revertOpsFeedbackInternalNoteLine).toHaveBeenCalledWith(
      "fb-1",
      stamp,
    );
  });

  it("refuses a second send inside the cooldown window", async () => {
    getOpsFeedbackDetail.mockResolvedValue({
      ...DETAIL,
      internalNote: `prior\nSent EN · looking_into · ${new Date().toISOString()}`,
    });
    const result = await sendOpsFeedbackReply({
      feedbackId: "fb-1",
      actorUserId: "ops-1",
      locale: "en",
      template: "looking_into",
      body: "Hi again",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(409);
    expect(sendCaptainEmail).not.toHaveBeenCalled();
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
  });
});

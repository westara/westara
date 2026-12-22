import { describe, expect, it } from "vitest";

import { buildFeedbackWebhookPayload } from "@/lib/ops/feedback-webhook-shared";

describe("buildFeedbackWebhookPayload", () => {
  it("builds a stable user_feedback webhook body", () => {
    const payload = buildFeedbackWebhookPayload({
      feedbackId: "fb-1",
      topic: "bug",
      sentiment: "🙁",
      pageUrl: "/budget",
      userEmail: "captain@example.com",
      userId: "user-1",
      body: "Import failed on my CSV",
      hasScreenshot: true,
      occurredAt: "2026-07-12T10:00:00.000Z",
    });

    expect(payload).toEqual({
      source: "westara",
      kind: "user_feedback",
      title: "User feedback · bug",
      priority: "normal",
      feedbackId: "fb-1",
      topic: "bug",
      sentiment: "🙁",
      pageUrl: "/budget",
      userEmail: "captain@example.com",
      userId: "user-1",
      bodyPreview: "Import failed on my CSV",
      hasScreenshot: true,
      occurredAt: "2026-07-12T10:00:00.000Z",
    });
  });

  it("flags priority when a reply was requested and stays normal when not", () => {
    const base = {
      feedbackId: "fb-1",
      topic: "bug",
      sentiment: "🙁",
      pageUrl: "/budget",
      userEmail: null,
      userId: "user-1",
      body: "Need a hand",
      hasScreenshot: false,
      occurredAt: "2026-10-03T21:04:00.000Z",
    };
    expect(
      buildFeedbackWebhookPayload({ ...base, replyRequested: true }).priority,
    ).toBe("high");
    expect(
      buildFeedbackWebhookPayload({ ...base, replyRequested: true }).title,
    ).toBe("Priority · User feedback · bug");
    expect(
      buildFeedbackWebhookPayload({ ...base, replyRequested: false }).priority,
    ).toBe("normal");
    expect(
      buildFeedbackWebhookPayload({ ...base, replyRequested: false }).title,
    ).toBe("User feedback · bug");
  });
});

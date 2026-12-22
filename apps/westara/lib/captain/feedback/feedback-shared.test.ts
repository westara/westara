import { describe, expect, it } from "vitest";
import { buildErrorFeedbackSubmitBody } from "@/lib/captain/feedback/error-feedback-shared";
import {
  FEEDBACK_BODY_MAX,
  FEEDBACK_BODY_USER_MAX,
  FEEDBACK_SENTIMENT_DEFAULT,
  FEEDBACK_SENTIMENTS,
  FEEDBACK_TOPIC_IDS,
  feedbackSubmitSchema,
} from "@/lib/captain/feedback/feedback-shared";

const validBase = {
  topic: "general",
  body: "The realized report tab icon should match the sidebar.",
  sentiment: FEEDBACK_SENTIMENTS[0],
  page_url: "/reports/realized",
  screenshot_data: null,
} as const;

describe("feedbackSubmitSchema", () => {
  it("stores a page path with no query, hash, or id segment", () => {
    const out = feedbackSubmitSchema.parse({
      ...validBase,
      page_url: "/accounts/3f2a1c4e-8b0d-4e2a-9c11-abcdef012345/tx?x=1#y",
    });
    expect(out.page_url).toBe("/accounts/:id/tx");
  });

  it("accepts a minimal valid payload without screenshot", () => {
    const out = feedbackSubmitSchema.parse({
      topic: "bug",
      body: "  trimmed  ",
      sentiment: "😐",
      page_url: null,
      screenshot_data: null,
    });
    expect(out.body).toBe("trimmed");
    expect(out.topic).toBe("bug");
    expect(out.sentiment).toBe("😐");
  });

  it("rejects empty topic with TOPIC_REQUIRED", () => {
    const r = feedbackSubmitSchema.safeParse({ ...validBase, topic: "" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]?.message).toBe("TOPIC_REQUIRED");
  });

  it("rejects unknown topic id", () => {
    const r = feedbackSubmitSchema.safeParse({
      ...validBase,
      topic: "openmap",
    });
    expect(r.success).toBe(false);
  });

  it("accepts every SQL-aligned topic id", () => {
    for (const topic of FEEDBACK_TOPIC_IDS) {
      const out = feedbackSubmitSchema.parse({ ...validBase, topic });
      expect(out.topic).toBe(topic);
    }
  });

  it("rejects empty body with BODY_REQUIRED", () => {
    const r = feedbackSubmitSchema.safeParse({ ...validBase, body: "   " });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]?.message).toBe("BODY_REQUIRED");
  });

  it("rejects invalid sentiment emoji", () => {
    const r = feedbackSubmitSchema.safeParse({ ...validBase, sentiment: "💀" });
    expect(r.success).toBe(false);
  });

  it("preselects the happy face as the default sentiment", () => {
    expect(FEEDBACK_SENTIMENT_DEFAULT).toBe("😊");
    expect(FEEDBACK_SENTIMENT_DEFAULT).toBe(FEEDBACK_SENTIMENTS[0]);
  });

  it("maps empty string page_url to null via preprocess", () => {
    const out = feedbackSubmitSchema.parse({ ...validBase, page_url: "" });
    expect(out.page_url === null || out.page_url === undefined).toBe(true);
  });

  it("rejects strict extra keys", () => {
    const r = feedbackSubmitSchema.safeParse({
      ...validBase,
      user_id: "123e4567-e89b-12d3-a456-426614174000",
    });
    expect(r.success).toBe(false);
  });

  it("stores a reply wish only for JSON true", () => {
    expect(
      feedbackSubmitSchema.parse({ ...validBase, reply_requested: true })
        .reply_requested,
    ).toBe(true);
    expect(
      feedbackSubmitSchema.parse({ ...validBase, reply_requested: false })
        .reply_requested,
    ).toBe(false);
    expect(feedbackSubmitSchema.parse(validBase).reply_requested).toBe(false);
    for (const garbage of ["true", "yes", 1, 0, null, {}, [], "on"]) {
      expect(
        feedbackSubmitSchema.parse({ ...validBase, reply_requested: garbage })
          .reply_requested,
      ).toBe(false);
    }
  });

  it("accepts error-path compose when user body is at user max", () => {
    const userBody = "x".repeat(FEEDBACK_BODY_USER_MAX);
    const composed = buildErrorFeedbackSubmitBody({
      userBody,
      requestId: "req_abcdefghijklmnop",
      pageUrl: "/budget/spend?year=2026&month=8",
    });
    expect(composed.length).toBeGreaterThan(FEEDBACK_BODY_USER_MAX);
    expect(composed.length).toBeLessThanOrEqual(FEEDBACK_BODY_MAX);
    const out = feedbackSubmitSchema.safeParse({
      ...validBase,
      body: composed,
    });
    expect(out.success).toBe(true);
  });
});

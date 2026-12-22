import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  feedbackFieldErrorI18nKey,
  feedbackImageErrorI18nKey,
  mapFeedbackZodErrors,
} from "@/lib/captain/feedback/feedback-field-errors-shared";
import { feedbackSubmitSchema } from "@/lib/captain/feedback/feedback-shared";

describe("feedbackFieldErrorI18nKey", () => {
  it("maps stable codes", () => {
    expect(feedbackFieldErrorI18nKey("TOPIC_REQUIRED")).toBe("topicRequired");
    expect(feedbackFieldErrorI18nKey("BODY_REQUIRED")).toBe("bodyRequired");
    expect(feedbackFieldErrorI18nKey("BODY_TOO_LONG")).toBe("bodyTooLong");
    expect(feedbackFieldErrorI18nKey("SCREENSHOT_TOO_LARGE")).toBe(
      "screenshotTooLarge",
    );
  });
});

describe("feedbackImageErrorI18nKey", () => {
  it("maps image codes", () => {
    expect(feedbackImageErrorI18nKey("INVALID_TYPE")).toBe("imageInvalidType");
    expect(feedbackImageErrorI18nKey("TOO_LARGE")).toBe("imageTooLarge");
  });
});

describe("mapFeedbackZodErrors", () => {
  it("maps schema failures to i18n keys", () => {
    const r = feedbackSubmitSchema.safeParse({
      topic: "",
      body: "   ",
      sentiment: "😐",
    });
    expect(r.success).toBe(false);
    if (r.success) return;
    const mapped = mapFeedbackZodErrors(r.error);
    expect(mapped.topic).toBe("topicRequired");
    expect(mapped.body).toBe("bodyRequired");
  });

  it("first issue per path only", () => {
    const schema = z.object({
      body: z.string().min(1, "BODY_REQUIRED").max(2, "BODY_TOO_LONG"),
    });
    const r = schema.safeParse({ body: "" });
    expect(r.success).toBe(false);
    if (r.success) return;
    const mapped = mapFeedbackZodErrors(r.error);
    expect(mapped.body).toBe("bodyRequired");
  });
});

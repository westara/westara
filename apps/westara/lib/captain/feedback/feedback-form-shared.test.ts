import { describe, expect, it } from "vitest";

import {
  FEEDBACK_BODY_COUNT_SHOW_AT,
  FEEDBACK_DIRTY_BODY_MIN,
  FEEDBACK_HELP_HREF,
  feedbackBodyRemaining,
  feedbackMoreTopicIds,
  isFeedbackFormDirty,
  isFeedbackTopicChip,
  shouldShowFeedbackBodyCount,
  shouldShowFeedbackHelpLink,
} from "@/lib/captain/feedback/feedback-form-shared";
import { FEEDBACK_BODY_USER_MAX } from "@/lib/captain/feedback/feedback-shared";

describe("isFeedbackTopicChip / feedbackMoreTopicIds", () => {
  it("classifies chips", () => {
    expect(isFeedbackTopicChip("bug")).toBe(true);
    expect(isFeedbackTopicChip("budget")).toBe(false);
  });

  it("lists more topics without chips", () => {
    const more = feedbackMoreTopicIds();
    expect(more).toContain("budget");
    expect(more).toContain("fleet");
    expect(more).not.toContain("bug");
    expect(more).not.toContain("general");
  });
});

describe("isFeedbackFormDirty", () => {
  it("is clean for short body without screenshot", () => {
    expect(isFeedbackFormDirty({ body: "hi", hasScreenshot: false })).toBe(
      false,
    );
    expect(
      isFeedbackFormDirty({
        body: "x".repeat(FEEDBACK_DIRTY_BODY_MIN - 1),
        hasScreenshot: false,
      }),
    ).toBe(false);
  });

  it("is dirty for long body or screenshot", () => {
    expect(
      isFeedbackFormDirty({
        body: "x".repeat(FEEDBACK_DIRTY_BODY_MIN),
        hasScreenshot: false,
      }),
    ).toBe(true);
    expect(isFeedbackFormDirty({ body: "", hasScreenshot: true })).toBe(true);
  });
});

describe("shouldShowFeedbackHelpLink", () => {
  it("points at product Help & Learn", () => {
    expect(FEEDBACK_HELP_HREF).toBe("/help?item=start-feedback");
  });

  it("hides on Help and onboarding, shows elsewhere", () => {
    expect(shouldShowFeedbackHelpLink("/bridge")).toBe(true);
    expect(shouldShowFeedbackHelpLink("/settings/profile")).toBe(true);
    expect(shouldShowFeedbackHelpLink("/help")).toBe(false);
    expect(shouldShowFeedbackHelpLink("/help/foo")).toBe(false);
    expect(shouldShowFeedbackHelpLink("/onboarding")).toBe(false);
    expect(shouldShowFeedbackHelpLink("/onboarding/complete")).toBe(false);
  });
});

describe("body count", () => {
  it("shows only near max", () => {
    expect(shouldShowFeedbackBodyCount(FEEDBACK_BODY_COUNT_SHOW_AT - 1)).toBe(
      false,
    );
    expect(shouldShowFeedbackBodyCount(FEEDBACK_BODY_COUNT_SHOW_AT)).toBe(true);
    expect(feedbackBodyRemaining(FEEDBACK_BODY_USER_MAX - 10)).toBe(10);
    expect(feedbackBodyRemaining(FEEDBACK_BODY_USER_MAX + 5)).toBe(0);
  });
});

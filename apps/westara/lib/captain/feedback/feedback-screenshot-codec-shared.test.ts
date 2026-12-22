import { describe, expect, it } from "vitest";

import {
  encodeFeedbackScreenshotStorage,
  feedbackScreenshotToDataUrl,
  sniffFeedbackScreenshotMime,
} from "@/lib/captain/feedback/feedback-screenshot-codec-shared";

describe("encodeFeedbackScreenshotStorage", () => {
  it("keeps png raw for legacy compatibility", () => {
    expect(encodeFeedbackScreenshotStorage("iVBORw0KGgo=", "image/png")).toBe(
      "iVBORw0KGgo=",
    );
  });

  it("prefixes jpeg", () => {
    expect(encodeFeedbackScreenshotStorage("/9j/xxxx", "image/jpeg")).toBe(
      "image/jpeg;base64,/9j/xxxx",
    );
  });
});

describe("sniffFeedbackScreenshotMime", () => {
  it("detects jpeg png webp heads", () => {
    expect(sniffFeedbackScreenshotMime("/9j/abc")).toBe("image/jpeg");
    expect(sniffFeedbackScreenshotMime("iVBORxxxx")).toBe("image/png");
    expect(sniffFeedbackScreenshotMime("UklGRxxxx")).toBe("image/webp");
  });
});

describe("feedbackScreenshotToDataUrl", () => {
  it("round-trips prefixed jpeg", () => {
    const stored = encodeFeedbackScreenshotStorage("/9j/abc", "image/jpeg");
    expect(feedbackScreenshotToDataUrl(stored)).toBe(
      "data:image/jpeg;base64,/9j/abc",
    );
  });

  it("sniffs legacy raw jpeg", () => {
    expect(feedbackScreenshotToDataUrl("/9j/abc")).toBe(
      "data:image/jpeg;base64,/9j/abc",
    );
  });

  it("returns null for empty", () => {
    expect(feedbackScreenshotToDataUrl(null)).toBeNull();
    expect(feedbackScreenshotToDataUrl("")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { shouldAttachFeedbackPasteImage } from "@/lib/captain/feedback/feedback-paste-shared";

describe("shouldAttachFeedbackPasteImage", () => {
  it("ignores paste without image", () => {
    expect(
      shouldAttachFeedbackPasteImage({
        hasImageFile: false,
        targetIsTextField: false,
        hasTextPlain: false,
      }),
    ).toBe(false);
  });

  it("does not steal text paste into the note field", () => {
    expect(
      shouldAttachFeedbackPasteImage({
        hasImageFile: true,
        targetIsTextField: true,
        hasTextPlain: true,
      }),
    ).toBe(false);
  });

  it("attaches image-only paste into the note field", () => {
    expect(
      shouldAttachFeedbackPasteImage({
        hasImageFile: true,
        targetIsTextField: true,
        hasTextPlain: false,
      }),
    ).toBe(true);
  });

  it("attaches image paste outside text fields", () => {
    expect(
      shouldAttachFeedbackPasteImage({
        hasImageFile: true,
        targetIsTextField: false,
        hasTextPlain: true,
      }),
    ).toBe(true);
  });
});

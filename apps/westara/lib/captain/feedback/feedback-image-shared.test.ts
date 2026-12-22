import { describe, expect, it } from "vitest";

import {
  estimateBase64ByteLength,
  formatFeedbackImageBytes,
  isAllowedFeedbackImageMime,
  pickImageFileFromFileList,
  stripDataUrlToBase64,
} from "@/lib/captain/feedback/feedback-image-shared";

describe("isAllowedFeedbackImageMime", () => {
  it("accepts png jpeg webp", () => {
    expect(isAllowedFeedbackImageMime("image/png")).toBe(true);
    expect(isAllowedFeedbackImageMime("image/jpeg")).toBe(true);
    expect(isAllowedFeedbackImageMime("image/webp")).toBe(true);
    expect(isAllowedFeedbackImageMime("IMAGE/PNG")).toBe(true);
  });

  it("rejects non-images", () => {
    expect(isAllowedFeedbackImageMime("image/gif")).toBe(false);
    expect(isAllowedFeedbackImageMime("application/pdf")).toBe(false);
    expect(isAllowedFeedbackImageMime("")).toBe(false);
  });
});

describe("stripDataUrlToBase64", () => {
  it("parses a data URL", () => {
    const out = stripDataUrlToBase64("data:image/png;base64,aGVsbG8=");
    expect(out).toEqual({ mime: "image/png", base64: "aGVsbG8=" });
  });

  it("returns null for invalid input", () => {
    expect(stripDataUrlToBase64("not-a-data-url")).toBeNull();
    expect(stripDataUrlToBase64("data:text/plain;base64,abc")).toBeNull();
  });
});

describe("estimateBase64ByteLength", () => {
  it("estimates decoded size", () => {
    // "hello" = 5 bytes → base64 "aGVsbG8="
    expect(estimateBase64ByteLength("aGVsbG8=")).toBe(5);
  });
});

describe("formatFeedbackImageBytes", () => {
  it("formats KB and MB", () => {
    expect(formatFeedbackImageBytes(500)).toBe("500 B");
    expect(formatFeedbackImageBytes(2048)).toBe("2 KB");
    expect(formatFeedbackImageBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});

describe("pickImageFileFromFileList", () => {
  it("picks first allowed image", () => {
    const pdf = new File(["x"], "doc.pdf", { type: "application/pdf" });
    const png = new File(["y"], "shot.png", { type: "image/png" });
    expect(pickImageFileFromFileList([pdf, png])).toBe(png);
  });

  it("accepts extension when type empty", () => {
    const shot = new File(["z"], "Screenshot.PNG", { type: "" });
    expect(pickImageFileFromFileList([shot])).toBe(shot);
  });

  it("returns null when empty", () => {
    expect(pickImageFileFromFileList([])).toBeNull();
    expect(pickImageFileFromFileList(null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import {
  AVATAR_DATA_URL_MAX_CHARS,
  AvatarImageError,
  decodeAvatarBase64,
  isAcceptableAvatarFile,
  isAllowedAvatarMime,
  isDisplayableAvatarUrl,
  normalizeStoredAvatarDataUrl,
  pickAvatarFileFromFileList,
  sniffAvatarMimeFromBytes,
  stripAvatarDataUrl,
} from "@/lib/captain/profile/avatar-shared";

/** 1×1 PNG (valid magic + base64). */
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TINY_PNG_DATA = `data:image/png;base64,${TINY_PNG_B64}`;

/** Minimal JPEG with SOI + JFIF-ish payload that sniffs as JPEG. */
const TINY_JPEG_B64 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGcP//Z";
const TINY_JPEG_DATA = `data:image/jpeg;base64,${TINY_JPEG_B64}`;

describe("avatar-shared", () => {
  it("allows jpg/png/webp only", () => {
    expect(isAllowedAvatarMime("image/jpeg")).toBe(true);
    expect(isAllowedAvatarMime("image/png")).toBe(true);
    expect(isAllowedAvatarMime("image/webp")).toBe(true);
    expect(isAllowedAvatarMime("image/gif")).toBe(false);
    expect(isAllowedAvatarMime("text/plain")).toBe(false);
  });

  it("strips data URLs", () => {
    const raw = "data:image/png;base64,abc123";
    expect(stripAvatarDataUrl(raw)).toEqual({
      mime: "image/png",
      base64: "abc123",
    });
    expect(stripAvatarDataUrl("not-a-data-url")).toBeNull();
  });

  it("sniffs PNG and JPEG magic", () => {
    const png = decodeAvatarBase64(TINY_PNG_B64);
    expect(sniffAvatarMimeFromBytes(png)).toBe("image/png");
    const jpeg = decodeAvatarBase64(TINY_JPEG_B64);
    expect(sniffAvatarMimeFromBytes(jpeg)).toBe("image/jpeg");
    expect(sniffAvatarMimeFromBytes(new Uint8Array([0, 1, 2, 3]))).toBeNull();
  });

  it("normalizes real image data URLs and rejects bad input", () => {
    expect(normalizeStoredAvatarDataUrl(`  ${TINY_PNG_DATA}  `)).toBe(
      TINY_PNG_DATA,
    );
    expect(normalizeStoredAvatarDataUrl(TINY_JPEG_DATA)).toBe(TINY_JPEG_DATA);

    // Declared MIME ignored when magic says otherwise — still accepted as sniffed.
    const mislabeled = `data:image/jpeg;base64,${TINY_PNG_B64}`;
    expect(normalizeStoredAvatarDataUrl(mislabeled)).toBe(TINY_PNG_DATA);

    expect(() => normalizeStoredAvatarDataUrl("")).toThrow(AvatarImageError);
    expect(() => normalizeStoredAvatarDataUrl("http://x")).toThrow(
      AvatarImageError,
    );
    expect(() =>
      normalizeStoredAvatarDataUrl(`data:image/gif;base64,${TINY_PNG_B64}`),
    ).toThrow(AvatarImageError);
    // Valid base64 alphabet but not an image → INVALID_TYPE (not EMPTY).
    try {
      normalizeStoredAvatarDataUrl(
        `data:image/png;base64,${Buffer.from("not-an-image-payload!!").toString("base64")}`,
      );
      expect.unreachable("expected throw");
    } catch (e) {
      expect(e).toBeInstanceOf(AvatarImageError);
      expect((e as AvatarImageError).code).toBe("INVALID_TYPE");
    }
    // Invalid base64 characters.
    expect(() =>
      normalizeStoredAvatarDataUrl("data:image/png;base64,@@@notbase64@@@"),
    ).toThrow(AvatarImageError);
    expect(() =>
      normalizeStoredAvatarDataUrl(
        `data:image/png;base64,${"a".repeat(AVATAR_DATA_URL_MAX_CHARS)}`,
      ),
    ).toThrow(AvatarImageError);
  });

  it("accepts displayable data URLs and https only", () => {
    expect(isDisplayableAvatarUrl(TINY_PNG_DATA)).toBe(true);
    expect(isDisplayableAvatarUrl("https://cdn.example.com/a.jpg")).toBe(true);
    expect(isDisplayableAvatarUrl("http://insecure.example.com/a.jpg")).toBe(
      false,
    );
    expect(isDisplayableAvatarUrl("ftp://x")).toBe(false);
    expect(isDisplayableAvatarUrl(null)).toBe(false);
  });

  it("picks first allowed image file", () => {
    const files = [
      new File([""], "notes.txt", { type: "text/plain" }),
      new File([""], "face.jpg", { type: "image/jpeg" }),
    ];
    const picked = pickAvatarFileFromFileList(files);
    expect(picked?.name).toBe("face.jpg");
  });

  it("accepts only allowed MIME or extension for client gate", () => {
    const blob = new Uint8Array([1, 2, 3]);
    expect(
      isAcceptableAvatarFile(new File([blob], "a.png", { type: "image/png" })),
    ).toBe(true);
    expect(
      isAcceptableAvatarFile(new File([blob], "a.gif", { type: "image/gif" })),
    ).toBe(false);
    expect(
      isAcceptableAvatarFile(new File([blob], "a.webp", { type: "" })),
    ).toBe(true);
    expect(
      isAcceptableAvatarFile(
        new File([blob], "a.svg", { type: "image/svg+xml" }),
      ),
    ).toBe(false);
  });
});

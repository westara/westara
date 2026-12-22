import { describe, expect, it } from "vitest";

import {
  appendCallbackQuery,
  callbackPathFromNextAuthCookie,
  safeAuthCallbackPath,
} from "@/lib/auth/auth-callback-shared";

describe("safeAuthCallbackPath", () => {
  it("returns fallback for empty or external URLs", () => {
    expect(safeAuthCallbackPath(undefined)).toBe("/bridge");
    expect(safeAuthCallbackPath("https://evil.test/bridge")).toBe("/bridge");
    expect(safeAuthCallbackPath("//evil.test")).toBe("/bridge");
  });

  it("rejects backslash, control-char, and encoded protocol-relative forms", () => {
    for (const raw of [
      "/\\evil.com",
      "/\\/evil.com",
      "/%5Cevil.com",
      "/%5cevil.com",
      "/%2F%2Fevil.com",
      "/%2F/evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r//evil.com",
      "/%09/evil.com",
      "/ /evil.com",
      "/\u0000evil.com",
      "https://evil.com",
      "//evil.com",
      "javascript:alert(1)",
    ]) {
      expect(safeAuthCallbackPath(raw)).toBe("/bridge");
    }
  });

  it("keeps normal relative paths with query and hash", () => {
    expect(safeAuthCallbackPath("/bridge")).toBe("/bridge");
    expect(safeAuthCallbackPath("/ledger?tab=2#top")).toBe("/ledger?tab=2#top");
    expect(safeAuthCallbackPath("/invite?next=%2Fbridge")).toBe(
      "/invite?next=%2Fbridge",
    );
    expect(safeAuthCallbackPath("/search?q=a%20b")).toBe("/search?q=a%20b");
  });

  it("blocks auth loop paths", () => {
    expect(safeAuthCallbackPath("/login")).toBe("/bridge");
    expect(safeAuthCallbackPath("/sign-up")).toBe("/bridge");
  });

  it("allows invite and captain paths", () => {
    expect(safeAuthCallbackPath("/invite?token=abc")).toBe("/invite?token=abc");
    expect(safeAuthCallbackPath("/onboarding")).toBe("/onboarding");
  });

  it("uses custom fallback when callback is empty", () => {
    expect(safeAuthCallbackPath(undefined, "")).toBe("");
    expect(safeAuthCallbackPath("", "")).toBe("");
    expect(safeAuthCallbackPath("   ", "")).toBe("");
  });
});

describe("appendCallbackQuery", () => {
  it("appends callback when provided", () => {
    expect(appendCallbackQuery("/login", "/invite?token=abc")).toBe(
      "/login?callbackUrl=%2Finvite%3Ftoken%3Dabc",
    );
  });

  it("keeps a prefilled email on the login path", () => {
    expect(
      appendCallbackQuery(
        "/login?email=max%40beispiel-steine.de",
        "/invite?token=abc",
      ),
    ).toBe(
      "/login?email=max%40beispiel-steine.de&callbackUrl=%2Finvite%3Ftoken%3Dabc",
    );
  });

  it("skips query when callback is default", () => {
    expect(appendCallbackQuery("/login", undefined)).toBe("/login");
  });

  it("skips query when callback is empty with empty fallback", () => {
    expect(appendCallbackQuery("/login", undefined, "")).toBe("/login");
    expect(appendCallbackQuery("/login", "", "")).toBe("/login");
  });

  it("appends callback when fallback is empty but callback is set", () => {
    expect(appendCallbackQuery("/verify-email", "/onboarding", "")).toBe(
      "/verify-email?callbackUrl=%2Fonboarding",
    );
  });
});

describe("callbackPathFromNextAuthCookie", () => {
  it("drops unsafe relative values instead of returning them", () => {
    expect(callbackPathFromNextAuthCookie("//evil.com")).toBe("");
    expect(callbackPathFromNextAuthCookie("/\\evil.com")).toBe("");
    expect(callbackPathFromNextAuthCookie("/login")).toBe("");
  });

  it("keeps a same-origin path, including the forgot-password flag", () => {
    expect(callbackPathFromNextAuthCookie("/bridge")).toBe("/bridge");
    expect(callbackPathFromNextAuthCookie("/bridge?forgotPassword=1")).toBe(
      "/bridge?forgotPassword=1",
    );
  });

  it("strips the host and rejects a protocol-relative pathname", () => {
    expect(callbackPathFromNextAuthCookie("https://evil.com/bridge")).toBe(
      "/bridge",
    );
    expect(
      callbackPathFromNextAuthCookie("https://app.westara.io//evil.com"),
    ).toBe("");
  });
});

import { describe, expect, it } from "vitest";

import {
  isAuthUserUuid,
  shouldRunSignInSideEffects,
} from "./auth-signin-side-effects-shared";

describe("isAuthUserUuid", () => {
  it("accepts a v4 UUID", () => {
    expect(isAuthUserUuid("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
  });

  it("rejects an email used as NextAuth stub id", () => {
    expect(isAuthUserUuid("captain@example.com")).toBe(false);
  });

  it("rejects empty values", () => {
    expect(isAuthUserUuid(undefined)).toBe(false);
    expect(isAuthUserUuid(null)).toBe(false);
    expect(isAuthUserUuid("")).toBe(false);
  });
});

describe("shouldRunSignInSideEffects", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";

  it("runs after a real credentials or magic-link session", () => {
    expect(shouldRunSignInSideEffects({ userId })).toBe(true);
    expect(
      shouldRunSignInSideEffects({ userId, verificationRequest: false }),
    ).toBe(true);
  });

  it("skips while NextAuth is only sending the magic link", () => {
    expect(
      shouldRunSignInSideEffects({ userId, verificationRequest: true }),
    ).toBe(false);
  });

  it("skips the email-as-id stub for unknown addresses", () => {
    expect(shouldRunSignInSideEffects({ userId: "captain@example.com" })).toBe(
      false,
    );
  });
});

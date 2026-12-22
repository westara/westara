import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearSignupIntent,
  readSignupIntent,
  readSignupIntentForEmail,
  SIGNUP_INTENT_STORAGE_KEY,
  shouldSkipOnboardingFocusStep,
  writeSignupIntent,
} from "@/lib/onboarding/signup-intent-shared";

function createSessionStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("signup-intent-shared", () => {
  beforeEach(() => {
    vi.stubGlobal("sessionStorage", createSessionStorageMock());
  });

  afterEach(() => {
    clearSignupIntent();
    vi.unstubAllGlobals();
  });

  it("round-trips a chosen focus bound to email", () => {
    writeSignupIntent({
      focusChosen: true,
      captainFocus: "household",
      email: "Alex@Example.com",
    });
    expect(readSignupIntent()).toEqual({
      focusChosen: true,
      captainFocus: "household",
      email: "alex@example.com",
    });
    expect(readSignupIntentForEmail("alex@example.com")?.captainFocus).toBe(
      "household",
    );
  });

  it("rejects intent for a different email", () => {
    writeSignupIntent({
      focusChosen: true,
      captainFocus: "portfolio",
      email: "a@example.com",
    });
    expect(readSignupIntentForEmail("b@example.com")).toBeNull();
    expect(
      shouldSkipOnboardingFocusStep(readSignupIntentForEmail("b@example.com")),
    ).toBe(false);
  });

  it("ignores incomplete or invalid payloads", () => {
    sessionStorage.setItem(
      SIGNUP_INTENT_STORAGE_KEY,
      JSON.stringify({ focusChosen: true, captainFocus: "portfolio" }),
    );
    expect(readSignupIntent()).toBeNull();
    sessionStorage.setItem(
      SIGNUP_INTENT_STORAGE_KEY,
      JSON.stringify({
        focusChosen: true,
        captainFocus: "nope",
        email: "a@example.com",
      }),
    );
    expect(readSignupIntent()).toBeNull();
  });

  it("clears intent and gates focus skip", () => {
    writeSignupIntent({
      focusChosen: true,
      captainFocus: "portfolio",
      email: "a@example.com",
    });
    expect(
      shouldSkipOnboardingFocusStep(readSignupIntentForEmail("a@example.com")),
    ).toBe(true);
    clearSignupIntent();
    expect(readSignupIntent()).toBeNull();
    expect(shouldSkipOnboardingFocusStep(null)).toBe(false);
  });

  it("refuses to write intent without a usable email", () => {
    writeSignupIntent({
      focusChosen: true,
      captainFocus: "unified",
      email: "   ",
    });
    expect(readSignupIntent()).toBeNull();
  });

  it("matches email case-insensitively", () => {
    writeSignupIntent({
      focusChosen: true,
      captainFocus: "household",
      email: "User@Example.COM",
    });
    expect(readSignupIntentForEmail("user@example.com")?.captainFocus).toBe(
      "household",
    );
  });
});

import { describe, expect, it, vi } from "vitest";

import {
  isTurnstileAction,
  isTurnstileUiEnabled,
  TURNSTILE_ACTIONS,
} from "@/lib/auth/turnstile-shared";

describe("turnstile-shared", () => {
  it("accepts known actions", () => {
    expect(isTurnstileAction(TURNSTILE_ACTIONS.login)).toBe(true);
    expect(isTurnstileAction(TURNSTILE_ACTIONS.magicLink)).toBe(true);
    expect(isTurnstileAction(TURNSTILE_ACTIONS.register)).toBe(true);
  });

  it("rejects unknown actions", () => {
    expect(isTurnstileAction("signup")).toBe(false);
    expect(isTurnstileAction("")).toBe(false);
    expect(isTurnstileAction(null)).toBe(false);
  });

  it("disables UI when E2E skip flag is set", () => {
    vi.stubEnv("NEXT_PUBLIC_E2E_SKIP_TURNSTILE", "true");
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "fake-site-key");
    expect(isTurnstileUiEnabled()).toBe(false);
    vi.unstubAllEnvs();
  });

  it("disables UI when Ops runtime kill is false", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "fake-site-key");
    expect(isTurnstileUiEnabled(false)).toBe(false);
    expect(isTurnstileUiEnabled(true)).toBe(true);
    expect(isTurnstileUiEnabled()).toBe(true);
    vi.unstubAllEnvs();
  });
});

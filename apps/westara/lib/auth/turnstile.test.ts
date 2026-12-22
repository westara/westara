import { afterEach, describe, expect, it, vi } from "vitest";

import {
  markTurnstilePassConsumed,
  runAuthRequestContext,
} from "@/lib/auth/auth-request-context";
import {
  attachExpiredTurnstilePassCookie,
  expiredTurnstilePassCookieHeader,
  isTurnstileEnforced,
  TURNSTILE_PASS_COOKIE,
} from "@/lib/auth/turnstile";
import {
  clearPlatformRuntimeSettingsCacheForTests,
  seedPlatformRuntimeSettingsCacheForTests,
} from "@/lib/ops/platform-runtime-settings";
import {
  EMPTY_PLATFORM_RUNTIME_FLAGS,
  emptyPlatformRuntimeSettings,
} from "@/lib/ops/platform-runtime-settings-shared";

describe("isTurnstileEnforced", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    clearPlatformRuntimeSettingsCacheForTests();
  });

  function stubConfigured() {
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "");
    vi.stubEnv("TURNSTILE_SECRET", "secret");
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
  }

  it("is off when keys are missing", () => {
    vi.stubEnv("TURNSTILE_SECRET", "");
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    expect(isTurnstileEnforced()).toBe(false);
  });

  it("defaults on when configured and Ops unset", () => {
    stubConfigured();
    expect(isTurnstileEnforced()).toBe(true);
  });

  it("honors Ops kill when keys are present", () => {
    stubConfigured();
    seedPlatformRuntimeSettingsCacheForTests({
      ...emptyPlatformRuntimeSettings(),
      flags: { ...EMPTY_PLATFORM_RUNTIME_FLAGS, turnstileEnforced: false },
    });
    expect(isTurnstileEnforced()).toBe(false);
  });

  it("env hard-off wins over Ops on", () => {
    stubConfigured();
    vi.stubEnv("TURNSTILE_ENABLED", "false");
    seedPlatformRuntimeSettingsCacheForTests({
      ...emptyPlatformRuntimeSettings(),
      flags: { ...EMPTY_PLATFORM_RUNTIME_FLAGS, turnstileEnforced: true },
    });
    expect(isTurnstileEnforced()).toBe(false);
  });
});

describe("expiredTurnstilePassCookieHeader", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("expires the pass cookie without Secure on local http", () => {
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3003");
    vi.stubEnv("AUTH_URL", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "development");
    const header = expiredTurnstilePassCookieHeader();
    expect(header.startsWith(`${TURNSTILE_PASS_COOKIE}=;`)).toBe(true);
    expect(header).toContain("Max-Age=0");
    expect(header).toContain("HttpOnly");
    expect(header).not.toContain("Secure");
  });

  it("adds Secure on https production", () => {
    vi.stubEnv("NEXTAUTH_URL", "https://app.westara.io");
    vi.stubEnv("AUTH_URL", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(expiredTurnstilePassCookieHeader()).toContain("Secure");
  });

  it("appends expiry only after consume ran", async () => {
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3003");
    vi.stubEnv("AUTH_URL", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "development");
    const untouched = attachExpiredTurnstilePassCookie(new Response("ok"));
    expect(untouched.headers.getSetCookie().join(";")).not.toContain(
      TURNSTILE_PASS_COOKIE,
    );

    await runAuthRequestContext("payload.sig", async () => {
      markTurnstilePassConsumed();
      const next = attachExpiredTurnstilePassCookie(new Response("ok"));
      expect(next.headers.getSetCookie().join(";")).toContain("Max-Age=0");
    });
  });
});

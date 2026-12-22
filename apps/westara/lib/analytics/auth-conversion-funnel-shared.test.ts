import { describe, expect, it } from "vitest";

import {
  AUTH_CONVERSION_DURATION_MAX_MS,
  AUTH_CONVERSION_LAYOUT,
  authConversionSessionKey,
  buildAuthConversionTrackPayload,
  clampAuthConversionDurationMs,
} from "@/lib/analytics/auth-conversion-funnel-shared";

describe("auth conversion funnel shared", () => {
  it("uses a stable layout experiment id for the density test", () => {
    expect(AUTH_CONVERSION_LAYOUT).toBe("v2-density-split");
  });

  it("scopes session timers by surface", () => {
    expect(authConversionSessionKey("login")).toContain("login");
    expect(authConversionSessionKey("sign-up")).toContain("sign-up");
    expect(authConversionSessionKey("verify-email")).toContain("verify-email");
  });

  it("clamps duration and omits non-finite values", () => {
    expect(clampAuthConversionDurationMs(undefined)).toBeUndefined();
    expect(clampAuthConversionDurationMs(Number.NaN)).toBeUndefined();
    expect(clampAuthConversionDurationMs(-1)).toBeUndefined();
    expect(clampAuthConversionDurationMs(1500.7)).toBe(1501);
    expect(
      clampAuthConversionDurationMs(AUTH_CONVERSION_DURATION_MAX_MS + 1),
    ).toBe(AUTH_CONVERSION_DURATION_MAX_MS);
  });

  it("builds a whitelist-only track payload", () => {
    const payload = buildAuthConversionTrackPayload(
      {
        surface: "login",
        pane: "wealth",
        errorCode: "  CredentialsSignin  ",
        durationMs: AUTH_CONVERSION_DURATION_MAX_MS + 50,
      },
      undefined,
    );
    expect(payload).toEqual({
      layout: AUTH_CONVERSION_LAYOUT,
      surface: "login",
      pane: "wealth",
      durationMs: AUTH_CONVERSION_DURATION_MAX_MS,
      errorCode: "CredentialsSignin",
    });
    // Measured duration wins over props when provided.
    expect(
      buildAuthConversionTrackPayload({ surface: "sign-up" }, 420).durationMs,
    ).toBe(420);
  });
});

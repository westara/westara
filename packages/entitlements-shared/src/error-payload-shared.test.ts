import { describe, expect, it } from "vitest";

import {
  aiMonthlyLimitFallbackMessage,
  isEntitlementErrorCode,
  isEntitlementFrictionPayload,
  parseEntitlementErrorPayload,
} from "./error-payload-shared";

describe("isEntitlementErrorCode", () => {
  it("accepts only structured codes", () => {
    expect(isEntitlementErrorCode("FEATURE_LOCKED")).toBe(true);
    expect(isEntitlementErrorCode("QUOTA_EXCEEDED")).toBe(true);
    expect(isEntitlementErrorCode("AI_MONTHLY_LIMIT_REACHED")).toBe(true);
    expect(isEntitlementErrorCode("OTHER")).toBe(false);
  });
});

describe("parseEntitlementErrorPayload", () => {
  it("returns null for non-objects / empty errors", () => {
    expect(parseEntitlementErrorPayload(null)).toBeNull();
    expect(parseEntitlementErrorPayload({})).toBeNull();
    expect(parseEntitlementErrorPayload({ error: "   " })).toBeNull();
  });

  it("parses structured friction payloads", () => {
    expect(
      parseEntitlementErrorPayload({
        error: "Not available on your plan",
        code: "FEATURE_LOCKED",
        feature: "ai_chat",
      }),
    ).toEqual({
      error: "Not available on your plan",
      code: "FEATURE_LOCKED",
      feature: "ai_chat",
      quota: undefined,
    });
  });

  it("infers quota friction from plain error text", () => {
    const payload = parseEntitlementErrorPayload({
      error: "Plan limit reached for max_watchlist_items",
    });
    expect(payload?.code).toBe("QUOTA_EXCEEDED");
  });

  it("infers feature lock from plain error text", () => {
    const payload = parseEntitlementErrorPayload({
      error: "Feature not available on your plan",
    });
    expect(payload?.code).toBe("FEATURE_LOCKED");
  });

  it("accepts message alias for error string", () => {
    expect(
      parseEntitlementErrorPayload({
        message: "Quota exceeded",
        code: "QUOTA_EXCEEDED",
        quota: "max_symbols",
      }),
    ).toMatchObject({
      error: "Quota exceeded",
      code: "QUOTA_EXCEEDED",
      quota: "max_symbols",
    });
  });
});

describe("isEntitlementFrictionPayload", () => {
  it("is true only for upgrade-friction codes", () => {
    expect(
      isEntitlementFrictionPayload({
        error: "x",
        code: "FEATURE_LOCKED",
      }),
    ).toBe(true);
    expect(
      isEntitlementFrictionPayload({
        error: "x",
        code: "QUOTA_EXCEEDED",
      }),
    ).toBe(true);
    expect(isEntitlementFrictionPayload(null)).toBe(false);
  });
});

describe("AI_MONTHLY_LIMIT_REACHED", () => {
  it("is not an upgrade-friction payload", () => {
    expect(
      isEntitlementFrictionPayload(
        parseEntitlementErrorPayload({
          error: "used up",
          code: "AI_MONTHLY_LIMIT_REACHED",
        }),
      ),
    ).toBe(false);
  });

  it("fallback text names the reset date (Solo vs Family)", () => {
    const reset = new Date("2026-10-01T00:00:00.000Z");
    expect(aiMonthlyLimitFallbackMessage("user", reset)).toBe(
      "You've used up this month's AI credits. They reset on October 1, 2026. Questions? support@westara.io",
    );
    expect(aiMonthlyLimitFallbackMessage("household", reset)).toBe(
      "Your household has used up this month's AI credits. They reset on October 1, 2026. Questions? support@westara.io",
    );
  });
});

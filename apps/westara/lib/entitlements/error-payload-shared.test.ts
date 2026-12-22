import { describe, expect, it } from "vitest";

import {
  isEntitlementFrictionPayload,
  parseEntitlementErrorPayload,
} from "@/lib/entitlements/error-payload-shared";

describe("parseEntitlementErrorPayload", () => {
  it("parses structured quota errors", () => {
    const payload = parseEntitlementErrorPayload({
      error: "Plan limit reached for max_watchlist_items (10/10)",
      code: "QUOTA_EXCEEDED",
      quota: "max_watchlist_items",
    });
    expect(payload?.code).toBe("QUOTA_EXCEEDED");
    expect(payload?.quota).toBe("max_watchlist_items");
    expect(isEntitlementFrictionPayload(payload)).toBe(true);
  });

  it("parses structured feature lock errors", () => {
    const payload = parseEntitlementErrorPayload({
      error: "Feature not available on your plan: ai_chat",
      code: "FEATURE_LOCKED",
      feature: "ai_chat",
    });
    expect(payload?.code).toBe("FEATURE_LOCKED");
    expect(isEntitlementFrictionPayload(payload)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";

import {
  isLikelyCoingeckoKey,
  isLikelyFinnhubKey,
  isLikelyPolygonKey,
  maskApiKey,
} from "@/lib/captain/integrations/pricing-integration-shared";

describe("pricing integration shared", () => {
  it("masks API keys for display", () => {
    expect(maskApiKey("abcdefghijklmnop")).toMatch(/…/);
    expect(maskApiKey(null)).toBeNull();
  });

  it("validates key shapes", () => {
    expect(isLikelyPolygonKey("x".repeat(20))).toBe(true);
    expect(isLikelyPolygonKey("short")).toBe(false);
    expect(isLikelyFinnhubKey("x".repeat(24))).toBe(true);
    expect(isLikelyCoingeckoKey("cg-demo-12345678")).toBe(true);
  });
});

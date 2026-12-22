import { afterEach, describe, expect, it, vi } from "vitest";

import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";

describe("pricingUserKeysAllowed / resolvePricingCredentials SaaS", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetDeploymentModeCacheForTests();
    vi.resetModules();
  });

  it("blocks captain keys on SaaS", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    resetDeploymentModeCacheForTests();
    const { pricingUserKeysAllowed } = await import(
      "@/lib/captain/pricing/pricing-credentials"
    );
    expect(pricingUserKeysAllowed()).toBe(false);
  });

  it("allows captain keys on sovereign", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "sovereign");
    resetDeploymentModeCacheForTests();
    const { pricingUserKeysAllowed } = await import(
      "@/lib/captain/pricing/pricing-credentials"
    );
    expect(pricingUserKeysAllowed()).toBe(true);
  });

  it("resolves env-only on SaaS even if userId passed", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("POLYGON_API_KEY", "platform-polygon-key-123456");
    resetDeploymentModeCacheForTests();

    vi.doMock("@/lib/captain/profile/user-settings", () => ({
      getPricingIntegrationSettings: vi.fn(async () => ({
        polygonApiKey: "user-should-be-ignored",
        finnhubApiKey: null,
        coingeckoApiKey: null,
      })),
    }));

    const { resolvePricingCredentials } = await import(
      "@/lib/captain/pricing/pricing-credentials"
    );
    const creds = await resolvePricingCredentials("user-1");
    expect(creds.userKeysAllowed).toBe(false);
    expect(creds.polygonApiKey).toBe("platform-polygon-key-123456");
    expect(creds.sources.polygon).toBe("env");
  });
});

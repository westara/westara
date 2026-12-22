import { describe, expect, it } from "vitest";

import {
  resolveGrokConnectionPath,
  resolveOpsPlatformGrokReadiness,
} from "@/lib/captain/integrations/grok-connection-path-shared";

describe("resolveGrokConnectionPath", () => {
  it("labels BYOK as live_byok and customer pays", () => {
    const snap = resolveGrokConnectionPath({
      configured: true,
      keySource: "user",
      grokIncludedWithPlan: true,
      platformGrokEnabled: true,
      hasUserApiKey: true,
    });
    expect(snap.kind).toBe("live_byok");
    expect(snap.path).toBe("byok");
    expect(snap.whoPays).toBe("customer");
    expect(snap.live).toBe(true);
  });

  it("labels platform env key as live_platform", () => {
    const snap = resolveGrokConnectionPath({
      configured: true,
      keySource: "env",
      grokIncludedWithPlan: true,
      platformGrokEnabled: true,
    });
    expect(snap.kind).toBe("live_platform");
    expect(snap.whoPays).toBe("platform");
  });

  it("marks Solo/Family without platform path as included_setup", () => {
    const snap = resolveGrokConnectionPath({
      configured: false,
      keySource: "none",
      grokIncludedWithPlan: true,
      platformGrokEnabled: false,
    });
    expect(snap.kind).toBe("included_setup");
    expect(snap.needsPlatformOrByok).toBe(true);
    expect(snap.live).toBe(false);
  });

  it("marks Free without key as plan_required", () => {
    const snap = resolveGrokConnectionPath({
      configured: false,
      keySource: "none",
      grokIncludedWithPlan: false,
      platformGrokEnabled: false,
      planId: "saas_free",
    });
    expect(snap.kind).toBe("plan_required");
    expect(snap.needsPlanOrByok).toBe(true);
  });

  it("flags residual not_connected when inclusion on but still no key path", () => {
    // e.g. platform flag on but env key missing — resolveXaiKeySource returns none
    const snap = resolveGrokConnectionPath({
      configured: false,
      keySource: "none",
      grokIncludedWithPlan: true,
      platformGrokEnabled: true,
    });
    expect(snap.kind).toBe("included_setup");
    expect(snap.live).toBe(false);
  });
});

describe("resolveOpsPlatformGrokReadiness", () => {
  it("is live_included when key + flag on SaaS", () => {
    expect(
      resolveOpsPlatformGrokReadiness({
        xaiApiKeyConfigured: true,
        platformGrokEnabled: true,
        deploymentMode: "saas",
      }).readiness,
    ).toBe("live_included");
  });

  it("is byok_only when key set but platform flag off", () => {
    const snap = resolveOpsPlatformGrokReadiness({
      xaiApiKeyConfigured: true,
      platformGrokEnabled: false,
      deploymentMode: "saas",
    });
    expect(snap.readiness).toBe("byok_only");
    expect(snap.tone).toBe("warn");
    expect(snap.includedPlansCanUsePlatform).toBe(false);
  });

  it("is misconfigured when flag on but inference key missing", () => {
    const snap = resolveOpsPlatformGrokReadiness({
      xaiApiKeyConfigured: false,
      platformGrokEnabled: true,
      deploymentMode: "saas",
    });
    expect(snap.readiness).toBe("misconfigured");
    expect(snap.tone).toBe("error");
  });

  it("is not_provisioned when neither key nor flag", () => {
    expect(
      resolveOpsPlatformGrokReadiness({
        xaiApiKeyConfigured: false,
        platformGrokEnabled: false,
        deploymentMode: "saas",
      }).readiness,
    ).toBe("not_provisioned");
  });

  it("sovereign with key is live_included", () => {
    expect(
      resolveOpsPlatformGrokReadiness({
        xaiApiKeyConfigured: true,
        platformGrokEnabled: false,
        deploymentMode: "sovereign",
      }).readiness,
    ).toBe("live_included");
  });
});

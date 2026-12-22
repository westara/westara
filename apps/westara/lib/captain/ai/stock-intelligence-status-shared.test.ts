import { describe, expect, it } from "vitest";

import {
  radarXaiBadgeTone,
  radarXaiStatusPillTone,
  resolveRadarXaiBadgeKind,
} from "@/lib/captain/ai/stock-intelligence-status-shared";

describe("resolveRadarXaiBadgeKind", () => {
  it("labels BYOK as live_user", () => {
    expect(
      resolveRadarXaiBadgeKind({
        configured: true,
        keySource: "user",
        grokIncludedWithPlan: false,
        platformGrokEnabled: false,
      }),
    ).toBe("live_user");
  });

  it("labels platform key as live_env", () => {
    expect(
      resolveRadarXaiBadgeKind({
        configured: true,
        keySource: "env",
        grokIncludedWithPlan: true,
        platformGrokEnabled: true,
      }),
    ).toBe("live_env");
  });

  it("flags Solo/Family without platform Grok or BYOK as setup_needed", () => {
    expect(
      resolveRadarXaiBadgeKind({
        configured: false,
        keySource: "none",
        grokIncludedWithPlan: true,
        platformGrokEnabled: false,
      }),
    ).toBe("setup_needed");
  });

  it("flags Free without key as plan_required", () => {
    expect(
      resolveRadarXaiBadgeKind({
        configured: false,
        keySource: "none",
        grokIncludedWithPlan: false,
        platformGrokEnabled: false,
      }),
    ).toBe("plan_required");
  });

  it("treats included plan with platform flag but no key as setup_needed", () => {
    // Platform flag on without env key still leaves keySource none — honest setup badge.
    expect(
      resolveRadarXaiBadgeKind({
        configured: false,
        keySource: "none",
        grokIncludedWithPlan: true,
        platformGrokEnabled: true,
      }),
    ).toBe("setup_needed");
  });
});

describe("radarXaiBadgeTone", () => {
  it("maps live vs warn vs idle", () => {
    expect(radarXaiBadgeTone("live_user")).toBe("live");
    expect(radarXaiBadgeTone("live_env")).toBe("live");
    expect(radarXaiBadgeTone("setup_needed")).toBe("warn");
    expect(radarXaiBadgeTone("plan_required")).toBe("warn");
    expect(radarXaiBadgeTone("not_connected")).toBe("idle");
  });
});

describe("radarXaiStatusPillTone", () => {
  it("maps to CaptainStatusPill tones for light/dark chrome", () => {
    expect(radarXaiStatusPillTone("live_user")).toBe("ok");
    expect(radarXaiStatusPillTone("live_env")).toBe("ok");
    expect(radarXaiStatusPillTone("setup_needed")).toBe("warn");
    expect(radarXaiStatusPillTone("plan_required")).toBe("warn");
    expect(radarXaiStatusPillTone("not_connected")).toBe("idle");
  });
});

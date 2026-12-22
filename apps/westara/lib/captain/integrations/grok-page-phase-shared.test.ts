import { describe, expect, it } from "vitest";

import {
  labelForGrokPagePhase,
  resolveGrokPagePhaseKind,
} from "@/lib/captain/integrations/grok-page-phase-shared";

const labels = {
  liveYourKey: "Live · your key",
  liveIncluded: "Live · included",
  setupNeeded: "Setup needed",
  planRequired: "Plan required",
  notConnected: "Not connected",
};

describe("resolveGrokPagePhaseKind", () => {
  it("maps live paths", () => {
    expect(
      resolveGrokPagePhaseKind({
        configured: true,
        keySource: "user",
        grokIncludedWithPlan: false,
        platformGrokEnabled: false,
        hasUserApiKey: true,
      }),
    ).toBe("live_byok");
    expect(
      resolveGrokPagePhaseKind({
        configured: true,
        keySource: "env",
        grokIncludedWithPlan: true,
        platformGrokEnabled: true,
      }),
    ).toBe("live_platform");
  });

  it("maps setup and plan gaps", () => {
    expect(
      resolveGrokPagePhaseKind({
        configured: false,
        keySource: "none",
        grokIncludedWithPlan: true,
        platformGrokEnabled: false,
      }),
    ).toBe("included_setup");
    expect(
      resolveGrokPagePhaseKind({
        configured: false,
        keySource: "none",
        grokIncludedWithPlan: false,
        platformGrokEnabled: false,
      }),
    ).toBe("plan_required");
  });
});

describe("labelForGrokPagePhase", () => {
  it("returns calm labels", () => {
    expect(labelForGrokPagePhase("live_byok", labels)).toBe("Live · your key");
    expect(labelForGrokPagePhase("included_setup", labels)).toBe(
      "Setup needed",
    );
    expect(labelForGrokPagePhase("plan_required", labels)).toBe(
      "Plan required",
    );
  });
});

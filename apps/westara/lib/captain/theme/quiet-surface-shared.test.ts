import { describe, expect, it } from "vitest";

import {
  CAPTAIN_ELEVATED_PANEL_CLASS,
  CAPTAIN_QUIET_ATMOSPHERE_CLASS,
  ONBOARDING_ATMOSPHERE_CLASS,
  ONBOARDING_PANEL_CLASS,
} from "@/lib/captain/theme/quiet-surface-shared";

describe("quiet-surface-shared", () => {
  it("exports stable CSS class hooks for funnel surfaces", () => {
    expect(CAPTAIN_QUIET_ATMOSPHERE_CLASS).toBe("captain-quiet-atmosphere");
    expect(CAPTAIN_ELEVATED_PANEL_CLASS).toBe("captain-elevated-panel");
    expect(ONBOARDING_ATMOSPHERE_CLASS).toBe("onboarding-atmosphere");
    expect(ONBOARDING_PANEL_CLASS).toBe("onboarding-panel");
  });
});

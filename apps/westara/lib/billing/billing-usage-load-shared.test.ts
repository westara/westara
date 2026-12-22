import { describe, expect, it } from "vitest";

import { usageMetricsUiPhase } from "@/lib/billing/billing-usage-load-shared";

describe("billing usage load state", () => {
  it("does not treat loading as empty", () => {
    expect(usageMetricsUiPhase("loading", 0)).toBe("loading");
    expect(usageMetricsUiPhase("loading", 3)).toBe("loading");
  });

  it("does not treat error as empty", () => {
    expect(usageMetricsUiPhase("error", 0)).toBe("error");
  });

  it("shows empty only when ready with zero metrics", () => {
    expect(usageMetricsUiPhase("ready", 0)).toBe("empty");
    expect(usageMetricsUiPhase("ready", 2)).toBe("metrics");
  });
});

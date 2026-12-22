import { describe, expect, it } from "vitest";

import {
  buildOpsEffectiveModels,
  defaultOpsAiModelLabel,
} from "@/lib/ops/ai-integration-shared";
import { emptyPlatformAiRouting } from "@/lib/ops/platform-ai-routing-shared";

describe("ai-integration-shared", () => {
  it("exposes a stable default model label", () => {
    expect(defaultOpsAiModelLabel()).toBe("grok-4.7");
  });

  it("builds an effective model matrix for Ops", () => {
    const rows = buildOpsEffectiveModels(emptyPlatformAiRouting());
    expect(rows.length).toBeGreaterThanOrEqual(6);
    const pulse = rows.find((r) => r.slot === "stock_pulse");
    expect(pulse?.effectiveApiId).toBe("grok-4.7");
    expect(pulse?.source).toBe("code");
    expect(pulse?.catalogCurrent).toBe(true);
    expect(pulse?.recommendedEffort).toBe("low");
    const heavy = rows.find((r) => r.slot === "stock_heavy");
    expect(heavy?.recommendedEffort).toBe("high");
  });
});

import { describe, expect, it } from "vitest";

import {
  resolveIntelligenceModel,
  resolveStockPulseModelId,
} from "@/lib/captain/ai/ai-model-router";
import type { PlatformAiRouting } from "@/lib/ops/platform-ai-routing-shared";

describe("resolveIntelligenceModel", () => {
  it("routes budget tasks to grok-4.7 with medium effort", () => {
    const config = resolveIntelligenceModel("budget", {
      modelOverride: null,
      useHeavyForTrading: true,
    });
    expect(config.modelId).toBe("grok-4.7");
    expect(config.reasoningEffort).toBe("medium");
  });

  it("keeps a saved grok-4.6 budget pin on the code flagship", () => {
    const config = resolveIntelligenceModel(
      "budget",
      { modelOverride: "grok-4.20-reasoning", useHeavyForTrading: false },
      {
        platform: {
          models: { budget_intelligence: "grok-4.6" },
          aliases: {},
          catalogExtras: [],
          notes: null,
        },
      },
    );
    expect(config.modelId).toBe("grok-4.7");
    expect(config.reasoningEffort).toBe("medium");
  });

  it("defaults stock tasks to grok-4.7 medium (Heavy is opt-in)", () => {
    const config = resolveIntelligenceModel("stock", {
      modelOverride: null,
      useHeavyForTrading: false,
    });
    expect(config.modelId).toBe("grok-4.7");
    expect(config.reasoningEffort).toBe("medium");
  });

  it("routes stock tasks to grok-4.7 high when Heavy is enabled", () => {
    const config = resolveIntelligenceModel("stock", {
      modelOverride: null,
      useHeavyForTrading: true,
    });
    expect(config.modelId).toBe("grok-4.7");
    expect(config.reasoningEffort).toBe("high");
  });

  it("normalizes legacy heavy override to multi-agent API id", () => {
    const config = resolveIntelligenceModel("stock", {
      modelOverride: "grok-4-heavy",
      useHeavyForTrading: false,
    });
    expect(config.modelId).toBe("grok-4.20-multi-agent-0309");
    expect(config.reasoningEffort).toBe("medium");
  });

  it("normalizes short reasoning override without effort", () => {
    const config = resolveIntelligenceModel("stock", {
      modelOverride: "grok-4.20-reasoning",
      useHeavyForTrading: false,
    });
    expect(config.modelId).toBe("grok-4.20-0309-reasoning");
    expect(config.reasoningEffort).toBeUndefined();
  });

  it("honors platform stock_intelligence override", () => {
    const platform: PlatformAiRouting = {
      models: { stock_intelligence: "grok-4.3" },
      aliases: {},
      catalogExtras: [],
      notes: null,
    };
    const config = resolveIntelligenceModel(
      "stock",
      { modelOverride: null, useHeavyForTrading: false },
      { platform },
    );
    expect(config.modelId).toBe("grok-4.3");
  });

  it("honors platform stock_heavy override", () => {
    const platform: PlatformAiRouting = {
      models: { stock_heavy: "grok-4.20-multi-agent-0309" },
      aliases: {},
      catalogExtras: [],
      notes: null,
    };
    const config = resolveIntelligenceModel(
      "stock",
      { modelOverride: null, useHeavyForTrading: true },
      { platform },
    );
    expect(config.modelId).toBe("grok-4.20-multi-agent-0309");
    expect(config.reasoningEffort).toBe("high");
  });
});

describe("resolveStockPulseModelId", () => {
  it("uses grok-4.7 for pulse by default and demotes heavy overrides", () => {
    expect(resolveStockPulseModelId({ modelOverride: null })).toBe("grok-4.7");
    expect(
      resolveStockPulseModelId({ modelOverride: "grok-4.20-reasoning" }),
    ).toBe("grok-4.7");
    expect(resolveStockPulseModelId({ modelOverride: "grok-4-heavy" })).toBe(
      "grok-4.7",
    );
  });

  it("keeps a grok-4.5 pulse override (not a cost demotion)", () => {
    expect(resolveStockPulseModelId({ modelOverride: "grok-4.5" })).toBe(
      "grok-4.5",
    );
  });

  it("uses platform pulse override when set", () => {
    const platform: PlatformAiRouting = {
      models: { stock_pulse: "grok-4.3" },
      aliases: {},
      catalogExtras: [],
      notes: null,
    };
    expect(
      resolveStockPulseModelId({ modelOverride: "grok-4.5" }, platform),
    ).toBe("grok-4.3");
  });
});

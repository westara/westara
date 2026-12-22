import { describe, expect, it } from "vitest";

import {
  aiTaskModelSlot,
  reasoningEffortForTaskModel,
} from "@/lib/captain/ai/ai-task-registry";

describe("aiTaskModelSlot", () => {
  it("maps AIS leftover suggest onto the rules slot", () => {
    expect(aiTaskModelSlot("bank_ais_map_suggest")).toBe(
      "budget_rules_suggest",
    );
  });

  it("maps Heavy trading onto stock_heavy", () => {
    expect(
      aiTaskModelSlot("stock_intelligence", { useHeavyForTrading: true }),
    ).toBe("stock_heavy");
    expect(aiTaskModelSlot("stock_intelligence")).toBe("stock_intelligence");
  });
});

describe("reasoningEffortForTaskModel", () => {
  it("sends slot effort on grok-4.7 and grok-4.6", () => {
    expect(reasoningEffortForTaskModel("grok-4.7", "chat")).toBe("low");
    expect(reasoningEffortForTaskModel("grok-4.6", "chat")).toBe("low");
    expect(reasoningEffortForTaskModel("grok-4.6", "insights")).toBe("low");
    expect(reasoningEffortForTaskModel("grok-4.6", "stock_pulse")).toBe("low");
    expect(reasoningEffortForTaskModel("grok-4.6", "bank_csv")).toBe("low");
    expect(
      reasoningEffortForTaskModel("grok-4.6", "budget_rules_suggest"),
    ).toBe("low");
    expect(
      reasoningEffortForTaskModel("grok-4.6", "bank_ais_map_suggest"),
    ).toBe("low");
    expect(reasoningEffortForTaskModel("grok-4.6", "budget_intelligence")).toBe(
      "medium",
    );
    expect(reasoningEffortForTaskModel("grok-4.6", "stock_intelligence")).toBe(
      "medium",
    );
    expect(
      reasoningEffortForTaskModel("grok-4.6", "stock_intelligence", {
        useHeavyForTrading: true,
      }),
    ).toBe("high");
  });

  it("omits effort on 4.20 reasoning and 4.3", () => {
    expect(
      reasoningEffortForTaskModel("grok-4.20-0309-reasoning", "chat"),
    ).toBeUndefined();
    expect(
      reasoningEffortForTaskModel("grok-4.3", "budget_intelligence"),
    ).toBeUndefined();
  });
});

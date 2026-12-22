import { describe, expect, it } from "vitest";

import {
  isAiUsageAdminUser,
  parseAdminUserIds,
  parseAiFailureMetadata,
  parseAiUsageMetadata,
} from "@/lib/captain/ai/ai-usage-admin-shared";

describe("parseAdminUserIds", () => {
  it("parses comma-separated UUIDs", () => {
    const ids = parseAdminUserIds(" user-1 , user-2,, ");
    expect([...ids]).toEqual(["user-1", "user-2"]);
  });

  it("returns empty set when unset", () => {
    expect(parseAdminUserIds(undefined).size).toBe(0);
  });
});

describe("isAiUsageAdminUser", () => {
  it("matches configured operator ids", () => {
    const ids = parseAdminUserIds("captain-ops");
    expect(isAiUsageAdminUser("captain-ops", ids)).toBe(true);
    expect(isAiUsageAdminUser("other", ids)).toBe(false);
  });
});

describe("parseAiUsageMetadata", () => {
  it("defaults legacy rows to chat with one credit", () => {
    expect(parseAiUsageMetadata({ provider: "xai" })).toEqual({
      task: "chat",
      model: "unknown",
      estimatedCredits: 1,
      modelCostEstimateCredits: 1,
      softFail: false,
      telemetry: {},
    });
  });

  it("reads instrumented metadata", () => {
    expect(
      parseAiUsageMetadata({
        task: "bank_csv",
        model: "grok-4.3",
        estimatedCredits: 3,
      }),
    ).toEqual({
      task: "bank_csv",
      model: "grok-4.3",
      estimatedCredits: 3,
      modelCostEstimateCredits: 3,
      softFail: false,
      telemetry: {},
    });
  });

  it("reads soft-fail metadata", () => {
    expect(
      parseAiUsageMetadata({
        task: "insights",
        model: "grok-4.20-non-reasoning",
        estimatedCredits: 1,
        softFail: true,
      }),
    ).toEqual({
      task: "insights",
      model: "grok-4.20-non-reasoning",
      estimatedCredits: 1,
      modelCostEstimateCredits: 1,
      softFail: true,
      telemetry: {},
    });
  });
});

describe("parseAiUsageMetadata billed vs telemetry", () => {
  it("billed credits come from billedCredits; model cost est. is separate", () => {
    const parsed = parseAiUsageMetadata({
      task: "chat",
      model: "grok-4-heavy",
      billedCredits: 1,
      modelCostEstimateCredits: 5,
    });
    expect(parsed.estimatedCredits).toBe(1);
    expect(parsed.modelCostEstimateCredits).toBe(5);
  });

  it("legacy heavy chat: billed = task weight 1, model cost est. = old 5", () => {
    const parsed = parseAiUsageMetadata({
      task: "chat",
      model: "grok-4-heavy",
      estimatedCredits: 5,
    });
    expect(parsed.estimatedCredits).toBe(1);
    expect(parsed.modelCostEstimateCredits).toBe(5);
  });
});

describe("parseAiFailureMetadata", () => {
  it("reads failure rows with error kind", () => {
    expect(
      parseAiFailureMetadata({
        task: "insights",
        model: "grok-4.20-non-reasoning",
        errorKind: "no_credits",
        ok: false,
      }),
    ).toEqual({
      task: "insights",
      model: "grok-4.20-non-reasoning",
      errorKind: "no_credits",
    });
  });

  it("defaults unknown failure metadata", () => {
    expect(parseAiFailureMetadata(null)).toEqual({
      task: "chat",
      model: "unknown",
      errorKind: "unknown",
    });
  });
});

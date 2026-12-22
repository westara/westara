import { describe, expect, it } from "vitest";

import {
  buildXaiProviderOptions,
  classifyEntitlementErrorPayload,
  classifyXaiErrorMessage,
  grokErrorContextFromStatus,
  isCodeOwnedFlagshipPin,
  isValidXaiApiKey,
  isValidXaiModelId,
  isXaiFlagshipModelId,
  labelForXaiModel,
  maskXaiApiKey,
  normalizeXaiModelId,
  supportsXaiReasoningEffort,
  XAI_MODEL_OPTIONS,
  xaiErrorGuidance,
} from "@/lib/captain/integrations/xai-integration-shared";

describe("isValidXaiModelId", () => {
  it("accepts known Grok model ids", () => {
    for (const option of XAI_MODEL_OPTIONS) {
      expect(isValidXaiModelId(option.id)).toBe(true);
    }
    expect(isValidXaiModelId("grok-unknown")).toBe(false);
  });
});

describe("labelForXaiModel", () => {
  it("returns friendly labels for catalog models", () => {
    expect(labelForXaiModel("grok-4.7")).toBe("Grok 4.7");
    expect(labelForXaiModel("grok-4.6")).toBe("Grok 4.6");
    expect(labelForXaiModel("grok-4.20-non-reasoning")).toBe("Fast (4.20)");
    expect(labelForXaiModel("grok-4.20-0309-non-reasoning")).toBe(
      "Fast (4.20)",
    );
    expect(labelForXaiModel("custom-model")).toBe("custom-model");
  });
});

describe("normalizeXaiModelId + reasoningEffort gate", () => {
  it("maps UI / legacy ids to live API model ids", () => {
    expect(normalizeXaiModelId("grok-4-heavy")).toBe(
      "grok-4.20-multi-agent-0309",
    );
    expect(normalizeXaiModelId("grok-4.20-reasoning")).toBe(
      "grok-4.20-0309-reasoning",
    );
    expect(normalizeXaiModelId("grok-4.20-non-reasoning")).toBe(
      "grok-4.20-0309-non-reasoning",
    );
    expect(normalizeXaiModelId("grok-4.5")).toBe("grok-4.5");
    expect(normalizeXaiModelId("grok-4.7")).toBe("grok-4.7");
    expect(normalizeXaiModelId("grok-4.6")).toBe("grok-4.6");
    expect(isXaiFlagshipModelId("grok-4.7")).toBe(true);
    expect(isXaiFlagshipModelId("grok-4.6")).toBe(false);
    expect(isCodeOwnedFlagshipPin("grok-4.7")).toBe(true);
    expect(isCodeOwnedFlagshipPin("grok-4.6")).toBe(true);
    expect(isCodeOwnedFlagshipPin("grok-4.5")).toBe(false);
    expect(isCodeOwnedFlagshipPin("grok-4.20-0309-non-reasoning")).toBe(false);
  });

  it("only enables reasoningEffort for 4.7, 4.6, 4.5, and multi-agent", () => {
    expect(supportsXaiReasoningEffort("grok-4.7")).toBe(true);
    expect(supportsXaiReasoningEffort("grok-4.6")).toBe(true);
    expect(supportsXaiReasoningEffort("grok-4.5")).toBe(true);
    expect(supportsXaiReasoningEffort("grok-4-heavy")).toBe(true);
    expect(supportsXaiReasoningEffort("grok-4.20-0309-reasoning")).toBe(false);
    expect(supportsXaiReasoningEffort("grok-4.20-reasoning")).toBe(false);
    expect(supportsXaiReasoningEffort("grok-4.3")).toBe(false);
    expect(supportsXaiReasoningEffort("grok-4.20-non-reasoning")).toBe(false);
  });

  it("always sends store:false and omits reasoningEffort when the model rejects it", () => {
    expect(buildXaiProviderOptions("grok-4.20-0309-reasoning", "high")).toEqual(
      { xai: { store: false } },
    );
    expect(
      buildXaiProviderOptions("grok-4.20-0309-non-reasoning", "low"),
    ).toEqual({ xai: { store: false } });
    expect(buildXaiProviderOptions("grok-4.20-0309-reasoning")).toEqual({
      xai: { store: false },
    });
    expect(buildXaiProviderOptions("grok-4.6", null)).toEqual({
      xai: { store: false },
    });
    expect(buildXaiProviderOptions("grok-4.5", "high")).toEqual({
      xai: { store: false, reasoningEffort: "high" },
    });
    expect(buildXaiProviderOptions("grok-4.6", "low")).toEqual({
      xai: { store: false, reasoningEffort: "low" },
    });
    expect(buildXaiProviderOptions("grok-4.7", "low")).toEqual({
      xai: { store: false, reasoningEffort: "low" },
    });
  });
});

describe("xAI API key helpers", () => {
  it("validates and masks captain keys", () => {
    expect(isValidXaiApiKey("xai-short")).toBe(false);
    expect(isValidXaiApiKey("xai-abcdefghijklmnopqrst")).toBe(true);
    expect(maskXaiApiKey("xai-abcdefghijklmnopqrst")).toBe("xai-…qrst");
  });
});

describe("classifyXaiErrorMessage", () => {
  it("maps credit and key failures", () => {
    expect(classifyXaiErrorMessage("permission-denied: no credits")).toBe(
      "no_credits",
    );
    expect(classifyXaiErrorMessage("No xAI API key configured")).toBe("no_key");
    expect(classifyXaiErrorMessage("Incorrect API key")).toBe("invalid_key");
  });

  it("maps plan entitlement failures", () => {
    expect(
      classifyXaiErrorMessage("Feature not available on your plan: ai_chat"),
    ).toBe("plan_locked");
  });

  it("maps household setup separately from plan lock", () => {
    expect(
      classifyXaiErrorMessage("Complete household setup to use this feature."),
    ).toBe("household_required");
  });

  it("maps monthly plan quota separately from daily cap", () => {
    expect(
      classifyXaiErrorMessage(
        "Plan limit reached for max_ai_messages_month (200/200)",
      ),
    ).toBe("monthly_cap");
  });
});

describe("classifyEntitlementErrorPayload", () => {
  it("uses structured codes and quotas", () => {
    expect(
      classifyEntitlementErrorPayload({
        code: "QUOTA_EXCEEDED",
        error: "Plan limit reached for max_ai_messages_month (200/200)",
        quota: "max_ai_messages_month",
      }),
    ).toBe("monthly_cap");
    expect(
      classifyEntitlementErrorPayload({
        code: "FEATURE_LOCKED",
        error: "Complete household setup to use this feature.",
        feature: "ai_chat",
      }),
    ).toBe("household_required");
    expect(
      classifyEntitlementErrorPayload({
        code: "FEATURE_LOCKED",
        error: "Feature not available on your plan: ai_chat",
        feature: "ai_chat",
      }),
    ).toBe("plan_locked");
  });
});

describe("grokErrorContextFromStatus", () => {
  it("maps integration status fields for error cards", () => {
    expect(
      grokErrorContextFromStatus({
        grokIncludedWithPlan: true,
        platformGrokEnabled: false,
        planId: "saas_pro",
      }),
    ).toEqual({
      grokIncludedWithPlan: true,
      platformGrokEnabled: false,
      planId: "saas_pro",
    });
  });
});

describe("xaiErrorGuidance", () => {
  it("prioritizes plan inclusion for Pro households without keys", () => {
    const guidance = xaiErrorGuidance("no_key", "Alex", {
      grokIncludedWithPlan: true,
      planId: "saas_pro",
    });
    expect(guidance.title).toContain("Included");
    expect(guidance.message).toContain("data processing agreement");
    expect(guidance.primaryHref).toBe("/settings/integrations#intelligence");
  });

  it("routes Free plan captains to upgrade", () => {
    const guidance = xaiErrorGuidance("no_key", "Alex", {
      planId: "saas_free",
    });
    expect(guidance.title).toContain("Free");
    expect(guidance.primaryHref).toContain("billing");
  });

  it("encourages upgrade for plan-locked Grok chat", () => {
    const guidance = xaiErrorGuidance("plan_locked", "Alex");
    expect(guidance.title).toContain("Solo");
    expect(guidance.message).toContain("Free");
    expect(guidance.primaryLabel).toContain("plans");
  });

  it("routes household setup to household settings", () => {
    const guidance = xaiErrorGuidance("household_required", "Alex");
    expect(guidance.primaryHref).toBe("/settings/household");
    expect(guidance.title).toContain("household");
  });

  it("routes personal-key credit errors to hub when plan includes Grok", () => {
    const guidance = xaiErrorGuidance("no_credits", "Alex", {
      grokIncludedWithPlan: true,
      platformGrokEnabled: false,
    });
    expect(guidance.primaryLabel).toContain("Grok status");
    expect(guidance.message).toContain("personal xAI key");
  });
});

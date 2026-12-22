import { describe, expect, it } from "vitest";

import { resolveInitialPromptSendDecision } from "@/lib/captain/ai/ai-assistant-initial-prompt-shared";
import type { XaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration-shared";

const LIVE_BYOK: XaiIntegrationStatus = {
  modelOverride: null,
  useHeavyForTrading: false,
  configured: true,
  keySource: "user",
  apiKeyMasked: "xai-…abcd",
  hasUserApiKey: true,
  modelId: "grok-4.6",
  envModelId: "grok-4.6",
  dailyLimit: 80,
  dailyUsed: 0,
  hasConversation: false,
  conversationUpdatedAt: null,
  planId: "saas_pro",
  grokIncludedWithPlan: true,
  platformGrokEnabled: true,
};

const NOT_CONNECTED: XaiIntegrationStatus = {
  ...LIVE_BYOK,
  configured: false,
  keySource: "none",
  hasUserApiKey: false,
  apiKeyMasked: null,
};

const base = {
  planLocked: false,
  demoMode: false,
  hasDraft: false,
  promptText: "Explain my savings rate",
  xaiStatus: LIVE_BYOK as XaiIntegrationStatus | null,
  disclosureAcked: true,
  xaiStatusFetchSettled: true,
  promptNonce: 1,
  lastSentPromptNonce: 0,
};

describe("resolveInitialPromptSendDecision", () => {
  it("waits for xAI status before sending", () => {
    expect(
      resolveInitialPromptSendDecision({
        ...base,
        xaiStatus: null,
        xaiStatusFetchSettled: false,
      }),
    ).toBe("wait_for_status");
  });

  it("prefills when xAI status fetch failed", () => {
    expect(
      resolveInitialPromptSendDecision({
        ...base,
        xaiStatus: null,
        xaiStatusFetchSettled: true,
      }),
    ).toBe("prefill_only");
  });

  it("prefills without send when Grok is not live", () => {
    expect(
      resolveInitialPromptSendDecision({
        ...base,
        xaiStatus: NOT_CONNECTED,
      }),
    ).toBe("prefill_only");
  });

  it("sends when Grok is live", () => {
    expect(resolveInitialPromptSendDecision(base)).toBe("send");
  });

  it("skips auto-send when plan-locked", () => {
    expect(
      resolveInitialPromptSendDecision({
        ...base,
        planLocked: true,
      }),
    ).toBe("skip");
  });

  it("skips duplicate send for the same nonce", () => {
    expect(
      resolveInitialPromptSendDecision({
        ...base,
        lastSentPromptNonce: 1,
      }),
    ).toBe("skip");
  });

  it("prefills disclosure before first send", () => {
    expect(
      resolveInitialPromptSendDecision({
        ...base,
        disclosureAcked: false,
      }),
    ).toBe("prefill_disclosure");
  });

  it("auto-sends demo replies offline", () => {
    expect(
      resolveInitialPromptSendDecision({
        ...base,
        demoMode: true,
      }),
    ).toBe("send_demo");
  });
});

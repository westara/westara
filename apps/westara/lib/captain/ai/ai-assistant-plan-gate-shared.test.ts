import { describe, expect, it } from "vitest";

import {
  isAiChatPlanLocked,
  resolveAiAssistantGateUi,
} from "@/lib/captain/ai/ai-assistant-plan-gate-shared";

describe("isAiChatPlanLocked", () => {
  it("locks when the plan lacks ai_chat", () => {
    expect(
      isAiChatPlanLocked({ hasAiChatFeature: false, demoMode: false }),
    ).toBe(true);
  });

  it("unlocks when ai_chat is included", () => {
    expect(
      isAiChatPlanLocked({ hasAiChatFeature: true, demoMode: false }),
    ).toBe(false);
  });

  it("allows demo mode even without ai_chat", () => {
    expect(
      isAiChatPlanLocked({ hasAiChatFeature: false, demoMode: true }),
    ).toBe(false);
  });
});

describe("resolveAiAssistantGateUi", () => {
  it("disables compose and auto-prompt when plan-locked", () => {
    const ui = resolveAiAssistantGateUi({
      hasAiChatFeature: false,
      demoMode: false,
    });
    expect(ui.planLocked).toBe(true);
    expect(ui.allowSend).toBe(false);
    expect(ui.allowAutoPrompt).toBe(false);
    expect(ui.showComposer).toBe(false);
    expect(ui.promptsInteractive).toBe(false);
  });

  it("allows clear of existing history while locked", () => {
    const ui = resolveAiAssistantGateUi({
      hasAiChatFeature: false,
      demoMode: false,
      hasMessages: true,
    });
    expect(ui.allowClear).toBe(true);
    expect(ui.showComposer).toBe(false);
  });

  it("does not allow clear while busy", () => {
    const ui = resolveAiAssistantGateUi({
      hasAiChatFeature: true,
      demoMode: false,
      hasMessages: true,
      isBusy: true,
    });
    expect(ui.allowClear).toBe(false);
    expect(ui.allowSend).toBe(false);
  });

  it("opens full chat UI when entitled", () => {
    const ui = resolveAiAssistantGateUi({
      hasAiChatFeature: true,
      demoMode: false,
      hasMessages: false,
    });
    expect(ui.planLocked).toBe(false);
    expect(ui.allowSend).toBe(true);
    expect(ui.allowAutoPrompt).toBe(true);
    expect(ui.showComposer).toBe(true);
    expect(ui.promptsInteractive).toBe(true);
    expect(ui.allowClear).toBe(false);
  });

  it("keeps demo mode fully interactive without ai_chat", () => {
    const ui = resolveAiAssistantGateUi({
      hasAiChatFeature: false,
      demoMode: true,
    });
    expect(ui.planLocked).toBe(false);
    expect(ui.showComposer).toBe(true);
    expect(ui.allowSend).toBe(true);
  });
});

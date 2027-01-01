/**
 * @vitest-environment happy-dom
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { XaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration-shared";

const LIVE: XaiIntegrationStatus = {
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

const sendMessage = vi.hoisted(() => vi.fn());
const disclosureAcked = vi.hoisted(() => ({ value: true }));

vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    messages: [],
    sendMessage,
    status: "ready",
    setMessages: vi.fn(),
    error: null,
    clearError: vi.fn(),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => {
    const translate = (key: string) => key;
    return Object.assign(translate, {
      raw: (key: string) => {
        if (
          key === "suggestedPrompts" ||
          key === "suggestedPromptsRecap" ||
          key === "starters" ||
          key === "followUps"
        ) {
          return [];
        }
        if (key === "demoReplies") {
          return { default: "demo", overweight: "demo", momentum: "demo" };
        }
        if (key === "modeBadge") return {};
        return `{${key}}`;
      },
    });
  },
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement("a", { href }, children),
}));

vi.mock("@/hooks/use-bridge-setup-progress", () => ({
  useBridgeSetupProgress: () => ({ data: undefined }),
}));

vi.mock("@/hooks/use-entitlements", () => ({
  useHasFeature: vi.fn(() => true),
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("@/hooks/use-mobile-form-sheet-keyboard-layout", () => ({
  useMobileFormSheetKeyboardLayout: () => ({
    maxHeightPx: null,
    bottomPx: 0,
  }),
}));

vi.mock("@/components/captain/household/household-person-filter-chip", () => ({
  useHouseholdPersonFilterLabel: () => "Everyone",
}));

vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({ categoryLabel: (c: string) => c }),
}));

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({
    toastCaptainError: vi.fn(),
    localizeError: (m: string) => m,
  }),
}));

vi.mock(
  "@/components/captain/intelligence/ai-recategorize-confirm-sheet",
  () => ({
    AiRecategorizeConfirmSheet: () => null,
  }),
);

vi.mock("@/components/captain/intelligence/ai-insights-panel", () => ({
  AiInsightsPanel: () => null,
}));

vi.mock("@/components/captain/plan-upgrade-rescue-card", () => ({
  PlanUpgradeRescueCard: () => null,
}));

vi.mock("@/lib/captain/ai/ai-assistant-shared", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/captain/ai/ai-assistant-shared")
    >();
  return {
    ...actual,
    readAskWestaraDisclosureAck: () => disclosureAcked.value,
    writeAskWestaraDisclosureAck: vi.fn(() => {
      disclosureAcked.value = true;
    }),
  };
});

vi.mock(
  "@/lib/captain/integrations/xai-integration-shared",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/lib/captain/integrations/xai-integration-shared")
      >();
    return {
      ...actual,
      isGrokDemoModeEnabled: () => false,
    };
  },
);

import { AiAssistantSheet } from "@/components/captain/intelligence/ai-assistant-sheet";
import { useHasFeature } from "@/hooks/use-entitlements";
import { resolveInitialPromptSendDecision } from "@/lib/captain/ai/ai-assistant-initial-prompt-shared";

function createSessionStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

type SheetProps = {
  open: boolean;
  initialPrompt?: string | null;
  promptNonce?: number;
  onPromptConsumed?: () => void;
};

function mountSheet(props: SheetProps): {
  root: Root;
  container: HTMLDivElement;
} {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  root.render(
    createElement(AiAssistantSheet, {
      open: props.open,
      onOpenChange: () => undefined,
      initialPrompt: props.initialPrompt ?? null,
      promptNonce: props.promptNonce ?? 0,
      onPromptConsumed: props.onPromptConsumed,
      actorUserId: "user-test",
      householdId: "hh-test",
      memberCount: 1,
    }),
  );
  return { root, container };
}

async function flushEffects() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("AiAssistantSheet Explain auto-send", () => {
  beforeEach(() => {
    sendMessage.mockClear();
    disclosureAcked.value = true;
    vi.mocked(useHasFeature).mockReturnValue(true);
    vi.stubGlobal("sessionStorage", createSessionStorageMock());
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/settings/integrations/xai")) {
          return {
            ok: true,
            json: async () => ({ status: LIVE }),
          } as Response;
        }
        return { ok: false, json: async () => ({}) } as Response;
      }),
    );
  });

  afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("sends exactly once per tap through re-render and remount", async () => {
    const onConsumed = vi.fn();
    const first = mountSheet({
      open: true,
      initialPrompt: "Explain my savings rate",
      promptNonce: 1,
      onPromptConsumed: onConsumed,
    });

    await flushEffects();
    await flushEffects();

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({
      text: "Explain my savings rate",
    });
    expect(onConsumed).toHaveBeenCalledTimes(1);

    first.root.render(
      createElement(AiAssistantSheet, {
        open: true,
        onOpenChange: () => undefined,
        initialPrompt: "Explain my savings rate",
        promptNonce: 1,
        onPromptConsumed: onConsumed,
        actorUserId: "user-test",
        householdId: "hh-test",
        memberCount: 1,
      }),
    );
    await flushEffects();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    vi.mocked(useHasFeature).mockReturnValue(false);
    first.root.render(
      createElement(AiAssistantSheet, {
        open: true,
        onOpenChange: () => undefined,
        initialPrompt: "Explain my savings rate",
        promptNonce: 1,
        actorUserId: "user-test",
        householdId: "hh-test",
        memberCount: 1,
      }),
    );
    await flushEffects();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    vi.mocked(useHasFeature).mockReturnValue(true);
    first.root.render(
      createElement(AiAssistantSheet, {
        open: true,
        onOpenChange: () => undefined,
        initialPrompt: "Explain my savings rate",
        promptNonce: 1,
        actorUserId: "user-test",
        householdId: "hh-test",
        memberCount: 1,
      }),
    );
    await flushEffects();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    first.root.unmount();
    first.container.remove();

    const remount = mountSheet({
      open: true,
      initialPrompt: null,
      promptNonce: 0,
    });
    await flushEffects();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    remount.root.unmount();
    remount.container.remove();
  });

  it("sends exactly once after privacy ack and clears the composer", async () => {
    disclosureAcked.value = false;

    mountSheet({
      open: true,
      initialPrompt: "Explain my savings rate",
      promptNonce: 3,
    });

    await flushEffects();
    await flushEffects();

    expect(sendMessage).not.toHaveBeenCalled();
    const composer = document.getElementById(
      "captain-ai-message",
    ) as HTMLTextAreaElement;
    expect(composer?.value).toBe("Explain my savings rate");
    expect(
      document.querySelector('[data-testid="ask-westara-disclosure"]'),
    ).not.toBeNull();

    const ackButton = document.querySelector(
      '[data-testid="ask-westara-disclosure"] button',
    ) as HTMLButtonElement;
    await act(async () => {
      ackButton.click();
    });
    await flushEffects();

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({
      text: "Explain my savings rate",
    });
    expect(composer.value).toBe("");
  });

  it("clears pending Explain when the sheet closes before send", async () => {
    disclosureAcked.value = false;

    const slowFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          setTimeout(
            () =>
              resolve({
                ok: true,
                json: async () => ({ status: LIVE }),
              } as Response),
            50,
          );
        }),
    );
    vi.stubGlobal("fetch", slowFetch);

    const first = mountSheet({
      open: true,
      initialPrompt: "Explain my runway",
      promptNonce: 2,
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(sendMessage).not.toHaveBeenCalled();

    first.root.render(
      createElement(AiAssistantSheet, {
        open: false,
        onOpenChange: () => undefined,
        initialPrompt: "Explain my runway",
        promptNonce: 2,
        actorUserId: "user-test",
        householdId: "hh-test",
        memberCount: 1,
      }),
    );
    await flushEffects();

    first.root.render(
      createElement(AiAssistantSheet, {
        open: true,
        onOpenChange: () => undefined,
        initialPrompt: null,
        promptNonce: 0,
        actorUserId: "user-test",
        householdId: "hh-test",
        memberCount: 1,
      }),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(sendMessage).not.toHaveBeenCalled();
    first.root.unmount();
    first.container.remove();
  });
});

describe("resolveInitialPromptSendDecision", () => {
  it("waits for disclosure ack then sends once", () => {
    expect(
      resolveInitialPromptSendDecision({
        planLocked: false,
        demoMode: false,
        hasDraft: false,
        promptText: "Explain my runway",
        xaiStatus: LIVE,
        disclosureAcked: false,
        xaiStatusFetchSettled: true,
        promptNonce: 2,
        lastSentPromptNonce: 0,
      }),
    ).toBe("prefill_disclosure");

    expect(
      resolveInitialPromptSendDecision({
        planLocked: false,
        demoMode: false,
        hasDraft: false,
        promptText: "Explain my runway",
        xaiStatus: LIVE,
        disclosureAcked: true,
        xaiStatusFetchSettled: true,
        promptNonce: 2,
        lastSentPromptNonce: 0,
      }),
    ).toBe("send");
  });
});

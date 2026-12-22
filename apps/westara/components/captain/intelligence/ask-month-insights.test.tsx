import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const insightsCopy = {
  summary: "Summary",
  poweredByGrok: "KI",
  localAnalysis: "Local",
  copySummary: "Copy",
  summaryCopied: "Copied",
  emptyTitle: "Empty",
  emptyDescription: "No insights",
  regenerating: "…",
  regeneratingScope: (s: string) => `… ${s}`,
  insightsUpdatedGrok: "Updated",
  insightsUpdatedLocal: "Updated local",
  unavailableTitle: "Unavailable",
  quotaDescription: "Quota",
  openIntegrations: "Integrations",
  tryAgain: "Retry",
  quotaMessage: "Quota message",
  viewUsage: "Usage",
  copyInsight: (t: string) => `Copy ${t}`,
  insightCopied: "Copied",
};

vi.mock("@/hooks/use-ai-insights-copy", () => ({
  useAiInsightsCopy: () => insightsCopy,
}));

vi.mock("@/hooks/use-ai-insight-scope-labels", () => ({
  useAiInsightScopeLabels: () => ({ budget: "Budget" }),
}));

vi.mock("@/hooks/use-ai-assistant-copy", () => ({
  useAiAssistantCopy: () => ({
    feedback: {
      up: "Up",
      down: "Down",
      thanks: "Thanks",
      wrongBecause: "Why",
      reasons: {
        wrong_number: "Numbers",
        wrong_scope: "Scope",
        not_helpful: "Not helpful",
        other: "Other",
      },
    },
  }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: () => (key: string) => (key === "aiTag" ? "KI" : key),
}));

vi.mock("@/hooks/use-ai-insights", () => ({
  useAiInsights: () => ({
    insights: {
      headline: "Headline text",
      cards: [
        {
          id: "c1",
          tone: "neutral",
          title: "Card",
          summary: "Summary line",
          actions: [],
        },
      ],
      source: "grok",
      feedbackFingerprint: "abc12345",
    },
    loading: false,
    error: null,
    quotaHit: false,
    isInitialLoad: false,
    isRegenerating: false,
    retry: () => undefined,
  }),
}));

import { AiInsightsPanel } from "@/components/captain/intelligence/ai-insights-panel";

describe("Ask month insights", () => {
  it("renders KI label on model-generated insights", () => {
    const html = renderToStaticMarkup(
      createElement(AiInsightsPanel, {
        request: { scope: "budget", year: 2026, month: 3 },
        onFollowUp: () => undefined,
        onNavigate: () => undefined,
        testId: "ask-westara-month-insights",
      }),
    );
    expect(html).toContain('data-testid="ask-westara-month-insights"');
    expect(html).toContain('data-ai-generated="true"');
    expect(html).toContain('data-slot="ai-generated-tag"');
    expect(html).toContain(">KI<");
    expect(html).toContain("ai-insight-card__feedback");
    expect(html).toContain('aria-label="Up"');
  });
});

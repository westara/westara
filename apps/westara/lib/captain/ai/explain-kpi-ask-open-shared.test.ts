import { describe, expect, it } from "vitest";

import { buildExplainKpiAskOpenDetail } from "@/lib/captain/ai/explain-kpi-ask-open-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

const COPY = EN_FAMILY_WEALTH_COPY_EXPORT;

describe("buildExplainKpiAskOpenDetail", () => {
  const context = {
    topic: "savings-rate" as const,
    rate: 18,
    income: 9000,
    consumption: 7380,
    windowDays: 90,
  };

  it("auto-sends with chat context when ai_chat is entitled", () => {
    const detail = buildExplainKpiAskOpenDetail({
      context,
      copy: COPY,
      formatLocale: "de-DE",
      currency: "EUR",
      hasAiChatFeature: true,
    });
    expect(detail.surface).toBe("ask");
    expect(detail.context?.mode).toBeTruthy();
    expect(detail.initialPrompt).toBeTruthy();
    expect(detail.initialDraft).toBeUndefined();
  });

  it("opens Ask without a prompt when plan-locked (opt-out / no ai_chat)", () => {
    const detail = buildExplainKpiAskOpenDetail({
      context,
      copy: COPY,
      formatLocale: "de-DE",
      currency: "EUR",
      hasAiChatFeature: false,
    });
    expect(detail.context?.mode).toBeTruthy();
    expect(detail.initialPrompt).toBeUndefined();
    expect(detail.initialDraft).toBeUndefined();
  });
});

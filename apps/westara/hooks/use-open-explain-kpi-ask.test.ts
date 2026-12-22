import { describe, expect, it, vi } from "vitest";
import { buildExplainKpiAskOpenDetail } from "@/lib/captain/ai/explain-kpi-ask-open-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import { requestCaptainAiAssistant } from "@/lib/captain/integrations/xai-integration-shared";

vi.mock("@/lib/captain/integrations/xai-integration-shared", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/captain/integrations/xai-integration-shared")
  >("@/lib/captain/integrations/xai-integration-shared");
  return {
    ...actual,
    requestCaptainAiAssistant: vi.fn(),
  };
});

describe("open explain → Ask handoff", () => {
  it("dispatches Ask open with initialPrompt once per user tap", () => {
    const mocked = vi.mocked(requestCaptainAiAssistant);
    mocked.mockClear();

    const context = {
      topic: "total-aum" as const,
      totalAum: 42_000,
    };
    const detail = buildExplainKpiAskOpenDetail({
      context,
      copy: EN_FAMILY_WEALTH_COPY_EXPORT,
      formatLocale: "en-GB",
      currency: "EUR",
      hasAiChatFeature: true,
    });
    requestCaptainAiAssistant(detail);
    requestCaptainAiAssistant(detail);

    expect(mocked).toHaveBeenCalledTimes(2);
    expect(mocked.mock.calls[0]?.[0]?.initialPrompt).toBeTruthy();
    expect(mocked.mock.calls[0]?.[0]?.context).toEqual({ mode: "bridge" });
  });
});

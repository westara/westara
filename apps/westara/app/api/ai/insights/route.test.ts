import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AiInsightsResult } from "@/lib/captain/ai/ai-insights-shared";

const getApiUserId = vi.fn();
const generateCaptainAiInsights = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  resolveRequestId: () => "req-ai-insights",
}));

vi.mock("@/lib/api/map-api-error", () => ({
  jsonApiError: (body: unknown, status: number) =>
    Response.json(body, { status }),
  mapApiError: () => Response.json({ error: "failed" }, { status: 500 }),
}));

vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "de",
}));

vi.mock("@/lib/captain/ai/ai-insights", () => ({
  generateCaptainAiInsights: (...args: unknown[]) =>
    generateCaptainAiInsights(...args),
}));

import { POST } from "@/app/api/ai/insights/route";

/** Synthetic household (Mara + Tom), invented round amounts. */
function result(source: AiInsightsResult["source"]): AiInsightsResult {
  return {
    headline: "Ausgaben im September: 2.000 € bei 2.500 € Plan.",
    cards: [
      {
        id: "c1",
        title: "Lebensmittel",
        summary: "Lebensmittel lagen 100 € über dem Plan.",
        actions: [],
      } as unknown as AiInsightsResult["cards"][number],
    ],
    source,
  };
}

function req() {
  return new Request("http://localhost/api/ai/insights", {
    method: "POST",
    body: JSON.stringify({ scope: "budget", year: 2026, month: 9 }),
  });
}

describe("POST /api/ai/insights — Art. 50(2) marking", () => {
  beforeEach(() => {
    getApiUserId.mockResolvedValue("user-mara");
    generateCaptainAiInsights.mockReset();
  });

  it("local fallback → aiGenerated false + X-AI-Generated: false", async () => {
    generateCaptainAiInsights.mockResolvedValue(result("local"));
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("X-AI-Generated")).toBe("false");
    const body = await res.json();
    expect(body.aiGenerated).toBe(false);
    expect(body.insights.source).toBe("local");
  });

  it("model result → aiGenerated true + X-AI-Generated: true", async () => {
    generateCaptainAiInsights.mockResolvedValue(result("grok"));
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("X-AI-Generated")).toBe("true");
    const body = await res.json();
    expect(body.aiGenerated).toBe(true);
  });
});

import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-intl", () => ({
  useTranslations: () =>
    Object.assign((key: string) => key, { raw: (key: string) => key }),
  useLocale: () => "en",
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isSuccess: false }),
}));
vi.mock("@/components/captain/captain-motion-stagger", () => ({
  CaptainMotionStagger: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/captain/integrations/data-status-panel", () => ({
  DataStatusPanel: () => null,
}));
vi.mock("@/components/captain/notices/notice-surfaces", () => ({
  IntegrationsPageNotices: () => null,
}));
vi.mock("@/components/captain/settings/settings-cross-nav", () => ({
  SettingsCrossNav: () => null,
}));
vi.mock("@/components/captain/intelligence-integration-status", () => ({
  IntelligenceIntegrationStatus: () => <section data-card="ai" />,
}));
vi.mock("@/components/captain/market-data-integration-panel", () => ({
  MarketDataIntegrationPanel: () => <section data-card="market-data" />,
}));
vi.mock("@/components/captain/open-banking-integration-teaser", () => ({
  OpenBankingIntegrationTeaser: () => <section data-card="brokers" />,
}));
vi.mock("@/components/captain/integrations/tradingview-signals-panel", () => ({
  TradingViewSignalsPanel: () => <section data-card="tradingview" />,
}));

import { IntegrationsPanel } from "@/components/captain/integrations/integrations-panel";

type PanelProps = ComponentProps<typeof IntegrationsPanel>;

const xai: NonNullable<PanelProps["xai"]> = {
  modelOverride: null,
  useHeavyForTrading: false,
  configured: false,
  keySource: "none",
  apiKeyMasked: null,
  hasUserApiKey: false,
  modelId: "grok",
  envModelId: "grok",
  dailyLimit: 0,
  dailyUsed: 0,
  hasConversation: false,
  conversationUpdatedAt: null,
  planId: null,
  grokIncludedWithPlan: false,
  platformGrokEnabled: false,
};

const noKey = {
  configured: false,
  keySource: "none" as const,
  apiKeyMasked: null,
  hasUserApiKey: false,
};

const pricing: PanelProps["pricing"] = {
  polygon: noKey,
  coingecko: { ...noKey, configured: true, keySource: "free" },
  finnhub: noKey,
  stocksReady: false,
  bitcoinReady: true,
  stocksChain: [],
  lastRefreshAt: null,
  cache: { totalSymbols: 0, freshCount: 0, staleCount: 0 },
  sampleQuotes: [],
  userKeysAllowed: false,
  managedByPlatform: true,
};

function render(status: PanelProps["xai"]) {
  const html = renderToStaticMarkup(
    <IntegrationsPanel
      xai={status}
      pricing={pricing}
      syncNowIso="2026-12-29T08:00:00.000Z"
    />,
  );
  return {
    cards: [...html.matchAll(/data-card="([^"]+)"/g)].map((m) => m[1]),
    strip: [...html.matchAll(/href="(#[^"]+)"/g)].map((m) => m[1]),
  };
}

describe("IntegrationsPanel AI card", () => {
  it("shows the AI card and strip item in SaaS", () => {
    const { cards, strip } = render(xai);
    expect(cards).toEqual(["ai", "market-data", "brokers", "tradingview"]);
    expect(strip).toHaveLength(4);
    expect(strip).toContain("#intelligence");
  });

  it("drops only the AI card and strip item on a self-hosted server", () => {
    const { cards, strip } = render(null);
    expect(cards).toEqual(["market-data", "brokers", "tradingview"]);
    expect(strip).toHaveLength(3);
    expect(strip).not.toContain("#intelligence");
  });
});

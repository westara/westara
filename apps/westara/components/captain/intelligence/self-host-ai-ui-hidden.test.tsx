/**
 * PR #678 R2 & R4:
 * - On self-hosted (sovereign), ExplainNumberLink, AiInsightsTrigger,
 *   HelpGuideAsk submit button AND empty-state "Ask Westara anyway" button
 *   are all hidden.
 * - OverviewInsightsAiFooter renders NoBuiltInAiHint (spot="new_for_you") for
 *   self-hosted, Free, AND No-AI (via AiAutoInsightsProvider) when insights
 *   are shown in plain wording.
 */
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge",
}));

import { OverviewInsightsAiFooter } from "@/components/captain/bridge/overview-insights-ai-footer";
import { ExplainNumberLink } from "@/components/captain/explain-number-link";
import { HelpGuideAsk } from "@/components/captain/help/help-guide-ask";
import { AiInsightsTrigger } from "@/components/captain/intelligence/ai-insights-trigger";
import { buildOverviewFacts } from "@/lib/captain/ai/overview-insights-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import enMessages from "@/messages/en.json";
import { AiAutoInsightsProvider } from "@/providers/ai-auto-insights-provider";
import { DeploymentProvider } from "@/providers/deployment-provider";

function runtimeFor(mode: "sovereign" | "saas"): DeploymentRuntime {
  return {
    mode,
    label: mode,
    registrationEnabled: false,
    googleLoginEnabled: false,
    appleLoginEnabled: false,
    passkeysEnabled: false,
    turnstileEnforced: false,
    donationsEnabled: false,
    subscriptionsEnabled: mode === "saas",
    aiEnabledByDefault: mode === "saas",
    showSovereignBanner: mode === "sovereign",
    showUpgradePrompts: mode === "saas",
    mcpConnectorEnabled: true,
    dataExportRestoreEnabled: true,
    saasPriceLabels: { pro: null, family: null },
  };
}

const FREE_ENTITLEMENTS: EntitlementSnapshot = {
  planId: "free",
  billingMode: "free",
  features: { ai_chat: false },
  quotas: {},
} as unknown as EntitlementSnapshot;

const SOLO_ENTITLEMENTS: EntitlementSnapshot = {
  planId: "solo",
  billingMode: "paid",
  features: { ai_chat: true },
  quotas: {},
} as unknown as EntitlementSnapshot;

function renderInProvider(
  mode: "sovereign" | "saas",
  node: React.ReactElement,
  entitlements: EntitlementSnapshot | null = null,
  autoInsightsOff = false,
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <DeploymentProvider
        runtime={runtimeFor(mode)}
        entitlements={entitlements}
      >
        <AiAutoInsightsProvider autoInsightsOff={autoInsightsOff}>
          {node}
        </AiAutoInsightsProvider>
      </DeploymentProvider>
    </NextIntlClientProvider>,
  );
}

describe("S2-1: built-in AI UI entry points hidden on self-host", () => {
  it("hides ExplainNumberLink on sovereign and renders it on SaaS", () => {
    const el = (
      <ExplainNumberLink
        context={{ topic: "total-aum", totalAum: 10000 }}
        variant="text"
      />
    );
    expect(renderInProvider("sovereign", el)).toBe("");
    expect(renderInProvider("saas", el)).toContain("explain-number-link");
  });

  it("hides AiInsightsTrigger on sovereign and renders it on SaaS", () => {
    const el = <AiInsightsTrigger scope="budget" year={2026} month={12} />;
    expect(renderInProvider("sovereign", el)).toBe("");
    expect(renderInProvider("saas", el)).toContain("ai-insights-trigger");
  });

  it("hides HelpGuideAsk submit button and no-results 'Ask Westara anyway' button on sovereign while keeping local search", () => {
    const el = (
      <HelpGuideAsk
        query="How do I import a CSV file?"
        onQueryChange={() => {}}
        compositionProps={{
          onCompositionStart: () => {},
          onCompositionEnd: () => {},
        }}
        matches={[]}
        filtering
        onOpenArticle={() => {}}
      />
    );
    const sovHtml = renderInProvider("sovereign", el);
    const saasHtml = renderInProvider("saas", el);
    expect(sovHtml).toContain('data-testid="help-guide-ask-input"');
    expect(sovHtml).not.toContain('data-testid="help-ask-submit"');
    expect(sovHtml).not.toContain('data-testid="help-search-empty-ask"');
    expect(sovHtml).not.toContain("Ask Westara anyway");
    expect(saasHtml).toContain('data-testid="help-ask-submit"');
    expect(saasHtml).toContain('data-testid="help-search-empty-ask"');
    expect(saasHtml).toContain("Ask Westara anyway");
  });
});

describe("S2-2: NoBuiltInAiHint rendered in OverviewInsightsAiFooter", () => {
  const MARA = "00000000-0000-4000-8000-00000000000a";
  const facts = buildOverviewFacts({
    personFilter: { kind: "all" },
    today: { year: 2026, month: 10 },
    availableAnchors: ["cashflow"],
    budgetRows: [
      {
        id: "row-1",
        year: 2026,
        month: 9,
        category: "Groceries",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        planned: 400,
        actual: 520,
        variance: 120,
        notes: null,
        userId: MARA,
      },
    ],
    scopeUserIds: [MARA],
    contractsEnabled: false,
    todayIso: "2026-10-08",
    contracts: [],
    holdings: [],
  });

  const plainPayload: OverviewInsightsPayload = {
    scopeKey: "all",
    facts,
    states: [],
    display: Object.fromEntries(facts.map((f) => [f.id, { number: "€120" }])),
    fingerprint: "fp-test",
    freshness: "08.10.",
    anchorOrder: ["cashflow"],
    timeZone: "Europe/Berlin",
    nowMs: Date.UTC(2026, 9, 8, 10, 0, 0),
  };

  it("renders self-hosted new_for_you hint on plain overview insights", () => {
    const html = renderInProvider(
      "sovereign",
      <OverviewInsightsAiFooter payload={plainPayload} />,
    );
    expect(html).toContain('data-slot="no-built-in-ai-hint"');
    expect(html).toContain('data-source="self_hosted"');
    expect(html).toContain('data-spot="new_for_you"');
    expect(html).toContain("Built-in AI is not available here.");
  });

  it("renders Free new_for_you hint on plain overview insights when ai_chat is absent", () => {
    const html = renderInProvider(
      "saas",
      <OverviewInsightsAiFooter payload={plainPayload} />,
      FREE_ENTITLEMENTS,
    );
    expect(html).toContain('data-slot="no-built-in-ai-hint"');
    expect(html).toContain('data-source="free"');
    expect(html).toContain('data-spot="new_for_you"');
    expect(html).toContain("Built-in AI is not available here.");
  });

  it("renders No-AI new_for_you hint when automatic AI is off on a paid SaaS plan", () => {
    const html = renderInProvider(
      "saas",
      <OverviewInsightsAiFooter payload={plainPayload} />,
      SOLO_ENTITLEMENTS,
      true,
    );
    expect(html).toContain('data-slot="no-built-in-ai-hint"');
    expect(html).toContain('data-source="no_ai"');
    expect(html).toContain('data-spot="new_for_you"');
    expect(html).toContain("Automatic AI processing is off.");
  });

  it("renders nothing on a paid SaaS plan when automatic AI is on", () => {
    const html = renderInProvider(
      "saas",
      <OverviewInsightsAiFooter payload={plainPayload} />,
      SOLO_ENTITLEMENTS,
      false,
    );
    expect(html).toBe("");
  });
});

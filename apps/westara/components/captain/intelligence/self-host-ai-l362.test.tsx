/**
 * @vitest-environment happy-dom
 *
 * L-362 bundle:
 * - L-362 C: self-hosted and Free "no built-in AI" notices carry the
 *   MCP caveat only where the MCP connector is on; the MCP invitation
 *   (benefit + "How to connect") is hidden when MCP is off.
 * - L-362 D: the self-host sign-in panel invites MCP only when MCP is on.
 * - Card 364692990: toggling automatic AI updates NoBuiltInAiHint at once.
 * - Card 364692625: the "Ask Westara" help topic is hidden on self-hosted.
 */

import { readFileSync } from "node:fs";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/auth/auth-stage-font", () => ({
  authStageDisplayFont: { className: "", variable: "" },
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/components/captain/theme-toggle", () => ({
  ThemeToggle: () => null,
}));
vi.mock("@/components/captain/language-toggle", () => ({
  LanguageToggle: () => null,
}));

vi.mock("@/hooks/use-marketing-legal-hrefs", () => ({
  useMarketingLegalHrefs: () => ({
    privacyHref: "/privacy",
    termsHref: "/terms",
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/integrations",
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

import { AuthStage } from "@/components/auth/auth-stage";
import { OverviewInsightsAiFooter } from "@/components/captain/bridge/overview-insights-ai-footer";
import { AiAutoInsightsSwitch } from "@/components/captain/intelligence/ai-auto-insights-switch";
import {
  MCP_CONNECT_HELP_HREF,
  NoBuiltInAiNotice,
} from "@/components/captain/intelligence/no-built-in-ai-notice";
import { buildOverviewFacts } from "@/lib/captain/ai/overview-insights-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import {
  buildHelpFaqSections,
  type HelpContentPayload,
} from "@/lib/captain/core/help-faq-loader";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";
import deHelp from "@/messages/help-content-de.json";
import enHelp from "@/messages/help-content-en.json";
import { AiAutoInsightsProvider } from "@/providers/ai-auto-insights-provider";
import { DeploymentProvider } from "@/providers/deployment-provider";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function runtimeFor(
  mode: "sovereign" | "saas",
  mcpConnectorEnabled: boolean,
): DeploymentRuntime {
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
    mcpConnectorEnabled,
    dataExportRestoreEnabled: true,
    saasPriceLabels: { pro: null, family: null },
  };
}

const FREE_ENTITLEMENTS = {
  planId: "free",
  billingMode: "free",
  features: { ai_chat: false },
  quotas: {},
} as unknown as EntitlementSnapshot;

const SOLO_ENTITLEMENTS = {
  planId: "solo",
  billingMode: "paid",
  features: { ai_chat: true },
  quotas: {},
} as unknown as EntitlementSnapshot;

type Locale = "en" | "de";
const MESSAGES = { en: enMessages, de: deMessages } as const;

function renderNotice(opts: {
  locale?: Locale;
  mode: "sovereign" | "saas";
  mcp: boolean;
  node: React.ReactElement;
  entitlements?: EntitlementSnapshot | null;
}): string {
  const locale = opts.locale ?? "en";
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      <DeploymentProvider
        runtime={runtimeFor(opts.mode, opts.mcp)}
        entitlements={opts.entitlements ?? null}
      >
        {opts.node}
      </DeploymentProvider>
    </NextIntlClientProvider>,
  );
}

const EN_CAVEAT =
  "If you connect your own AI client through the Westara MCP connector (read-only), that client receives the data you allow it to read.";
const DE_CAVEAT =
  "Wenn du deinen eigenen KI-Client über den Westara-MCP-Connector verbindest (nur lesend), erhält dieser Client die Daten, die du zum Lesen freigibst.";

describe("L-362 C: no-built-in-AI notice, MCP caveat and invitation", () => {
  it("self-hosted, MCP off: base sentence only, no MCP invitation", () => {
    const html = renderNotice({
      mode: "sovereign",
      mcp: false,
      node: <NoBuiltInAiNotice source="self_hosted" />,
    });
    expect(html).toContain(
      "This self-hosted install has no built-in AI, so Westara does not send your data to an AI service.",
    );
    expect(html).not.toContain(EN_CAVEAT);
    expect(html).not.toContain(MCP_CONNECT_HELP_HREF);
    expect(html).not.toContain("How to connect");
    expect(html).not.toContain("With MCP you choose");
    expect(html).not.toContain("connect your own AI client through");
  });

  it("self-hosted, MCP on: adds the caveat and keeps the MCP invitation", () => {
    const html = renderNotice({
      mode: "sovereign",
      mcp: true,
      node: <NoBuiltInAiNotice source="self_hosted" />,
    });
    expect(html).toContain(
      "This self-hosted install has no built-in AI, so Westara does not send your data to an AI service. " +
        EN_CAVEAT,
    );
    expect(html).toContain(MCP_CONNECT_HELP_HREF);
  });

  it("self-hosted DE, MCP off and on (approved wording)", () => {
    const off = renderNotice({
      locale: "de",
      mode: "sovereign",
      mcp: false,
      node: <NoBuiltInAiNotice source="self_hosted" />,
    });
    expect(off).toContain(
      "Diese Version auf deinem eigenen Server hat keine eingebaute KI. Deshalb sendet Westara deine Daten an keinen KI-Dienst.",
    );
    expect(off).not.toContain(DE_CAVEAT);
    expect(off).not.toContain(MCP_CONNECT_HELP_HREF);
    const on = renderNotice({
      locale: "de",
      mode: "sovereign",
      mcp: true,
      node: <NoBuiltInAiNotice source="self_hosted" />,
    });
    expect(on).toContain(DE_CAVEAT);
  });

  it("Free: caveat sits before the Free scope sentence when MCP is on", () => {
    const on = renderNotice({
      mode: "saas",
      mcp: true,
      node: <NoBuiltInAiNotice source="free" />,
      entitlements: FREE_ENTITLEMENTS,
    });
    expect(on).toContain(
      "The Free plan has no built-in AI, so Westara does not send your data to an AI service. " +
        EN_CAVEAT +
        " On Free for net worth, budget and savings goals.",
    );
    expect(on).toContain(MCP_CONNECT_HELP_HREF);
    const off = renderNotice({
      mode: "saas",
      mcp: false,
      node: <NoBuiltInAiNotice source="free" />,
      entitlements: FREE_ENTITLEMENTS,
    });
    expect(off).not.toContain(EN_CAVEAT);
    expect(off).not.toContain(MCP_CONNECT_HELP_HREF);
    expect(off).toContain("/settings/billing?plan=solo");
  });

  it("all 11 locales have the caveat and the MCP-off sign-in text", () => {
    const locales = [
      "da",
      "de",
      "el",
      "en",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ];
    for (const locale of locales) {
      const messages = JSON.parse(
        readFileSync(
          new URL("../../../messages/" + locale + ".json", import.meta.url),
          "utf8",
        ),
      );
      const notice = messages.noBuiltInAi.notice;
      expect(notice.mcpCaveat, locale).toBeTruthy();
      expect(notice.free.scope, locale).toBeTruthy();
      expect(notice.free.body.endsWith(notice.free.scope), locale).toBe(true);
      expect(notice.self_hosted.body, locale).not.toMatch(/MCP/);
      expect(notice.free.body, locale).not.toMatch(/MCP/);
      expect(
        messages.auth.stage.selfHosted.step2BodyMcpOff,
        locale,
      ).toBeTruthy();
      const all = JSON.stringify([notice, messages.auth.stage.selfHosted]);
      expect(all, locale).not.toContain("\u2014");
      expect(all, locale).not.toMatch(/sovereign/i);
    }
  });
});

describe("L-362 D: self-host sign-in panel", () => {
  it("uses the conditional MCP wording when the connector is off", () => {
    const off = renderNotice({
      mode: "sovereign",
      mcp: false,
      node: <AuthStage panelVariant="selfHosted">x</AuthStage>,
    });
    expect(off).toContain(
      "For AI help, you can connect your own AI client via MCP (read-only) if the operator turns on the MCP connector.",
    );
    expect(off).not.toContain("Connect your own AI client via MCP");
    const on = renderNotice({
      mode: "sovereign",
      mcp: true,
      node: <AuthStage panelVariant="selfHosted">x</AuthStage>,
    });
    expect(on).toContain(
      "Connect your own AI client via MCP (read-only) to this install.",
    );
    expect(on).not.toContain("AI tool");
  });
});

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

describe("Card 364692990: automatic-AI toggle updates NoBuiltInAiHint live", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  function mount(initialOff: boolean) {
    act(() => {
      root.render(
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <DeploymentProvider
            runtime={runtimeFor("saas", true)}
            entitlements={SOLO_ENTITLEMENTS}
          >
            <AiAutoInsightsProvider autoInsightsOff={initialOff}>
              <AiAutoInsightsSwitch initialOff={initialOff} />
              <OverviewInsightsAiFooter payload={plainPayload} />
            </AiAutoInsightsProvider>
          </DeploymentProvider>
        </NextIntlClientProvider>,
      );
    });
  }

  async function clickSwitch() {
    const button = host.querySelector('[role="switch"]') as HTMLButtonElement;
    expect(button).toBeTruthy();
    await act(async () => {
      button.click();
    });
  }

  it("shows the No-AI hint right after turning automatic AI off, and hides it after turning it on", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        autoInsightsOff: boolean;
      };
      return new Response(
        JSON.stringify({ autoInsightsOff: body.autoInsightsOff }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    mount(false);
    expect(host.querySelector('[data-slot="no-built-in-ai-hint"]')).toBeNull();

    await clickSwitch();
    const hint = host.querySelector('[data-slot="no-built-in-ai-hint"]');
    expect(hint).not.toBeNull();
    expect(hint?.getAttribute("data-source")).toBe("no_ai");
    expect(hint?.textContent).toContain("Automatic AI processing is off.");

    await clickSwitch();
    expect(host.querySelector('[data-slot="no-built-in-ai-hint"]')).toBeNull();
  });

  it("rolls the hint back when saving fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    mount(false);
    await clickSwitch();
    expect(host.querySelector('[data-slot="no-built-in-ai-hint"]')).toBeNull();
  });
});

describe("Card 364692625: Ask Westara help topic hidden on self-hosted", () => {
  const catalogs: [Locale, HelpContentPayload][] = [
    ["en", enHelp as unknown as HelpContentPayload],
    ["de", deHelp as unknown as HelpContentPayload],
  ];

  it.each(catalogs)(
    "%s: sovereign hides the ai topic and its links, saas keeps it",
    (locale, payload) => {
      const sov = buildHelpFaqSections(payload, undefined, "all", "sovereign");
      const saas = buildHelpFaqSections(payload, undefined, "all", "saas");
      expect(saas.some((s) => s.id === "ai")).toBe(true);
      expect(sov.some((s) => s.id === "ai")).toBe(false);
      const aiIds = new Set(
        (saas.find((s) => s.id === "ai")?.items ?? []).map((i) => i.id),
      );
      const sovLinks = sov.flatMap((s) =>
        s.items.flatMap((i) => i.links ?? []).map((l) => l.href),
      );
      for (const href of sovLinks) {
        const m = /[?&]item=([^&]+)/.exec(href);
        if (m) expect(aiIds.has(m[1]), locale + " " + href).toBe(false);
        expect(/[?&]topic=ai(&|$)/.test(href)).toBe(false);
      }
      const saasLinks = saas.flatMap((s) =>
        s.items.flatMap((i) => i.links ?? []).map((l) => l.href),
      );
      expect(saasLinks.some((h) => h.includes("item=ai-use"))).toBe(true);
    },
  );
});

describe("AI clients (MCP) help topic hidden on self-hosted when MCP is off", () => {
  const catalogs: [Locale, HelpContentPayload][] = [
    ["en", enHelp as unknown as HelpContentPayload],
    ["de", deHelp as unknown as HelpContentPayload],
  ];

  it.each(catalogs)(
    "%s: sovereign + MCP off hides the mcp topic and its links; MCP on and saas keep it",
    (locale, payload) => {
      const off = buildHelpFaqSections(
        payload,
        undefined,
        "all",
        "sovereign",
        false,
        true,
      );
      const on = buildHelpFaqSections(payload, undefined, "all", "sovereign");
      const saas = buildHelpFaqSections(
        payload,
        undefined,
        "all",
        "saas",
        false,
        false,
      );
      expect(
        off.some((s) => s.id === "mcp"),
        locale,
      ).toBe(false);
      expect(
        on.some((s) => s.id === "mcp"),
        locale,
      ).toBe(true);
      expect(
        saas.some((s) => s.id === "mcp"),
        locale,
      ).toBe(true);
      const mcpIds = new Set(
        (on.find((s) => s.id === "mcp")?.items ?? []).map((i) => i.id),
      );
      const offLinks = off.flatMap((s) =>
        s.items.flatMap((i) => i.links ?? []).map((l) => l.href),
      );
      for (const href of offLinks) {
        const m = /[?&]item=([^&]+)/.exec(href);
        if (m) expect(mcpIds.has(m[1]), locale + " " + href).toBe(false);
        expect(/[?&]topic=mcp(&|$)/.test(href), href).toBe(false);
      }
      const onLinks = on.flatMap((s) =>
        s.items.flatMap((i) => i.links ?? []).map((l) => l.href),
      );
      expect(onLinks.some((h) => h.includes("item=mcp-"))).toBe(true);
    },
  );
});

describe("Self-hosted footer label", () => {
  it("uses the existing own-server wording, never Sovereign, in all 11 locales", () => {
    for (const locale of [
      "da",
      "de",
      "el",
      "en",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ]) {
      const messages = JSON.parse(
        readFileSync(
          new URL("../../../messages/" + locale + ".json", import.meta.url),
          "utf8",
        ),
      );
      const label = messages.nav.userMenu.sovereignDeployment;
      expect(label, locale).toBe(messages.auth.pricing.sovereignBlockTitle);
      expect(label, locale).not.toMatch(/sovereign/i);
    }
  });
});

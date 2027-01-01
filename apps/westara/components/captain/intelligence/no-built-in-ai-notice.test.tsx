import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import deMessages from "@/messages/de.json";
import elMessages from "@/messages/el.json";
import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";
import nlMessages from "@/messages/nl.json";
import ruMessages from "@/messages/ru.json";
import { DeploymentProvider } from "@/providers/deployment-provider";
import {
  MCP_CONNECT_HELP_HREF,
  NO_AI_SETTINGS_HREF,
  NoBuiltInAiHint,
  type NoBuiltInAiHintSpot,
  NoBuiltInAiNotice,
  type NoBuiltInAiSource,
} from "./no-built-in-ai-notice";

const MESSAGES = {
  en: enMessages,
  de: deMessages,
  fr: frMessages,
  nl: nlMessages,
  el: elMessages,
  ru: ruMessages,
} as const;

function renderWithLocale(
  locale: keyof typeof MESSAGES,
  node: React.ReactElement,
  mcpConnectorEnabled = false,
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      <DeploymentProvider
        runtime={
          {
            mode: "saas",
            mcpConnectorEnabled,
          } as unknown as DeploymentRuntime
        }
      >
        {node}
      </DeploymentProvider>
    </NextIntlClientProvider>,
  );
}

describe("NoBuiltInAiNotice (card 363901386)", () => {
  it("renders self-hosted notice with the approved notice line, MCP link (MCP on), no plan-promise, and NO upgrade link", () => {
    const html = renderWithLocale(
      "en",
      <NoBuiltInAiNotice source="self_hosted" />,
      true,
    );
    expect(html).toContain('data-source="self_hosted"');
    expect(html).toContain("Westara does not send your data to an AI service.");
    expect(html).toContain(MCP_CONNECT_HELP_HREF);
    expect(html).toContain("How to connect");
    expect(html).not.toContain("plan you already have");
    expect(html).not.toContain("/settings/billing");
    expect(html).not.toMatch(
      /Claude|ChatGPT|Cursor|never leaves|goes nowhere/i,
    );
  });

  it("renders Free notice with Free scope cap, MCP link, and quiet upgrade link", () => {
    const html = renderWithLocale(
      "en",
      <NoBuiltInAiNotice source="free" />,
      true,
    );
    expect(html).toContain('data-source="free"');
    expect(html).toContain("On Free for net worth, budget and savings goals.");
    expect(html).toContain(MCP_CONNECT_HELP_HREF);
    expect(html).toContain(
      "/settings/billing?plan=solo&amp;source=no_ai_notice",
    );
    expect(html).not.toContain("plan you already have");
    expect(html).not.toMatch(/Claude|ChatGPT|Cursor/i);
  });

  it("renders No-AI notice explaining user-started AI still sends needed data to AI provider", () => {
    const html = renderWithLocale(
      "en",
      <NoBuiltInAiNotice source="no_ai" />,
      true,
    );
    expect(html).toContain('data-source="no_ai"');
    expect(html).toContain(
      "still send the data needed for that task to the AI provider when you use them.",
    );
    expect(html).toContain(MCP_CONNECT_HELP_HREF);
    expect(html).not.toContain("/settings/billing");
    expect(html.toLowerCase()).not.toContain("no built-in ai");
  });

  it("renders German du copy cleanly without em dashes or banned words", () => {
    const sources: NoBuiltInAiSource[] = ["self_hosted", "free", "no_ai"];
    for (const source of sources) {
      const html = renderWithLocale(
        "de",
        <NoBuiltInAiNotice source={source} />,
      );
      expect(html).not.toContain("—");
      expect(html).not.toMatch(/\b(calm|Ruhe|privat)\b/i);
      expect(html).not.toMatch(/Claude|ChatGPT|Cursor/i);
      expect(html).not.toContain("Abo, das du schon hast");
    }
    expect(
      renderWithLocale("de", <NoBuiltInAiNotice source="free" />),
    ).toContain("Im Tarif Kostenlos für Nettovermögen, Budget und Sparziele.");
  });

  it("uses app plan names in NL/EL/RU and complete FR connect link", () => {
    expect(
      renderWithLocale("nl", <NoBuiltInAiNotice source="free" />),
    ).toContain("Gezin");
    expect(
      renderWithLocale("el", <NoBuiltInAiNotice source="free" />),
    ).toContain("Οικογένεια");
    expect(
      renderWithLocale("ru", <NoBuiltInAiNotice source="free" />),
    ).toContain("Семья");
    expect(
      renderWithLocale("fr", <NoBuiltInAiNotice source="free" />, true),
    ).toContain("Comment connecter un client IA");
  });
});

describe("NoBuiltInAiHint (card 363901386)", () => {
  const spots: NoBuiltInAiHintSpot[] = [
    "import_rows",
    "receipt_leftovers",
    "account_mapping",
    "new_for_you",
  ];

  it("renders nothing when show is false", () => {
    for (const spot of spots) {
      const html = renderWithLocale(
        "en",
        <NoBuiltInAiHint source="self_hosted" spot={spot} show={false} />,
      );
      expect(html).toBe("");
    }
  });

  it("varies hint wording by source (self-hosted/Free vs No-AI)", () => {
    for (const spot of spots) {
      const sh = renderWithLocale(
        "en",
        <NoBuiltInAiHint source="self_hosted" spot={spot} show={true} />,
      );
      const free = renderWithLocale(
        "en",
        <NoBuiltInAiHint source="free" spot={spot} show={true} />,
      );
      const noAi = renderWithLocale(
        "en",
        <NoBuiltInAiHint source="no_ai" spot={spot} show={true} />,
      );
      expect(sh).toContain("Built-in AI is not available here.");
      expect(free).toContain("Built-in AI is not available here.");
      expect(noAi).toContain("Automatic AI processing is off.");
      expect(noAi).not.toContain("Built-in AI is not available here.");
      expect(sh).toContain(NO_AI_SETTINGS_HREF);
    }
  });
});

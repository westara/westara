import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { monorepoRoot } from "../../monorepo-root";

type HelpItem = { id: string; answer: string };
type HelpSection = { id: string; description: string; items: HelpItem[] };

function mcpSection(locale: string): HelpSection {
  const payload = JSON.parse(
    readFileSync(
      path.join(
        monorepoRoot(),
        "packages/marketing-shared/content",
        `help-${locale}.json`,
      ),
      "utf8",
    ),
  ) as { sections: HelpSection[] };
  const section = payload.sections.find((entry) => entry.id === "mcp");
  if (!section) throw new Error(`mcp section missing in ${locale}`);
  return section;
}

describe("MCP help connect path", () => {
  it("DE connect starts in the AI client and reconnect sits after it", () => {
    const section = mcpSection("de");
    const ids = section.items.map((item) => item.id);
    const connect = section.items.find((item) => item.id === "mcp-connect");
    expect(section.description).toContain("Portemonnaie, Finanzwerte");
    expect(connect?.answer).toContain("Öffne den KI-Client");
    expect(connect?.answer).toContain("startet keine neue Verbindung");
    expect(connect?.answer).not.toMatch(
      /Du kannst auch unter \*\*Einstellungen → Verbundene Apps\*\* starten/,
    );
    expect(ids.indexOf("mcp-reconnect")).toBe(ids.indexOf("mcp-connect") + 1);
    expect(ids[ids.indexOf("mcp-reconnect") + 1]).toBe("mcp-what-read");
  });

  it("EN connect does not start from Connected apps", () => {
    const section = mcpSection("en");
    const connect = section.items.find((item) => item.id === "mcp-connect");
    expect(section.description).toContain("Portemonnaie / cash");
    expect(connect?.answer).toContain("Open the AI client");
    expect(connect?.answer).toContain("does not start a new connection");
    expect(connect?.answer).not.toMatch(
      /You can also start from \*\*Settings → Connected apps\*\*/,
    );
    expect(connect?.answer).toContain(
      "**Settings → Connected apps** does not start",
    );
  });

  it("translates the AI-client section and reuses the consent forecast line", () => {
    const forecast: Record<string, string> = {
      da: "En prognose, ikke rådgivning",
      el: "Πρόβλεψη, όχι συμβουλή",
      es: "Un pronóstico, no asesoramiento",
      fr: "Une prévision, pas un conseil",
      it: "Una previsione, non una consulenza",
      nl: "Een prognose, geen advies",
      pl: "Prognoza, nie porada",
      pt: "Uma previsão, não aconselhamento",
      ru: "Прогноз, не консультация",
    };
    for (const [locale, line] of Object.entries(forecast)) {
      const section = mcpSection(locale);
      const connect = section.items.find((item) => item.id === "mcp-connect");
      const read = section.items.find((item) => item.id === "mcp-what-read");
      expect(connect?.answer, locale).not.toContain("Open the AI client");
      expect(read?.answer, locale).toContain(line);
      expect(read?.answer, locale).not.toContain("Only what you tick");
    }
    const spanish = mcpSection("es")
      .items.map((item) => item.answer)
      .join("\n");
    expect(spanish).not.toMatch(/\b(tú|tus|marques|permites|puedes)\b/);
    expect(spanish).toContain(
      "**Ajustes → Aplicaciones conectadas** no inicia",
    );
  });
});

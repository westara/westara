import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const appRoot = path.resolve(__dirname, "../../..");

/**
 * Every UI file that renders model text must carry the Art. 50 marking
 * (`data-ai-generated`) and use the shared label components.
 * Add new AI surfaces here.
 */
const AI_SURFACE_FILES = [
  // Ask Westara answers (sheet composes; replies render in the parts file)
  "components/captain/intelligence/ai-assistant-sheet.tsx",
  "components/captain/intelligence/ai-assistant-sheet-parts.tsx",
  // Monthly insights panel (Ask “your month” + legacy insights sheet body)
  "components/captain/intelligence/ai-insights-panel.tsx",
  // KI Einblicke hub (household-intelligence-hub.tsx renders this panel)
  "components/captain/intelligence/household-scenarios-panel.tsx",
  // Bank CSV import insights (via bank-csv-supercharger.tsx)
  "components/captain/intelligence/bank-csv-insights-panel.tsx",
  // Autopilot rule suggestions from Grok (budget-rules-client.tsx opens this sheet)
  "components/captain/budget/budget-rules-suggest-sheet.tsx",
  // Stock War Room + watchlist deep scan (stock-war-room-panel.tsx renders this card)
  "components/captain/intelligence/stock-intelligence-result-card.tsx",
  // Übersicht inline B1 lines and Hinweise inbox (phrased facts)
  "components/captain/bridge/overview-insight-line.tsx",
  "components/captain/bridge/overview-insights-bell.tsx",
  // Help & Learn guide answer (help-guide-ask.tsx)
  "components/captain/help/help-guide-ask.tsx",
] as const;

/**
 * Übersicht surfaces whose rows are model text only sometimes (template vs
 * phrased): they may mark via P1's `aiGeneratedDataProps(...)` helper instead
 * of a literal attribute. Every other surface needs the literal.
 */
const AI_HELPER_MARKED_FILES: readonly string[] = [
  "components/captain/bridge/overview-insight-line.tsx",
  "components/captain/bridge/overview-insights-bell.tsx",
];

/** JSON/stream routes that return model text: header + top-level flag. */
const AI_ROUTE_FILES = [
  "app/api/ai/insights/route.ts",
  "app/api/ai/intelligence/budget/route.ts",
  "app/api/ai/intelligence/stock/route.ts",
  "app/api/analyze-csv/route.ts",
] as const;

function read(rel: string): string {
  return readFileSync(path.join(appRoot, rel), "utf8");
}

describe("AI label coverage (AI Act Art. 50)", () => {
  it.each(AI_SURFACE_FILES)("%s marks model text", (rel) => {
    const src = read(rel);
    const marked =
      src.includes("data-ai-generated") ||
      (AI_HELPER_MARKED_FILES.includes(rel) &&
        src.includes("aiGeneratedDataProps(")) ||
      (rel.endsWith("ai-assistant-sheet.tsx") &&
        read(
          "components/captain/intelligence/ai-assistant-sheet-parts.tsx",
        ).includes("data-ai-generated"));
    expect(marked).toBe(true);
    expect(src).toContain(
      "@/components/captain/intelligence/ai-generated-label",
    );
  });

  it.each(AI_ROUTE_FILES)("%s sets aiGenerated + X-AI-Generated", (rel) => {
    const src = read(rel);
    expect(src).toContain("aiGenerated");
    expect(src).toContain("withAiGeneratedHeader");
  });

  it("Ask chat stream sets the header and message metadata", () => {
    const src = read("lib/captain/ai/ai-chat-stream.ts");
    expect(src).toContain("AI_GENERATED_HEADER");
    expect(src).toContain("messageMetadata");
    expect(src).toContain("aiGenerated: true");
  });

  it("advice short line: at most one note per surface, none per row/card (Legal §2)", () => {
    const notes = (src: string) =>
      (src.match(/<Ai(Source|Generated|Computed|Compact)Note\b/g) ?? []).length;
    for (const rel of AI_SURFACE_FILES) {
      expect(notes(read(rel)), rel).toBeLessThanOrEqual(1);
    }
    // Bell inbox: chips only, no footer line. Stock cards: one note per list.
    expect(
      notes(read("components/captain/bridge/overview-insights-bell.tsx")),
    ).toBe(0);
    const stock = read(
      "components/captain/intelligence/stock-intelligence-result-card.tsx",
    );
    const cardBody = stock.slice(
      stock.indexOf("export function StockIntelligenceResultCard"),
    );
    expect(notes(cardBody)).toBe(0);
    for (const list of [
      "components/captain/intelligence/stock-war-room-panel.tsx",
      "components/captain/radar/watchlist-deep-scan-sheet.tsx",
    ]) {
      expect(read(list)).toContain("<StockIntelligenceSourceNote");
    }
    // No second "no advice" text in headers next to the short line.
    for (const rel of [
      "components/captain/intelligence/ai-insights-sheet.tsx",
      "components/captain/intelligence/stock-war-room-panel.tsx",
      "components/captain/radar/watchlist-deep-scan-sheet.tsx",
      "components/captain/intelligence/ai-assistant-sheet.tsx",
    ]) {
      expect(read(rel), rel).not.toMatch(
        /disclaimerForScope|disclaimerForMode|sheetDescriptionPoweredBy|copy\.disclaimer\b|scanSheet\.disclaimer/,
      );
    }
  });

  it("Ask panel: exactly one compact line, no long AI note (P4 / L-41)", () => {
    const sheet = read(
      "components/captain/intelligence/ai-assistant-sheet.tsx",
    );
    expect(sheet.match(/<AiCompactNote\b/g) ?? []).toHaveLength(1);
    expect(sheet).not.toMatch(/<AiGeneratedNote\b/);
    const parts = read(
      "components/captain/intelligence/ai-assistant-sheet-parts.tsx",
    );
    expect(
      parts.match(/<Ai(Source|Generated|Computed|Compact)Note\b/g) ?? [],
    ).toHaveLength(0);
    // Every model reply keeps its own KI chip and the DOM marking.
    expect(parts).toContain("<AiGeneratedTag");
    expect(parts).toContain('"data-ai-generated": "true"');
  });

  it("Übersicht dashboards: one compact footer each via OverviewInsightsAiFooter (L-47)", () => {
    const stream = read("components/captain/bridge/bridge-page-stream.tsx");
    for (const page of [
      "app/(captain)/bridge/wealth/page.tsx",
      "app/(captain)/bridge/household/page.tsx",
    ]) {
      expect(
        read(page).match(/<BridgeStreamInsightsFooter\b/g) ?? [],
        page,
      ).toHaveLength(1);
    }
    expect(stream.match(/<OverviewInsightsAiFooter\b/g) ?? []).toHaveLength(1);
    const footer = read(
      "components/captain/bridge/overview-insights-ai-footer.tsx",
    );
    expect(footer.match(/<AiCompactNote\b/g) ?? []).toHaveLength(1);
    expect(
      read("components/captain/bridge/overview-insight-line.tsx"),
    ).not.toMatch(/<Ai(Source|Generated|Computed)Note\b/);
  });

  it("no provider attribute in the DOM marking", () => {
    for (const rel of AI_SURFACE_FILES) {
      expect(read(rel)).not.toContain("data-ai-provider");
    }
  });
});

import { describe, expect, it } from "vitest";

import { ASK_SOURCE_PATHS } from "@/lib/captain/ai/ai-answer-markdown-shared";
import {
  AI_ASK_TURN_TASK,
  askAnswerFormatBlock,
  buildAskWestaraSystemPrompt,
} from "@/lib/captain/ai/ai-ask-system-shared";
import { AI_READ_TOOL_REFUSAL_CODES } from "@/lib/captain/ai/ai-ask-tool-policy-shared";
import {
  aiTaskCreditWeight,
  getAiTaskConfig,
} from "@/lib/captain/ai/ai-task-registry-shared";
import { AI_READ_TOOL_NAMES } from "@/lib/captain/ai/ai-tools-shared";

describe("buildAskWestaraSystemPrompt", () => {
  it("is a slim tool prompt — no stuffed snapshot, refuse unknown", () => {
    const prompt = buildAskWestaraSystemPrompt({
      locale: "en",
      year: 2026,
      month: 8,
      mode: "budget",
    });
    expect(prompt).toContain("Ask Westara");
    expect(prompt).not.toMatch(/I can't see that yet/i);
    for (const code of AI_READ_TOOL_REFUSAL_CODES) {
      expect(prompt).toContain(code);
    }
    expect(prompt).toContain("query_actuals");
    expect(prompt).toContain("2026-08");
    expect(prompt).not.toMatch(/EQUITIES SNAPSHOT|FAMILY TREASURY/i);
    expect(prompt).not.toMatch(/AUM|IBAN/i);
    expect(prompt).toMatch(/unusual/i);
    expect(prompt).toMatch(/miss at a glance/i);
    expect(prompt).toMatch(/Refuse buy, sell, hold, suitability/i);
    expect(prompt).toMatch(/named-product/i);
    expect(prompt).toMatch(/Never ask the captain to paste tickers/i);
    expect(prompt).toMatch(/Do not search the web/i);
    expect(prompt).toMatch(/fact \+ citation \+ material\?/i);
    expect(prompt).toMatch(/What drove savings rate down/i);
    expect(prompt).toContain("query_cfo_pack");
    expect(prompt).toContain("unsettledCashDelta");
    expect(prompt).toMatch(/Never say CFO pack/i);
    expect(prompt).toMatch(/Overview \(Household cashflow\)/);
    for (const name of AI_READ_TOOL_NAMES) {
      expect(prompt).toContain(name);
    }
    expect(prompt).toMatch(/signed-in captain/i);
  });

  it("contracts mode explains and never decides", () => {
    const prompt = buildAskWestaraSystemPrompt({
      locale: "en",
      year: 2026,
      month: 9,
      mode: "contracts",
      filter: "me",
      contractsContext:
        "Overlap: streaming × 2\nAdd a notice-by?: Haftpflicht.",
    });
    expect(prompt).toMatch(/explain, never decide/i);
    expect(prompt).toContain("streaming × 2");
    expect(prompt).toContain("Haftpflicht");
    expect(prompt).not.toMatch(/create_contract|send_letter|Kündigungsservice/);
  });

  it("DE prompt refuses buy/sell, tickers, and web search", () => {
    const prompt = buildAskWestaraSystemPrompt({
      locale: "de",
      year: 2026,
      month: 8,
    });
    expect(prompt).toContain("query_cfo_pack");
    expect(prompt).toContain("unsettledCashDelta");
    expect(prompt).toMatch(/Sage nie CFO-Pack/i);
    expect(prompt).toMatch(/Haushalts-Geldfluss/);
    expect(prompt).toMatch(/Kaufen, Verkaufen, Halten/i);
    expect(prompt).toMatch(/Frag nie nach Tickern/i);
    expect(prompt).toMatch(/Suche nicht im Web/i);
    expect(prompt).toMatch(/Tatsache \+ Quellenangabe \+ wesentlich\?/i);
  });

  it("names Me / person / All when the filter is real", () => {
    const all = buildAskWestaraSystemPrompt({
      locale: "en",
      year: 2026,
      month: 8,
      filter: "all",
    });
    expect(all).toMatch(/All/i);
    expect(all).toMatch(/marked value/i);
    const person = buildAskWestaraSystemPrompt({
      locale: "en",
      year: 2026,
      month: 8,
      filter: "person",
    });
    expect(person).toMatch(/selected household member/i);
  });

  it("Ask turns still bill as chat (daily + monthly gates)", () => {
    expect(AI_ASK_TURN_TASK).toBe("chat");
    expect(aiTaskCreditWeight("chat")).toBe(1);
    expect(getAiTaskConfig("chat").featureGate).toBe("ai_chat");
  });

  describe("answer format block (P4, formatting only)", () => {
    const CONCISE = {
      en: "Be concise and specific. Operator tone, not chatbot fluff.",
      de: "Kurz und konkret. Operator-Ton, kein Chatbot-Geschwafel.",
    } as const;
    const UNCHANGED = {
      en: [
        "If part of the question is outside these tools",
        "Refuse buy, sell, hold, suitability ('fits you'), and named-product switches. Not financial, tax, or legal advice.",
        "Do not search the web",
        "Never claim to change books; the tenant confirms writes.",
        "The captain is on All: union of entitled members. Cost basis stays per person; All is marked value only.",
      ],
      de: [
        "Liegt ein Teil der Frage außerhalb der Werkzeuge",
        "Lehne Kaufen, Verkaufen, Halten, Geeignetheit („passt zu dir“) und namentliche Produktwechsel ab. Keine Finanz-, Steuer- oder Rechtsberatung.",
        "Suche nicht im Web",
        "Behaupte niemals, Bücher zu ändern; der Mandant bestätigt Schreibvorgänge.",
        "Der Captain sieht Alle: Vereinigung der berechtigten Mitglieder. Einstand bleibt pro Person; Alle ist nur Marktwert.",
      ],
    } as const;

    for (const locale of ["de", "en"] as const) {
      it(`${locale}: contains the block exactly once, right after concise`, () => {
        const prompt = buildAskWestaraSystemPrompt({
          locale,
          year: 2026,
          month: 9,
          mode: "bridge",
          filter: "all",
        });
        const block = askAnswerFormatBlock(locale);
        expect(prompt.split(block)).toHaveLength(2);
        expect(prompt).toContain(`${CONCISE[locale]}\n${block}\n`);
        for (const href of ASK_SOURCE_PATHS) {
          expect(block).toContain(href);
        }
        expect(block).toMatch(/90/);
        expect(block).toMatch(/year.*month/i);
        if (locale === "de") {
          expect(block).toMatch(/Kernzahl/);
          expect(block).toMatch(/\*\*Kennzahlen\*\*/);
          expect(block).toMatch(/\*\*Treiber\*\*/);
          expect(block).toMatch(/\*\*Einordnung\*\*/);
        } else {
          expect(block).toMatch(/key figure/i);
          expect(block).toMatch(/\*\*Key figures\*\*/);
          expect(block).toMatch(/\*\*Drivers\*\*/);
          expect(block).toMatch(/\*\*Context\*\*/);
        }
        if (locale === "de") {
          expect(block).toMatch(/Nur Fakten aus diesen Büchern/);
          expect(block).toMatch(/du solltest/);
        } else {
          expect(block).toMatch(/Facts from these books only/i);
          expect(block).toMatch(/you should/i);
        }
        for (const line of UNCHANGED[locale]) {
          expect(prompt).toContain(line);
        }
      });
    }

    it("lists allowed source paths and period query rules", () => {
      for (const locale of ["de", "en"] as const) {
        const block = askAnswerFormatBlock(locale);
        for (const href of ASK_SOURCE_PATHS) {
          expect(block).toContain(href);
        }
        expect(block).toMatch(/year.*month/i);
        expect(block).not.toMatch(/month=\d{4}-\d{2}/);
      }
    });

    it("FR block uses localized management-summary sections", () => {
      const block = askAnswerFormatBlock("fr");
      expect(block).toMatch(/\*\*Chiffres clés\*\*/);
      expect(block).toMatch(/\*\*Moteurs\*\*/);
      expect(block).toMatch(/Mise en perspective/);
      expect(block).toMatch(/backticks/i);
    });
  });
});

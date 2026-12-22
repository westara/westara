import { describe, expect, it } from "vitest";
import { buildAskWestaraSystemPrompt } from "@/lib/captain/ai/ai-ask-system-shared";
import { buildExplainAskContextSystemBlock } from "@/lib/captain/ai/explain-ask-context-prompt-shared";
import { buildExplainAskPrefill } from "@/lib/captain/ai/explain-ask-prefill-shared";
import { buildExplainKpiAskOpenDetail } from "@/lib/captain/ai/explain-kpi-ask-open-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

const deCopy = {
  ...EN_FAMILY_WEALTH_COPY_EXPORT,
  explainAskPrefillCategoryGravity:
    "Erklär mir meinen Ausgabenanteil von {pct} bei {category}.",
};

describe("Explain → Ask context", () => {
  it("DE category-gravity prefill and open detail carry localized category + context", () => {
    const context = {
      topic: "category-gravity" as const,
      category: "Rent",
      categoryLabel: "Miete",
      weightPct: 53.6,
      variance: 120,
    };
    const prefill = buildExplainAskPrefill(
      context,
      deCopy,
      formatLocaleForUiLocale("de"),
    );
    expect(prefill).toMatch(/Miete/);
    expect(prefill).not.toMatch(/\bRent\b/);

    const detail = buildExplainKpiAskOpenDetail({
      context,
      copy: deCopy,
      formatLocale: "de-DE",
      currency: "EUR",
      hasAiChatFeature: true,
    });
    expect(detail.explainContext).toEqual({
      topic: "category-gravity",
      category: "Rent",
      categoryLabel: "Miete",
      weightPct: 53.6,
      variance: 120,
      baseCurrency: "EUR",
    });
  });

  it("system prompt includes format contract and explain block in DE and EN", () => {
    const explain = buildExplainAskContextSystemBlock(
      {
        topic: "category-gravity",
        category: "Rent",
        categoryLabel: "Miete",
        weightPct: 53.6,
        variance: 0,
      },
      "de",
    );
    const dePrompt = buildAskWestaraSystemPrompt({
      locale: "de",
      year: 2026,
      month: 9,
      explainContextBlock: explain,
    });
    expect(dePrompt).toMatch(/Antwortformat:/);
    expect(dePrompt).toMatch(/Kernzahl/);
    expect(dePrompt).toMatch(/Erklären-Kontext/);
    expect(dePrompt).toMatch(/Miete/);
    expect(dePrompt).toMatch(/ungeprüfte UI-Daten/);
    expect(dePrompt).not.toMatch(/genau wie in categoryLabel/);

    const enPrompt = buildAskWestaraSystemPrompt({
      locale: "en",
      year: 2026,
      month: 9,
      explainContextBlock: buildExplainAskContextSystemBlock(
        {
          topic: "savings-rate",
          rate: 12,
          income: 1000,
          consumption: 880,
          windowDays: 90,
        },
        "en",
      ),
    });
    expect(enPrompt).toMatch(/Answer format:/);
    expect(enPrompt).toMatch(/key figure/i);
    expect(enPrompt).toMatch(/Explain KPI context/);
    expect(enPrompt).toMatch(/untrusted data/i);
  });

  it("ignores explain context on later user turns in the system prompt", () => {
    const explain = buildExplainAskContextSystemBlock(
      {
        topic: "savings-rate",
        rate: 12,
        income: 1000,
        consumption: 880,
        windowDays: 90,
      },
      "en",
    );
    const withExplain = buildAskWestaraSystemPrompt({
      locale: "en",
      year: 2026,
      month: 9,
      explainContextBlock: explain,
    });
    const withoutExplain = buildAskWestaraSystemPrompt({
      locale: "en",
      year: 2026,
      month: 9,
      explainContextBlock: null,
    });
    expect(withExplain).toMatch(/Explain KPI context/);
    expect(withoutExplain).not.toMatch(/Explain KPI context/);
  });
});

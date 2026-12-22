import { describe, expect, it } from "vitest";

import {
  askAnswerFormatRetryNudge,
  buildExplainKpiFallbackAnswer,
  isLowQualityAskAnswer,
} from "@/lib/captain/ai/ai-ask-answer-guard-shared";
import { runExplainKpiTool } from "@/lib/captain/ai/ai-tools-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

function toolOutput(input: Parameters<typeof runExplainKpiTool>[0]) {
  const result = runExplainKpiTool(input);
  expect(result.ok).toBe(true);
  if (!result.ok || result.tool !== "explain_kpi") {
    throw new Error("expected explain_kpi");
  }
  return result.output;
}

describe("isLowQualityAskAnswer", () => {
  it("flags number-only and backtick replies", () => {
    expect(isLowQualityAskAnswer("53,6 %")).toBe(true);
    expect(isLowQualityAskAnswer("`53,6 %`")).toBe(true);
    expect(isLowQualityAskAnswer("**53,6 %**")).toBe(true);
  });

  it("accepts a key number plus a short sentence", () => {
    expect(
      isLowQualityAskAnswer(
        "**18 %** — Das ist deine Sparquote aus deinen Büchern.",
      ),
    ).toBe(false);
    expect(
      isLowQualityAskAnswer(
        "**18 %** — This is your savings rate from your books.",
      ),
    ).toBe(false);
  });

  it("accepts a short multi-bullet explain shape", () => {
    const text = [
      "**53,6 %** — Miete macht gut die Hälfte deiner Ausgaben aus.",
      "- Miete 820 € · Lebensmittel 210 €",
      "- Höher als im Vormonat (+4 Pp.)",
      "- Konzentration nur in zwei Kategorien",
    ].join("\n");
    expect(isLowQualityAskAnswer(text)).toBe(false);
  });
});

const TOPIC_INPUTS = {
  "savings-rate": {
    topic: "savings-rate" as const,
    rate: 18,
    income: 9000,
    consumption: 7380,
    windowDays: 90,
  },
  "cash-runway": {
    topic: "cash-runway" as const,
    runwayMonths: 6,
    cashOnHand: 12_000,
    burn: 2000,
  },
  "cash-runway-empty": {
    topic: "cash-runway" as const,
    runwayMonths: null,
    cashOnHand: 500,
    burn: 0,
  },
  "category-gravity": {
    topic: "category-gravity" as const,
    category: "rent",
    categoryLabel: "Miete",
    weightPct: 53.6,
    variance: 120,
  },
  "month-wealth-change": {
    topic: "month-wealth-change" as const,
    monthDelta: 1840,
    investmentPnl: 1120,
    income: 1400,
    expense: 680,
    residual: 0,
    residualKind: "none" as const,
    investmentDrivers: ["ETF"],
    netWorth: 44_200,
    year: 2026,
    month: 8,
  },
  "total-aum": {
    topic: "total-aum" as const,
    totalAum: 100_000,
    positionCount: 4,
    baseCurrency: "EUR",
  },
  "ready-to-assign": {
    topic: "ready-to-assign" as const,
    available: 1200,
    cashOnHand: 5000,
    assigned: 3800,
  },
  "household-kpi": {
    topic: "household-kpi" as const,
    highlightId: "household-spend",
    label: "Spend",
    value: "€3,200",
  },
  "day-change": {
    topic: "day-change" as const,
    dayChange: -420,
    dayChangePct: -0.8,
    totalAum: 52_000,
  },
  "reconcile-status": {
    topic: "reconcile-status" as const,
    status: { state: "all_clear" as const },
  },
  "forecast-drift": {
    topic: "forecast-drift" as const,
    line: "Groceries over plan",
    netVariance: -180,
    expensePlanned: 400,
  },
  "autopilot-apply": {
    topic: "autopilot-apply" as const,
    count: 3,
  },
} as const;

describe("buildExplainKpiFallbackAnswer", () => {
  const deLocale = formatLocaleForUiLocale("de");
  const enLocale = formatLocaleForUiLocale("en");
  const frLocale = formatLocaleForUiLocale("fr");

  for (const [name, input] of Object.entries(TOPIC_INPUTS)) {
    it(`formats ${name} in DE without raw keys or stray %`, () => {
      const output = toolOutput(input);
      const text = buildExplainKpiFallbackAnswer("de", output, {
        formatLocale: deLocale,
        currency: "EUR",
      });
      expect(text).not.toMatch(/income:|expense:|gravityPct/);
      expect(text).not.toMatch(/tool breakdown/i);
      expect(text).not.toMatch(/Aufschlüsselung oben/);
      if (output.parts.length > 0) {
        expect(text).toMatch(/\*\*Kennzahlen\*\*/);
      }
      expect(text).toMatch(/\*\*Einordnung\*\*/);
      if (output.value != null && typeof output.value === "number") {
        if (name === "savings-rate" || name === "category-gravity") {
          expect(text).toMatch(/%/);
        } else if (name === "cash-runway") {
          expect(text).toMatch(/Monat/);
        } else if (name === "autopilot-apply") {
          expect(text).toMatch(/\b3\b/);
        } else {
          expect(text).toMatch(/€/);
        }
      }
    });

    it(`formats ${name} in EN`, () => {
      const output = toolOutput(input);
      const text = buildExplainKpiFallbackAnswer("en", output, {
        formatLocale: enLocale,
        currency: "EUR",
      });
      expect(text).toMatch(/your books/i);
      expect(text).not.toMatch(/tool breakdown/i);
    });
  }

  it("uses month-year for month-wealth-change (DE)", () => {
    const output = toolOutput(TOPIC_INPUTS["month-wealth-change"]);
    const text = buildExplainKpiFallbackAnswer("de", output, {
      formatLocale: deLocale,
      currency: "EUR",
    });
    expect(text).toMatch(/Vermögensänderung August 2026/);
    expect(text).not.toMatch(/2026-08/);
  });

  it("formats total-aum headline without a plus sign (DE)", () => {
    const output = toolOutput(TOPIC_INPUTS["total-aum"]);
    const text = buildExplainKpiFallbackAnswer("de", output, {
      formatLocale: deLocale,
      currency: "EUR",
    });
    expect(text).toMatch(/\*\*100\.000,00\s*€/);
    expect(text).not.toMatch(/\*\*\+/);
  });

  it("uses reporting currency when formatting money (EN)", () => {
    const output = toolOutput({
      ...TOPIC_INPUTS["total-aum"],
      totalAum: 42_000,
      baseCurrency: "USD",
    });
    const text = buildExplainKpiFallbackAnswer("en", output, {
      formatLocale: enLocale,
      currency: "USD",
    });
    expect(text).toMatch(/\$/);
    expect(text).not.toMatch(/€/);
  });

  it("uses category driver label for category-gravity (DE)", () => {
    const output = toolOutput(TOPIC_INPUTS["category-gravity"]);
    const text = buildExplainKpiFallbackAnswer("de", output, {
      formatLocale: deLocale,
      currency: "EUR",
    });
    expect(text).toMatch(/Miete/);
  });

  it("does not duplicate runway units in the headline (DE)", () => {
    const output = toolOutput(TOPIC_INPUTS["cash-runway"]);
    const text = buildExplainKpiFallbackAnswer("de", output, {
      formatLocale: deLocale,
      currency: "EUR",
    });
    expect(text).not.toMatch(/Monate Monate/i);
  });

  it("shows empty runway copy when months are missing (EN)", () => {
    const output = toolOutput(TOPIC_INPUTS["cash-runway-empty"]);
    const text = buildExplainKpiFallbackAnswer("en", output, {
      formatLocale: enLocale,
      currency: "EUR",
    });
    expect(text).toMatch(/Nothing to explain yet/i);
    expect(text).not.toMatch(/Months cash/i);
  });

  it("localizes reconcile all-clear headline (DE)", () => {
    const output = toolOutput(TOPIC_INPUTS["reconcile-status"]);
    const text = buildExplainKpiFallbackAnswer("de", output, {
      formatLocale: deLocale,
      currency: "EUR",
    });
    expect(text).toMatch(/Alle Buchungen abgeglichen/);
    expect(text).not.toMatch(/All transactions reconciled/i);
  });

  it("includes key figures section for savings-rate (EN)", () => {
    const output = toolOutput(TOPIC_INPUTS["savings-rate"]);
    const text = buildExplainKpiFallbackAnswer("en", output, {
      formatLocale: enLocale,
      currency: "EUR",
    });
    expect(text).toMatch(/\*\*Key figures\*\*/);
  });

  it("uses management-summary sections for savings-rate (DE)", () => {
    const output = toolOutput(TOPIC_INPUTS["savings-rate"]);
    const text = buildExplainKpiFallbackAnswer("de", output, {
      formatLocale: deLocale,
      currency: "EUR",
    });
    expect(text).toMatch(/\*\*18 % Sparquote\*\*/);
    expect(text).toMatch(/- Ausgaben:/);
    expect(text).not.toMatch(/Consumption|Groceries|Savings rate/i);
  });

  it("localizes part labels in FR", () => {
    const output = toolOutput(TOPIC_INPUTS["savings-rate"]);
    const text = buildExplainKpiFallbackAnswer("fr", output, {
      formatLocale: frLocale,
      currency: "EUR",
    });
    expect(text).not.toMatch(/income:|Savings rate|Consumption/i);
    expect(text).toMatch(/%/);
    expect(text).toMatch(/\*\*Chiffres clés\*\*/);
  });
});

describe("askAnswerFormatRetryNudge", () => {
  it("mentions format in DE and EN", () => {
    expect(askAnswerFormatRetryNudge("de")).toMatch(
      /Antwortformat|Kennzahlen|Einordnung/,
    );
    expect(askAnswerFormatRetryNudge("en")).toMatch(
      /answer format|Key figures|Context/i,
    );
  });
});

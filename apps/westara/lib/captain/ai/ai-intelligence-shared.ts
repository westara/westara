/** Client-safe AI Market Intelligence Hub types, prompts, and local fallbacks. */

import type { CaptainLocale } from "@/lib/i18n/config";

export const AI_INTELLIGENCE_DISCLAIMER =
  "Not financial advice • For educational and demo purposes only. You confirm every trade.";

export const AI_INTELLIGENCE_DISCLAIMER_DE =
  "Kein Finanzrat • Nur zu Bildungs- und Demo-Zwecken. Du bestätigst jeden Trade.";

export type IntelligenceTask = "budget" | "stock";

export type CaptainVerdict =
  | "strong_buy"
  | "buy"
  | "hold"
  | "sell"
  | "strong_sell";

export const CAPTAIN_VERDICT_LABELS: Record<CaptainVerdict, string> = {
  strong_buy: "Strong Buy",
  buy: "Buy",
  hold: "Hold",
  sell: "Sell",
  strong_sell: "Strong Sell",
};

export const CAPTAIN_VERDICT_LABELS_DE: Record<CaptainVerdict, string> = {
  strong_buy: "Starker Kauf",
  buy: "Kauf",
  hold: "Halten",
  sell: "Verkauf",
  strong_sell: "Starker Verkauf",
};

export type IntelligenceChartPoint = {
  label: string;
  value: number;
  secondary?: number;
};

export type BudgetScenario = {
  name: string;
  monthlyDeltaEur: number;
  narrative: string;
};

export type BudgetIntelligenceResult = {
  headline: string;
  summaryMarkdown: string;
  insights: {
    title: string;
    detail: string;
    priority: "high" | "medium" | "low";
  }[];
  categoryChart: IntelligenceChartPoint[];
  trendChart: IntelligenceChartPoint[];
  scenarios: BudgetScenario[];
  recommendations: string[];
  modelId: string;
  source: "grok" | "local";
};

export type StockIntelligenceResult = {
  symbol: string;
  verdict: CaptainVerdict;
  confidencePct: number;
  headline: string;
  summaryMarkdown: string;
  keyReasons: string[];
  risks: string[];
  riskRewardRatio: string;
  suggestedPositionPct: number;
  sentimentScore: number;
  crowdPsychology: string;
  momentumSummary: string;
  macroOverlay: string;
  simulateTradeType: "buy" | "sell" | "hold";
  modelId: string;
  source: "grok" | "local";
};

export type BudgetIntelligenceRequest = {
  year: number;
  month?: number;
  /** Pasted CSV or bank export text (optional). */
  pastedCsv?: string;
  /** Run scenario modeling on top of household rows. */
  includeScenarios?: boolean;
};

export type StockIntelligenceRequest = {
  symbols: string[];
  includePortfolioContext?: boolean;
  useHeavyForTrading?: boolean;
  /** full (default) = deep War Room; pulse = cheap watchlist stance. */
  mode?: "full" | "pulse";
};

export const INTELLIGENCE_SAMPLE_PROMPTS = {
  budget: [
    "Analyze my March spending vs plan and flag the top 3 optimization levers.",
    "Forecast Q4 cash flow if groceries rise 12% and we cut subscriptions 20%.",
    "Which categories are consistently over budget — suggest a rebalancing scenario.",
  ],
  stock: [
    "AAPL — crowd psychology + momentum + verdict with position size for a 12-position fleet.",
    "NVDA, MSFT — compare sentiment skew and macro overlay for EU captain base EUR.",
    "SAP.DE — Hold or trim? Risk/reward with confidence % and simulate trade CTA.",
  ],
} as const;

export function verdictTone(
  verdict: CaptainVerdict,
): "positive" | "neutral" | "negative" {
  if (verdict === "strong_buy" || verdict === "buy") return "positive";
  if (verdict === "strong_sell" || verdict === "sell") return "negative";
  return "neutral";
}

export function parseBudgetCsvPaste(text: string): {
  rows: { date: string; category: string; amount: number; note?: string }[];
  errors: string[];
} {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { rows: [], errors: ["No rows found"] };

  const rows: {
    date: string;
    category: string;
    amount: number;
    note?: string;
  }[] = [];
  const errors: string[] = [];
  const start = lines[0]?.toLowerCase().includes("date") ? 1 : 0;

  for (let i = start; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t]/).map((p) => p.trim());
    if (parts.length < 3) {
      errors.push(`Line ${i + 1}: need date, category, amount`);
      continue;
    }
    const amount = Number(parts[2].replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(amount)) {
      errors.push(`Line ${i + 1}: invalid amount`);
      continue;
    }
    rows.push({
      date: parts[0],
      category: parts[1],
      amount: Math.abs(amount),
      note: parts[3],
    });
  }
  return { rows, errors };
}

export function buildLocalBudgetIntelligence(
  year: number,
  month?: number,
  locale: CaptainLocale = "en",
): BudgetIntelligenceResult {
  const isDe = locale === "de";
  const period = month ? `${month}/${year}` : String(year);
  return {
    headline: isDe
      ? `Haushalts-Puls — ${period} (Demo-Analyse)`
      : `Household pulse — ${period} (Demo analysis)`,
    summaryMarkdown: isDe
      ? `### Budget-Kommandozentrale (offline)\n\nPrüfe den **Grok-Status** unter Integrationen für Live-Szenarien. Der Demo-Modus zeigt, wie Prognosen, Kategorie-Charts und Tipps formatiert werden.`
      : `### Insights (offline)\n\nCheck **Grok status** under Integrations for live scenario modeling. Demo mode shows how the spending analyst will format forecasts, category charts, and optimization bullets.`,
    insights: isDe
      ? [
          {
            title: "Fixkosten stabil",
            detail:
              "Wiederkehrende Rechnungen liegen innerhalb von 3 % des Plans — Spielraum für Umschichtung in Ersparnisse.",
            priority: "medium",
          },
          {
            title: "Flexible Ausgaben-Drift",
            detail:
              "Essen gehen + Abos trenden +8 % vs. Plan — prime Ziel für Optimierung.",
            priority: "high",
          },
        ]
      : [
          {
            title: "Fixed costs stable",
            detail:
              "Recurring bills are within 3% of plan — room to redirect to savings.",
            priority: "medium",
          },
          {
            title: "Flexible spend drift",
            detail:
              "Dining + subscriptions trending +8% vs plan — prime optimization target.",
            priority: "high",
          },
        ],
    categoryChart: [
      { label: "Housing", value: 1200, secondary: 1180 },
      { label: "Groceries", value: 520, secondary: 480 },
      { label: "Transport", value: 180, secondary: 200 },
      { label: "Leisure", value: 240, secondary: 180 },
    ],
    trendChart: [
      { label: "Jan", value: 3200, secondary: 3000 },
      { label: "Feb", value: 3050, secondary: 3000 },
      { label: "Mar", value: 3380, secondary: 3100 },
    ],
    scenarios: isDe
      ? [
          {
            name: "Abos um 15 % kürzen",
            monthlyDeltaEur: 85,
            narrative:
              "Spart über 1.000 € jährlich, ohne das Wesentliche anzutasten.",
          },
        ]
      : [
          {
            name: "Trim subscriptions 15%",
            monthlyDeltaEur: 85,
            narrative: "Frees €1k+ annually without touching essentials.",
          },
        ],
    recommendations: isDe
      ? [
          "API-Credits aktivieren und mit Haushaltsdaten aus Einnahmen & Ausgaben neu starten.",
          "Bankdaten im Import-Tab einfügen für Ad-hoc-Importe.",
        ]
      : [
          "Enable API credits and re-run with household data loaded from Actuals.",
          "Import a bank statement in the Connect tab for ad-hoc imports.",
        ],
    modelId: "local-demo",
    source: "local",
  };
}

export function buildLocalStockIntelligence(
  symbol: string,
  locale: CaptainLocale = "en",
): StockIntelligenceResult {
  const isDe = locale === "de";
  const verdict: CaptainVerdict = "hold";
  const sym = symbol.toUpperCase();
  return {
    symbol: sym,
    verdict,
    confidencePct: 62,
    headline: isDe ? `${sym} — Verdict (Demo)` : `${sym} — Verdict (Demo)`,
    summaryMarkdown: isDe
      ? `### Stock War Room (offline)\n\n**${CAPTAIN_VERDICT_LABELS_DE[verdict]}** bei 62% Konfidenz. Aktiviere **Grok 4 Heavy** Trading-Modus für Live-Sentiment, Momentum-Overlay und flottenbewusste Positionsgröße.`
      : `### Stock War Room (offline)\n\n**${CAPTAIN_VERDICT_LABELS[verdict]}** at 62% confidence. Enable **Grok 4 Heavy** trading mode for live sentiment synthesis, momentum overlay, and fleet-aware position sizing.`,
    keyReasons: isDe
      ? [
          "Momentum-Composite neutral — Radar-Scan abwarten.",
          "Crowd-Psychologie: nur Demo-Narrativ (keine Live-X-API in diesem Build).",
          "Portfolio-Kontext würde Gewichtslimits anpassen, wenn die API verbunden ist.",
        ]
      : [
          "Momentum composite neutral — await Radar scan confirmation.",
          "Crowd psychology: demo narrative only (no live X API in this build).",
          "Portfolio context would adjust weight caps when API is connected.",
        ],
    risks: isDe
      ? ["Makro-Volatilität", "Konzentration wenn bereits >10% Flottengewicht"]
      : ["Macro volatility", "Concentration if already >10% fleet weight"],
    riskRewardRatio: "1.2 : 1 (demo)",
    suggestedPositionPct: 4,
    sentimentScore: 12,
    crowdPsychology: isDe
      ? "Neutraler Retail-Ton — Demo-Platzhalter bis Grok Heavy online ist."
      : "Neutral retail tone — demo placeholder until Grok Heavy is online.",
    momentumSummary: isDe
      ? "RSI mittlere Range · MACD flach · 52W-Stärke durchschnittlich."
      : "RSI mid-range · MACD flat · 52w strength average.",
    macroOverlay: isDe
      ? "Zinsen und EUR-FX würden aus dem Captain-Basiswährungs-Kontext kommen."
      : "Rates and EUR FX would be injected from captain base currency context.",
    simulateTradeType: "hold",
    modelId: "local-demo",
    source: "local",
  };
}

/** Cheap watchlist pulse demo (maps into StockIntelligenceResult for one UI). */
export function buildLocalStockPulse(
  symbol: string,
  locale: CaptainLocale = "en",
): StockIntelligenceResult {
  const isDe = locale === "de";
  const sym = symbol.toUpperCase();
  return {
    symbol: sym,
    verdict: "hold",
    confidencePct: 58,
    headline: isDe
      ? `${sym} — Watchlist-Puls (Demo)`
      : `${sym} — Watchlist pulse (Demo)`,
    summaryMarkdown: isDe
      ? `### Puls (offline)\n\nKurzcheck: **weiter beobachten**. Aktiviere API-Credits für einen echten Grok-Puls (ohne Heavy).`
      : `### Pulse (offline)\n\nQuick check: **keep watching**. Enable API credits for a real Grok pulse (never Heavy).`,
    keyReasons: isDe
      ? ["Demo-Puls — kein Live-Tape", "Deep Scan für volles Verdict nutzen"]
      : ["Demo pulse — no live tape", "Use Deep scan for a full verdict"],
    risks: isDe
      ? ["These bricht bei schwachem Momentum"]
      : ["Thesis breaks if momentum rolls over"],
    riskRewardRatio: "n/a (pulse)",
    suggestedPositionPct: 0,
    sentimentScore: 5,
    crowdPsychology: isDe
      ? "Ruhiges Interesse — Demo-Platzhalter."
      : "Quiet interest — demo placeholder.",
    momentumSummary: isDe
      ? "Neutral bis leicht positiv (Demo)."
      : "Neutral to mildly constructive (demo).",
    macroOverlay: isDe
      ? "Puls lässt Makro-Tiefe aus — Deep Scan nutzen."
      : "Pulse skips macro depth — use Deep scan.",
    simulateTradeType: "hold",
    modelId: "local-pulse",
    source: "local",
  };
}

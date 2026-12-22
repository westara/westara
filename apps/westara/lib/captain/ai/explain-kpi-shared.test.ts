import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildExplainKpiFallbackAnswer } from "@/lib/captain/ai/ai-ask-answer-guard-shared";
import { runExplainKpiTool } from "@/lib/captain/ai/ai-tools-shared";
import {
  buildExplainKpiBlock,
  isExplainKpiEmpty,
} from "@/lib/captain/ai/explain-kpi-shared";
import { monthWealthFooterLines } from "@/lib/captain/bridge/bridge-month-wealth-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import { CAPTAIN_LOCALES, formatLocaleForUiLocale } from "@/lib/i18n/config";
import { westaraAppRoot } from "@/lib/monorepo-root";

describe("buildExplainKpiBlock month-wealth", () => {
  const context = {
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
  };

  it("lists formula parts income − spend even when the card shows cash net", () => {
    const block = buildExplainKpiBlock(context);
    const cashLine = monthWealthFooterLines({
      ...context,
      valuta: 0,
      valutaTrades: [],
      coverage: 0,
      coverageFrom: null,
      coverageTo: null,
      residualLots: [],
      snapshotStartDate: null,
      snapshotStartAum: null,
      snapshotEndDate: null,
      snapshotEndAum: null,
      investmentRealizedPnl: 0,
    }).find((line) => line.id === "cash");

    expect(block.value).toBe(1840);
    expect(block.formulaId).toBe("month-wealth");
    expect(cashLine?.amount).toBe(720);
    expect(block.parts.map((part) => part.id)).toEqual([
      "investment",
      "income",
      "expense",
    ]);
    expect(block.parts.find((part) => part.id === "investment")?.amount).toBe(
      1120,
    );
    expect(block.parts.find((part) => part.id === "income")?.amount).toBe(1400);
    expect(block.parts.find((part) => part.id === "expense")?.amount).toBe(
      -680,
    );
    expect(
      block.citations.some((c) => c.kind === "driver" && c.id === "ETF"),
    ).toBe(true);
  });

  it("includes residual when the card does", () => {
    const withResidual = buildExplainKpiBlock({
      ...context,
      monthDelta: 1900,
      residual: 60,
      residualKind: "cash_in",
    });
    const residual = withResidual.parts.find((part) => part.id === "residual");
    expect(withResidual.formulaId).toBe("month-wealth-rest");
    expect(residual?.amount).toBe(60);
    expect(residual?.residualKind).toBe("cash_in");
  });

  it("names valuta and drops Rest when settlement closes the identity", () => {
    const withValuta = buildExplainKpiBlock({
      ...context,
      monthDelta: 20_000,
      investmentPnl: 30_000,
      income: 7_000,
      expense: 9_000,
      residual: 234.57,
      residualKind: "none",
      valuta: -8_200,
      valutaTrades: ["BKNG · 2026-07-30", "AMZN · 2026-07-30"],
      netWorth: 300_000,
    });
    expect(withValuta.formulaId).toBe("month-wealth-valuta");
    expect(withValuta.parts.map((part) => part.id)).toEqual([
      "investment",
      "income",
      "expense",
      "valuta",
    ]);
    expect(withValuta.parts.find((part) => part.id === "valuta")?.amount).toBe(
      -8_200,
    );
    expect(
      withValuta.citations.some(
        (c) => c.kind === "helper" && c.id === "valuta",
      ),
    ).toBe(true);
    expect(
      withValuta.citations.some(
        (c) => c.kind === "driver" && c.id === "BKNG · 2026-07-30",
      ),
    ).toBe(true);
  });

  it("names holdings catch-up and cites snapshot dates plus lots", () => {
    const withCoverage = buildExplainKpiBlock({
      ...context,
      monthDelta: 80_000,
      investmentPnl: 4_380,
      income: 7_600,
      expense: 5_720,
      residual: 16_595.68,
      residualKind: "new_lots",
      coverage: 60_000.25,
      coverageFrom: "2026-06-30",
      coverageTo: "2026-07-01",
      residualLots: ["QCOM · 2026-07-17 · buy", "MSFT · 2026-07-14 · buy"],
      snapshotStart: "2026-06-30 · 220000",
      snapshotEnd: "2026-07-31 · 300000",
      netWorth: 300_000,
      year: 2026,
      month: 7,
    });
    expect(withCoverage.parts.map((part) => part.id)).toEqual([
      "investment",
      "income",
      "expense",
      "coverage",
      "residual",
    ]);
    expect(
      withCoverage.parts.find((part) => part.id === "coverage")?.amount,
    ).toBe(60_000.25);
    expect(
      withCoverage.citations.some(
        (c) => c.kind === "helper" && c.id === "coverage",
      ),
    ).toBe(true);
    expect(
      withCoverage.citations.some(
        (c) => c.kind === "driver" && c.id === "2026-06-30 → 2026-07-01",
      ),
    ).toBe(true);
    expect(
      withCoverage.citations.some(
        (c) => c.kind === "driver" && c.id === "QCOM · 2026-07-17 · buy",
      ),
    ).toBe(true);
  });
});

describe("buildExplainKpiBlock other topics", () => {
  it("lists total AUM plus unsettled cash when present", () => {
    const block = buildExplainKpiBlock({
      topic: "total-aum",
      totalAum: 100_000,
      positionCount: 4,
      baseCurrency: "EUR",
      unsettledCashDelta: -2500,
      unsettledTradeLabels: ["QCOM · 2026-08-29"],
    });
    expect(block.value).toBe(100_000);
    expect(block.parts.map((part) => part.id)).toEqual([
      "totalAum",
      "positions",
      "unsettledCash",
    ]);
    expect(
      block.parts.find((part) => part.id === "unsettledCash")?.amount,
    ).toBe(-2500);
    expect(
      block.citations.some(
        (c) => c.kind === "helper" && c.id === "pending-settlement",
      ),
    ).toBe(true);
    expect(
      block.citations.some(
        (c) => c.kind === "driver" && c.id === "QCOM · 2026-08-29",
      ),
    ).toBe(true);
  });

  it("lists ready-to-assign figures without recomputing", () => {
    const block = buildExplainKpiBlock({
      topic: "ready-to-assign",
      available: 1200,
      cashOnHand: 5000,
      assigned: 3800,
      periodLabel: "July 2026",
    });
    expect(block.value).toBe(1200);
    expect(block.parts).toEqual([
      { id: "available", amount: 1200 },
      { id: "cashOnHand", amount: 5000 },
      { id: "assigned", amount: 3800 },
    ]);
  });

  it("marks a missing headline as empty", () => {
    expect(
      isExplainKpiEmpty({
        topic: "household-kpi",
        value: null,
        valueText: null,
        formulaId: null,
        parts: [],
        citations: [],
        periodLabel: null,
      }),
    ).toBe(true);
  });
});

const EN_KPI_LABEL_SNIPPETS = [
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartSavingsRate,
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartConsumption,
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartBurn,
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartRunwayMonths,
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartGravityPct,
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartUnsettledCash,
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartValuta,
  EN_FAMILY_WEALTH_COPY_EXPORT.explainSheetPartCoverage,
];

const FALLBACK_TOPIC_INPUTS = [
  {
    topic: "savings-rate" as const,
    rate: 12,
    income: 5000,
    consumption: 4400,
    windowDays: 90,
  },
  {
    topic: "cash-runway" as const,
    runwayMonths: 4,
    cashOnHand: 8000,
    burn: 2000,
  },
  {
    topic: "category-gravity" as const,
    category: "rent",
    categoryLabel: "Miete",
    weightPct: 40,
    variance: 50,
  },
] as const;

describe("explain KPI copy locales", () => {
  it("fallback answers avoid English KPI labels in non-EN locales", () => {
    const nonEn = CAPTAIN_LOCALES.filter((locale) => locale !== "en");
    for (const locale of nonEn) {
      for (const input of FALLBACK_TOPIC_INPUTS) {
        const result = runExplainKpiTool(input);
        expect(result.ok).toBe(true);
        if (!result.ok || result.tool !== "explain_kpi") continue;
        const text = buildExplainKpiFallbackAnswer(locale, result.output, {
          formatLocale: formatLocaleForUiLocale(locale),
          currency: "EUR",
        });
        for (const label of EN_KPI_LABEL_SNIPPETS) {
          expect(text).not.toContain(label);
        }
      }
    }
  });
});

describe("Explain icon opens Ask", () => {
  it("routes through useOpenExplainKpiAsk from ExplainNumberLink", () => {
    const root = westaraAppRoot();
    const src = readFileSync(
      path.join(root, "components/captain/explain-number-link.tsx"),
      "utf8",
    );
    expect(src).toContain("useOpenExplainKpiAsk");
    expect(src).not.toMatch(/requestExplainKpi/);
  });
});

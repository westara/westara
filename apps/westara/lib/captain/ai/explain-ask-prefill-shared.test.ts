import { describe, expect, it } from "vitest";

import { buildExplainAskPrefill } from "@/lib/captain/ai/explain-ask-prefill-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

const deCopy: FamilyWealthCopy = {
  ...EN_FAMILY_WEALTH_COPY_EXPORT,
  explainAskPrefillSavingsRate:
    "Erklär mir meine Sparquote von {rate} (letzte {days} Tage).",
  explainAskPrefillCashRunway:
    "Erklär mir meine Liquiditätsreserve von {months}.",
  explainAskPrefillCashRunwayEmpty: "Erklär mir meine Liquiditätsreserve.",
  explainAskPrefillRunwayUnit: "Monate",
  explainAskPrefillCategoryGravity:
    "Erklär mir meinen Ausgabenanteil von {pct} bei {category}.",
  explainAskPrefillMonthWealth:
    "Erklär mir meine Vermögensänderung von {delta} im {period}.",
  explainAskPrefillGeneric: "Erklär mir diese Zahl.",
  explainSheetAskCta: "Frag Westara dazu",
};

describe("buildExplainAskPrefill", () => {
  const deLocale = formatLocaleForUiLocale("de");

  it("names savings rate and the 90-day window (DE)", () => {
    const text = buildExplainAskPrefill(
      {
        topic: "savings-rate",
        rate: 18,
        income: 9000,
        consumption: 7380,
        windowDays: 90,
      },
      deCopy,
      deLocale,
    );
    expect(text).toBe("Erklär mir meine Sparquote von 18 % (letzte 90 Tage).");
  });

  it("names cash runway with months unit (DE)", () => {
    const text = buildExplainAskPrefill(
      {
        topic: "cash-runway",
        runwayMonths: 0.6,
        cashOnHand: 2400,
        burn: 4000,
      },
      deCopy,
      deLocale,
    );
    expect(text).toBe("Erklär mir meine Liquiditätsreserve von 0,6 Monate.");
  });

  it("names category gravity share (EN)", () => {
    const text = buildExplainAskPrefill(
      {
        topic: "category-gravity",
        category: "Rent",
        weightPct: 42.5,
        variance: 0,
      },
      EN_FAMILY_WEALTH_COPY_EXPORT,
      "en-DE",
    );
    expect(text).toMatch(/42[,.]5 %/);
    expect(text).toMatch(/Rent/);
    expect(text).toMatch(/^Explain my/i);
  });

  it("names month wealth change with signed amount (DE)", () => {
    const text = buildExplainAskPrefill(
      {
        topic: "month-wealth-change",
        monthDelta: 1840,
        investmentPnl: 1120,
        income: 1400,
        expense: 680,
        residual: 0,
        residualKind: "none",
        investmentDrivers: [],
        netWorth: 44_200,
        year: 2026,
        month: 8,
      },
      deCopy,
      deLocale,
      "EUR",
    );
    expect(text).toMatch(/August 2026|2026/);
    expect(text).not.toMatch(/2026-08/);
    expect(text).toMatch(/1\.840/);
    expect(text).toMatch(/^Erklär mir meine Vermögensänderung/);
  });

  it("uses explain lead copy for household KPI topics", () => {
    const text = buildExplainAskPrefill(
      {
        topic: "household-kpi",
        highlightId: "household-net",
        label: "Net",
        value: "120 €",
      },
      EN_FAMILY_WEALTH_COPY_EXPORT,
    );
    expect(text).toMatch(/120 €/);
    expect(text).not.toBe(
      EN_FAMILY_WEALTH_COPY_EXPORT.explainAskPrefillGeneric,
    );
  });
});

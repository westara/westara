import "server-only";

import { createHash } from "node:crypto";
import { localeFingerprintTag } from "@/lib/captain/ai/ai-insights-fingerprint-shared";
import {
  AI_INSIGHTS_YEAR_SCOPE_MONTH,
  type AiInsightScope,
} from "@/lib/captain/ai/ai-insights-shared";
import { getBridgePageData } from "@/lib/captain/bridge";
import { getBudgetRows } from "@/lib/captain/budget";
import {
  buildCategoryBreakdown,
  filterBudgetByYear,
  filterBudgetByYearMonth,
  summarizeMonthTotals,
} from "@/lib/captain/budget/budget-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { getFleetRows } from "@/lib/captain/fleet";
import { applyCachedPricesToUserHoldings } from "@/lib/captain/pricing/price-service";
import type { CaptainLocale } from "@/lib/i18n/config";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";

export { localeFingerprintTag } from "@/lib/captain/ai/ai-insights-fingerprint-shared";

function hashPayload(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 24);
}

/**
 * Compact signature over Actuals line-items so payee renames / amount edits
 * invalidate Grok cards that cite TOP PAYEES (rollups alone do not change).
 */
async function budgetTxShapeFingerprint(
  userId: string,
  year: number,
  month: number,
  yearScope: boolean,
): Promise<{
  count: number;
  amountCents: number;
  maxUpdatedAt: string | null;
  sample: Array<{
    d: string;
    p: string;
    a: number;
    f: string;
    c: string;
  }>;
}> {
  const txs = yearScope
    ? await getBudgetTransactions(userId, { year, limit: 200 })
    : await getBudgetTransactions(userId, { year, month });

  let amountCents = 0;
  let maxUpdatedAt: string | null = null;
  for (const t of txs) {
    amountCents += Math.round(t.amount * 100);
    if (t.updatedAt && (maxUpdatedAt == null || t.updatedAt > maxUpdatedAt)) {
      maxUpdatedAt = t.updatedAt;
    }
  }

  const sample = txs.slice(0, 80).map((t) => ({
    d: t.date,
    p: t.payee.trim().toLowerCase().slice(0, 48),
    a: Math.round(t.amount * 100),
    f: t.flow,
    c: t.category,
  }));

  return {
    count: txs.length,
    amountCents,
    maxUpdatedAt,
    sample,
  };
}

async function budgetFingerprint(
  userId: string,
  year: number,
  month: number,
): Promise<string> {
  const rows = await getBudgetRows(userId);
  const yearScope = month === AI_INSIGHTS_YEAR_SCOPE_MONTH;
  const scopeRows = yearScope
    ? filterBudgetByYear(rows, year)
    : filterBudgetByYearMonth(rows, year, month);
  const totals = summarizeMonthTotals(scopeRows);
  const categories = buildCategoryBreakdown(scopeRows)
    .slice(0, 24)
    .map((c) => ({
      category: c.category,
      actual: Math.round(c.actual),
      planned: Math.round(c.planned),
    }));

  const txShape = await budgetTxShapeFingerprint(
    userId,
    year,
    month,
    yearScope,
  );

  return hashPayload({
    kind: "budget",
    year,
    month: yearScope ? AI_INSIGHTS_YEAR_SCOPE_MONTH : month,
    scope: yearScope ? "year" : "month",
    totals,
    categories,
    rowCount: scopeRows.length,
    txShape,
  });
}

async function fleetFingerprint(userId: string): Promise<string> {
  await applyCachedPricesToUserHoldings(userId);
  const rows = await getFleetRows(userId);
  const positions = rows
    .slice(0, 32)
    .map((r) => ({
      symbol: r.symbol,
      mv: Math.round(r.marketValue ?? 0),
      mom: r.momentum.score ?? null,
    }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  return hashPayload({ kind: "fleet", positions, count: rows.length });
}

export async function buildAiChatContextFingerprint(
  userId: string,
  mode: "equities" | "budget" | "bridge" | "household" | "contracts",
  year: number,
  month: number,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<string> {
  const loc = localeFingerprintTag(locale);
  let dataSig: string;
  if (mode === "equities") {
    dataSig = await fleetFingerprint(userId);
  } else if (
    mode === "budget" ||
    mode === "household" ||
    mode === "contracts"
  ) {
    dataSig = await budgetFingerprint(userId, year, month);
  } else {
    dataSig = await buildInsightsDataFingerprint(
      userId,
      "bridge",
      year,
      month,
      locale,
    );
    // buildInsightsDataFingerprint already includes locale — return as-is
    return dataSig;
  }
  return hashPayload({ kind: "chat", mode, locale: loc, dataSig });
}

export async function buildInsightsDataFingerprint(
  userId: string,
  scope: AiInsightScope,
  year: number,
  month: number,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<string> {
  const loc = localeFingerprintTag(locale);

  if (scope === "budget") {
    const dataSig = await budgetFingerprint(userId, year, month);
    return hashPayload({ kind: "budget", locale: loc, dataSig });
  }

  if (scope === "fleet") {
    const dataSig = await fleetFingerprint(userId);
    return hashPayload({ kind: "fleet", locale: loc, dataSig });
  }

  const [budgetSig, bridge, fleetSig] = await Promise.all([
    budgetFingerprint(userId, year, month),
    getBridgePageData(userId),
    fleetFingerprint(userId),
  ]);

  return hashPayload({
    kind: "bridge",
    locale: loc,
    year,
    month,
    budgetSig,
    fleetSig,
    totalAum: Math.round(bridge.totalAum),
    dayChangePct:
      bridge.dayChangePct == null
        ? null
        : Number(bridge.dayChangePct.toFixed(2)),
    cashPct: Number(bridge.treasury.cashPct.toFixed(1)),
  });
}

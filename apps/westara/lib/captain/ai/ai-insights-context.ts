import "server-only";

import { buildBudgetTransactionInsightsBlock } from "@/lib/captain/ai/ai-budget-insights-tx-context-shared";
import {
  type AiEquityLabels,
  buildAiEquitySnapshotContext,
  EN_AI_EQUITY_LABELS,
} from "@/lib/captain/ai/ai-equity-context-shared";
import type { AiInsightScope } from "@/lib/captain/ai/ai-insights-shared";
import {
  AI_INSIGHTS_YEAR_SCOPE_MONTH,
  privacyRulesForInsightsScope,
} from "@/lib/captain/ai/ai-insights-shared";
import { aiModelWriteInLanguageLine } from "@/lib/captain/ai/ai-response-locale-shared";
import {
  buildBudgetMonthContextBlock,
  buildBudgetYearContextBlock,
  sortCategoriesByPlanVariance,
} from "@/lib/captain/ai/ai-scoped-budget-context";
import {
  type Art9XaiOutboundContext,
  createArt9XaiOutboundMaskState,
  filterInsightCategoryBreakdownForXaiOutbound,
  maskCategoryForXaiOutbound,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import { getBridgeBarStats, getBridgePageData } from "@/lib/captain/bridge";
import { formatCashTreasuryLabel } from "@/lib/captain/bridge/treasury-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import { getBudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules";
import {
  buildCategoryBreakdown,
  filterBudgetByYear,
  filterBudgetByYearMonth,
  periodLabel,
  summarizeMonthCashFlow,
  yearPeriodLabel,
} from "@/lib/captain/budget/budget-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { formatMoney } from "@/lib/captain/core/formatters";
import { getFleetRows } from "@/lib/captain/fleet";
import { applyCachedPricesToUserHoldings } from "@/lib/captain/pricing/price-service";
import { getCaptainProfile } from "@/lib/captain/profile";
import type { CaptainLocale } from "@/lib/i18n/config";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

export type AiInsightsContextBundle = {
  scope: AiInsightScope;
  periodLabel: string | null;
  context: string;
};

type InsightsChatMessages = {
  headings?: Record<string, string>;
  contextLabels?: Record<string, string>;
  equityLabels?: Partial<AiEquityLabels>;
  privacyRules?: {
    budgetOrHousehold?: string[];
    equities?: string[];
    bridge?: string[];
  };
  insightsExtras?: Record<string, string>;
};

function getChatMsgs(locale: CaptainLocale): InsightsChatMessages {
  const root = (locale === "de" ? deMessages : enMessages) as {
    aiChat?: InsightsChatMessages;
  };
  return root.aiChat ?? {};
}

function tLabel(
  locale: CaptainLocale,
  key: string,
  vars?: Record<string, string>,
): string {
  const msgs = getChatMsgs(locale);
  let val = msgs.contextLabels?.[key] ?? msgs.headings?.[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      val = val.replace(new RegExp(`\\{${k}\\}`, "g"), v);
    }
  }
  return val;
}

function equityLabelsFor(locale: CaptainLocale): AiEquityLabels {
  return {
    ...EN_AI_EQUITY_LABELS,
    ...(getChatMsgs(locale).equityLabels ?? {}),
  };
}

function insightsExtra(
  locale: CaptainLocale,
  key: string,
  fallbackEn: string,
  fallbackDe: string,
): string {
  const extras = getChatMsgs(locale).insightsExtras;
  if (extras?.[key]) return extras[key];
  return locale === "de" ? fallbackDe : fallbackEn;
}

async function buildHouseholdSnippets(
  userId: string,
  year: number,
  month: number,
  rows: Awaited<ReturnType<typeof getBudgetRows>>,
  locale: CaptainLocale,
  options: { includeRules?: boolean; currency: string },
): Promise<string[]> {
  const monthRows = filterBudgetByYearMonth(rows, year, month);
  const cashFlow = summarizeMonthCashFlow(monthRows);
  const bar = await getBridgeBarStats(userId);
  const envelope = computeBudgetEnvelopeSnapshot(
    bar.hasData ? bar.treasury.cashValue : 0,
    rows,
    year,
    month,
  );
  const analytics = await getBudgetRulesAnalytics(userId, year, month);
  const hitRateLine =
    analytics.hitRatePct != null
      ? `${analytics.hitRatePct.toFixed(0)}% (${analytics.ruleAssistedCount}/${analytics.totalTransactions})`
      : insightsExtra(
          locale,
          "noTransactions",
          "— (no transactions this month)",
          "— (keine Umsätze diesen Monat)",
        );

  const heading = insightsExtra(
    locale,
    "householdSnapshot",
    "HOUSEHOLD SNAPSHOT:",
    "HAUSHALTS-SCHNAPPSCHUSS:",
  );
  const money = (value: number) => formatMoney(value, options.currency, true);

  const lines = [
    heading,
    `- ${tLabel(locale, "netCashFlowMonth")}: ${money(cashFlow.netActual)} (${tLabel(locale, "planned")} ${money(cashFlow.netPlanned)})`,
    `- ${tLabel(locale, "cashOnHand")}: ${bar.hasData ? money(bar.treasury.cashValue) : "—"}`,
    `- ${tLabel(locale, "readyToAssign")}: ${money(envelope.available)} (${tLabel(locale, "assigned")} ${money(envelope.assigned)})`,
    envelope.overspent.length
      ? `- ${tLabel(locale, "overspentEnvelopes")}: ${envelope.overspent.map((o) => o.category).join(", ")}`
      : `- ${tLabel(locale, "overspentEnvelopes")}: ${tLabel(locale, "overspentNone")}`,
    `- ${insightsExtra(locale, "autopilotHitRate", "Autopilot rules hit rate this month", "Trefferquote Autopilot-Regeln diesen Monat")}: ${hitRateLine}`,
  ];

  if (options.includeRules) {
    lines.push(
      "",
      insightsExtra(
        locale,
        "autopilotNote",
        "NOTE: Autopilot rules assist imports — cite as “Autopilot rules” plus the hit rate, never bare Autopilot, never individual payee rules.",
        "HINWEIS: Autopilot-Regeln unterstützen Importe — als „Autopilot-Regeln“ plus Trefferquote nennen, nicht nacktes Autopilot, keine einzelnen Empfänger-Regeln.",
      ),
    );
  }

  return lines;
}

export async function buildAiInsightsContext(
  userId: string,
  scope: AiInsightScope,
  year?: number,
  month?: number,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
  options?: {
    focusCategory?: string | null;
    xaiArt9?: Art9XaiOutboundContext;
  },
): Promise<AiInsightsContextBundle> {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth() + 1;
  const labels = equityLabelsFor(locale);
  const focusCategory = options?.focusCategory?.trim() || null;
  const xaiArt9 = options?.xaiArt9;
  const art9MaskState = xaiArt9 ? createArt9XaiOutboundMaskState() : null;
  const labelCategoryForXai = (category: string) => {
    if (!xaiArt9 || !art9MaskState) return category;
    return maskCategoryForXaiOutbound(category, xaiArt9, art9MaskState);
  };
  const profile = await getCaptainProfile(userId);
  const currency = profile.baseCurrency;
  const money = (value: number) => formatMoney(value, currency, true);

  if (scope === "budget") {
    const rows = await getBudgetRows(userId);
    const yearScope = m === AI_INSIGHTS_YEAR_SCOPE_MONTH;

    // Line-item context (payees / unusual) — full month when available; year = recent page sample.
    const txRows = await getBudgetTransactions(
      userId,
      yearScope
        ? { year: y, category: focusCategory, limit: 200 }
        : { year: y, month: m, category: focusCategory },
    );
    const txBlock = buildBudgetTransactionInsightsBlock(
      txRows.map((t) => ({
        date: t.date,
        payee: t.payee,
        amount: t.amount,
        flow: t.flow,
        category: t.category,
        importHash: t.importHash,
        bankPayee: t.bankPayee,
      })),
      {
        focusCategory,
        locale: locale === "de" ? "de" : "en",
        payeeLimit: 10,
        unusualLimit: 6,
        // Year scope only loads newest 200 — never present as full-year totals.
        isSample: yearScope,
        sampleCap: yearScope ? 200 : undefined,
        currency,
        xaiArt9,
        art9MaskState: art9MaskState ?? undefined,
      },
    );

    // When focusing a category, plan/trend/notable blocks must not cite other categories.
    const planRows = focusCategory
      ? rows.filter((r) => r.category === focusCategory)
      : rows;

    if (yearScope) {
      const period = yearPeriodLabel(y);
      const yearRows = filterBudgetByYear(planRows, y);
      const cashFlow = summarizeMonthCashFlow(yearRows);
      const notableCategories = filterInsightCategoryBreakdownForXaiOutbound(
        sortCategoriesByPlanVariance(buildCategoryBreakdown(yearRows), 6),
        xaiArt9,
      );
      const notableLine =
        notableCategories.length > 0
          ? insightsExtra(
              locale,
              "notableYearSwings",
              `Largest plan vs actual swings (year): ${notableCategories
                .map(
                  (c) =>
                    `${labelCategoryForXai(c.category)} (planned ${money(c.planned)}, actual ${money(c.actual)})`,
                )
                .join("; ")}.`,
              `Größte Plan-vs-Ist-Schwankungen (Jahr): ${notableCategories
                .map(
                  (c) =>
                    `${labelCategoryForXai(c.category)} (Plan ${money(c.planned)}, Ist ${money(c.actual)})`,
                )
                .join("; ")}.`,
            )
          : "";
      const focusNote = focusCategory
        ? insightsExtra(
            locale,
            "focusCategoryNote",
            `FOCUS: All plan/trend/payee lines below are limited to category “${focusCategory}”. Do not discuss other categories.`,
            `FOKUS: Alle Plan-/Trend-/Payee-Zeilen unten gelten nur für die Kategorie „${focusCategory}“. Andere Kategorien nicht thematisieren.`,
          )
        : null;
      const context = [
        focusNote,
        buildBudgetYearContextBlock(planRows, y, {
          categoryLimit: 10,
          trendMonths: 12,
          currency,
          xaiArt9,
          art9MaskState: art9MaskState ?? undefined,
        }),
        "",
        insightsExtra(
          locale,
          "householdSnapshotYear",
          "HOUSEHOLD SNAPSHOT (year):",
          "HAUSHALTS-SCHNAPPSCHUSS (Jahr):",
        ),
        `- ${insightsExtra(locale, "netCashFlowYear", `Net cash flow ${y}`, `Netto-Cashflow ${y}`)}: ${money(cashFlow.netActual)} (${tLabel(locale, "planned")} ${money(cashFlow.netPlanned)})${focusCategory ? (locale === "de" ? " · nur Fokus-Kategorie" : " · focus category only") : ""}`,
        notableLine ? "" : null,
        notableLine || null,
        "",
        txBlock,
        "",
        insightsExtra(
          locale,
          "yearBriefingNote",
          "NOTE: This briefing covers all months of the year, not a single month. Transaction sample is recent lines only.",
          "HINWEIS: Dieses Briefing deckt alle Monate des Jahres ab, nicht einen einzelnen Monat. Transaktions-Stichprobe = neueste Zeilen.",
        ),
      ]
        .filter(Boolean)
        .join("\n");
      return { scope, periodLabel: period, context };
    }

    const period = periodLabel(y, m);
    // Household cash snapshot stays full-household (treasury is not category-scoped).
    const householdSnippets = await buildHouseholdSnippets(
      userId,
      y,
      m,
      rows,
      locale,
      { currency },
    );
    const monthEntries = filterBudgetByYearMonth(planRows, y, m);
    const notableCategories = filterInsightCategoryBreakdownForXaiOutbound(
      sortCategoriesByPlanVariance(buildCategoryBreakdown(monthEntries), 6),
      xaiArt9,
    );
    const notableLine =
      notableCategories.length > 0
        ? insightsExtra(
            locale,
            "notableMonthSwings",
            `Largest plan vs actual swings: ${notableCategories
              .map(
                (c) =>
                  `${labelCategoryForXai(c.category)} (planned ${money(c.planned)}, actual ${money(c.actual)})`,
              )
              .join("; ")}.`,
            `Größte Plan-vs-Ist-Schwankungen: ${notableCategories
              .map(
                (c) =>
                  `${labelCategoryForXai(c.category)} (Plan ${money(c.planned)}, Ist ${money(c.actual)})`,
              )
              .join("; ")}.`,
          )
        : "";

    const budgetHeading =
      getChatMsgs(locale).headings?.householdBudget?.replace(
        "{period}",
        period,
      ) ?? undefined;

    const focusNote = focusCategory
      ? insightsExtra(
          locale,
          "focusCategoryNote",
          `FOCUS: Plan/trend/payee blocks are limited to category “${focusCategory}”. Household cash lines may still show full treasury. Do not invent other categories.`,
          `FOKUS: Plan-/Trend-/Payee-Blöcke gelten nur für „${focusCategory}“. Haushalts-Bargeld kann den vollen Treasury-Stand zeigen. Keine anderen Kategorien erfinden.`,
        )
      : null;

    const context = [
      focusNote,
      buildBudgetMonthContextBlock(planRows, y, m, {
        categoryLimit: 10,
        trendMonths: 4,
        heading: budgetHeading,
        currency,
        xaiArt9,
        art9MaskState: art9MaskState ?? undefined,
      }),
      "",
      ...householdSnippets,
      notableLine ? "" : null,
      notableLine || null,
      "",
      txBlock,
    ]
      .filter(Boolean)
      .join("\n");

    return { scope, periodLabel: period, context };
  }

  await applyCachedPricesToUserHoldings(userId);

  if (scope === "bridge") {
    const bridge = await getBridgePageData(userId);
    const rows = await getBudgetRows(userId);
    const householdSnippets = await buildHouseholdSnippets(
      userId,
      y,
      m,
      rows,
      locale,
      { currency },
    );
    const marketAum = bridge.marketAum || 0;
    const allocationLines = bridge.allocation
      .filter((slice) => slice.key !== "illiquid")
      .slice(0, 4)
      .map((slice) => {
        const pct = marketAum > 0 ? (slice.value / marketAum) * 100 : slice.pct;
        return `- ${slice.label}: ${pct.toFixed(1)}% (${money(slice.value)})`;
      });
    const treasuryLines = bridge.hasFleetData
      ? [
          tLabel(locale, "familyTreasury").includes(".")
            ? tLabel(locale, "familyTreasury")
            : insightsExtra(
                locale,
                "familyTreasury",
                `FAMILY TREASURY (${currency}):`,
                `FAMILIENVERMÖGEN (${currency}):`,
              ),
          `- ${insightsExtra(
            locale,
            "familyMarketAum",
            "Today's prices (cash, stocks, and Bitcoin)",
            "Tageswert (Bargeld, Aktien und Bitcoin zu heutigen Kursen)",
          )}: ${money(bridge.marketAum)}`,
          ...(bridge.dayChangePct != null
            ? [
                `- ${tLabel(locale, "dayChange")}: ${bridge.dayChangePct.toFixed(2)}%`,
              ]
            : []),
          `- ${formatCashTreasuryLabel(bridge.treasury.cashCurrencies, tLabel(locale, "cash"))}: ${money(bridge.treasury.cashValue)} (${bridge.treasury.cashPct.toFixed(1)}%)`,
          `- ${tLabel(locale, "equities")}: ${money(bridge.treasury.equitiesValue)} (${bridge.treasury.equitiesPct.toFixed(1)}%)`,
          `- ${tLabel(locale, "btc")}: ${money(bridge.treasury.btcValue)} (${bridge.btcWeightPct.toFixed(1)}%)`,
        ]
      : [
          insightsExtra(
            locale,
            "familyTreasuryEmpty",
            "FAMILY TREASURY:",
            "FAMILIENVERMÖGEN:",
          ),
          `- ${insightsExtra(locale, "noPortfolio", "(no portfolio data yet)", "(noch keine Portfolio-Daten)")}`,
        ];

    // Fix headings via messages.headings
    const msgs = getChatMsgs(locale);
    if (msgs.headings?.familyTreasury && bridge.hasFleetData) {
      treasuryLines[0] = msgs.headings.familyTreasury;
    }
    if (msgs.headings?.familyTreasuryEmpty && !bridge.hasFleetData) {
      treasuryLines[0] = msgs.headings.familyTreasuryEmpty;
    }
    if (msgs.headings?.noPortfolio && !bridge.hasFleetData) {
      treasuryLines[1] = `- ${msgs.headings.noPortfolio}`;
    }

    const context = [
      msgs.headings?.overviewIntro ??
        insightsExtra(
          locale,
          "overviewIntro",
          "FAMILY WEALTH OVERVIEW — connect household cash with portfolio in plain language.",
          "FAMILIENVERMÖGEN-ÜBERSICHT — verbinde Haushalts-Bargeld und Portfolio in klarer Sprache.",
        ),
      insightsExtra(
        locale,
        "savingsCardHint",
        "Include one insight card on savings vs investing when both household and portfolio data exist.",
        "Eine Insight-Karte zu Sparen vs. Investieren, wenn Haushalt und Portfolio existieren.",
      ),
      "",
      ...treasuryLines,
      "",
      buildAiEquitySnapshotContext(await getFleetRows(userId), {
        heading:
          msgs.headings?.equitiesOverview ??
          insightsExtra(
            locale,
            "equitiesOverview",
            "EQUITIES OVERVIEW",
            "AKTIEN-ÜBERSICHT",
          ),
        maxPositions: 6,
        includeMovers: true,
        maxMovers: 4,
        labels,
      }),
      "",
      insightsExtra(
        locale,
        "allocationSlices",
        "PORTFOLIO ALLOCATION SLICES:",
        "PORTFOLIO-ALLOKATION:",
      ),
      allocationLines.length
        ? allocationLines.join("\n")
        : `- ${insightsExtra(locale, "noFleetData", "(no fleet data)", "(keine Flottendaten)")}`,
      "",
      ...householdSnippets,
    ]
      .filter(Boolean)
      .join("\n");

    return {
      scope,
      periodLabel: periodLabel(y, m),
      context,
    };
  }

  const rows = await getFleetRows(userId);
  const msgs = getChatMsgs(locale);
  const context = buildAiEquitySnapshotContext(rows, {
    heading:
      msgs.headings?.equitiesSnapshot ??
      insightsExtra(
        locale,
        "equitiesHoldings",
        "EQUITIES HOLDINGS",
        "AKTIEN-POSITIONEN",
      ),
    maxPositions: 8,
    includeMovers: true,
    maxMovers: 4,
    labels,
  });

  return {
    scope,
    periodLabel: insightsExtra(
      locale,
      "currentEquities",
      "Current equities",
      "Aktuelle Aktien",
    ),
    context,
  };
}

function localizedPrivacyRules(
  scope: AiInsightScope,
  locale: CaptainLocale,
): string[] {
  const msgs = getChatMsgs(locale);
  if (scope === "budget") return [];
  if (scope === "bridge") {
    const rules = msgs.privacyRules?.bridge;
    if (rules?.length) return rules.map((r) => `- ${r}`);
  }
  if (scope === "fleet") {
    const rules = msgs.privacyRules?.equities;
    if (rules?.length) return rules.map((r) => `- ${r}`);
  }
  return privacyRulesForInsightsScope(scope);
}

export function buildAiInsightsSystemPrompt(
  bundle: AiInsightsContextBundle,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): string {
  const isDe = locale === "de";
  const scopeGuide: Record<AiInsightScope, string> = {
    budget: isDe
      ? "Karten-Job (genau so): (1) EIN Gewinn — ermutigend, mit konkreter €/%-Zahl aus den Daten; (2) EIN Wachpunkt — benannte Kategorie oder Payee + €; (3) EIN nächster Schritt — Link zu /budget/spend (mit year/month/category wenn sinnvoll). Keine Karte nur „größte Kategorie“ ohne Warum/Nächster Schritt. Nutze TOP-Payees und auffällige Ausgaben."
      : "Card jobs (exactly): (1) ONE win — encouraging, with a concrete €/% from the data; (2) ONE watch — named category or payee + €; (3) ONE next step — link to /budget/spend (with year/month/category when useful). No card that only restates “largest category” without why/next step. Use TOP PAYEES and UNUSUAL EXPENSES.",
    bridge: isDe
      ? "Betrachte Familienvermögen ganzheitlich: Haushalts-Bargeld, bereit zuzuweisen, Trefferquote der Autopilot-Regeln UND Aktien-Mover. Wenn Bargeld und Investments existieren, eine Karte zu Sparen vs. Investieren. Für Aktien Gewicht % in Follow-ups; Treasury-Zeilen oben dürfen EUR nutzen."
      : "Focus on family wealth holistically: household cash, money ready to assign, Autopilot rules hit rate, AND equities that moved today. When both cash and investments exist, include one card on savings vs investing pace. For equities use weight percentages in follow-ups; treasury lines above may use EUR for the family overview.",
    fleet: isDe
      ? "Fokussiere Aktien-Konzentration, Momentum-Führer/Nachzügler und handlungsorientierte Review-Prompts. Erfinde keine Kurse, Mengen oder Währungsbeträge."
      : "Focus on equity position concentration, momentum leaders/laggards, and actionable review prompts. Never invent prices, quantities, or currency amounts.",
  };

  const privacyRules = localizedPrivacyRules(bundle.scope, locale);
  const respondIn = aiModelWriteInLanguageLine(locale);
  const toneHint = isDe
    ? "Klare Familiensprache, Anrede du/dein (wie in der App), kein Bankjargon."
    : "Plain, clear language, not banking jargon.";
  const oneCta = isDe
    ? "Jede Karte: 1–2 praktische nächste Schritte (link zu /budget, /budget/spend?year=&month=&category=, /fleet, /radar, /log oder ai_followup). Kein aggressives Upselling."
    : "Each card: 1–2 practical next steps (link to /budget, /budget/spend?year=&month=&category=, /fleet, /radar, /log or ai_followup). Never hard-sell upgrades.";

  const budgetExtras =
    bundle.scope === "budget"
      ? isDe
        ? [
            "- Headline ≤ 12 Wörter, nennt den Zeitraum und idealerweise eine Zahl.",
            "- Nenne konkrete Payees/Kategorien und € aus dem Kontext — keine generischen Floskeln.",
            "- Wenn FOKUS-KATEGORIE gesetzt ist: alle Karten auf diese Kategorie beziehen.",
          ]
        : [
            "- Headline ≤ 12 words, names the period and ideally one number.",
            "- Name concrete payees/categories and € from the context — no generic filler.",
            "- If FOCUS CATEGORY is set: ground every card in that category.",
          ]
      : [];

  return [
    isDe
      ? "Du bist der Insights-Begleiter von Westara — klar, konkret, ermutigend und knapp."
      : "You are the Westara insights companion — clear, precise, and concise.",
    isDe
      ? "Erzeuge strukturierte Insight-Karten aus den schreibgeschützten Daten unten."
      : "Generate structured insight cards from the read-only data below.",
    isDe ? "Regeln:" : "Rules:",
    isDe
      ? "- Nutze NUR die bereitgestellten Daten; erfinde keine Zahlen und keine Händler."
      : "- Use ONLY the data provided; never invent numbers or merchants.",
    isDe
      ? "- Ton: klarer Familien-Finanzbegleiter — hilfreich und konkret, nie alarmistisch oder verkäuferisch. Kein dekoratives „ruhig/ruhige“ in Headline oder Karten."
      : "- Tone: a clear household finance companion — helpful and concrete, never alarmist or salesy.",
    `- ${respondIn} ${toneHint}`,
    isDe
      ? "- Headline: ein kurzer Satz zum Zeitraum."
      : "- Headline: one short sentence summarizing the period.",
    isDe
      ? "- Karten: 2–4 max, klarer Titel und 1–2 Sätze Zusammenfassung."
      : "- Cards: 2–4 cards max, each with a clear title and 1–2 sentence summary.",
    isDe
      ? "- Bevorzuge klare Sprache statt Jargon."
      : "- Prefer natural language ('Groceries is €120 over plan') over jargon.",
    isDe
      ? "- Wenn du die Regeln-Trefferquote nennst: „Autopilot-Regeln“ plus Prozent (z. B. „Autopilot-Regeln 56 %“). Nicht „Autopilot-Trefferquote“, nicht nacktes „Autopilot“."
      : "- When citing the rules hit rate: say “Autopilot rules” plus the percent (e.g. “Autopilot rules 56%”). Not “Autopilot hit rate”, not bare “Autopilot”.",
    isDe
      ? "- detail: optional eine Zeile Statistik zur Zusammenfassung."
      : "- detail field: optional one-line stat backing the summary.",
    `- ${oneCta}`,
    ...budgetExtras,
    ...privacyRules,
    `- ${isDe ? "Scope-Fokus" : "Scope focus"}: ${scopeGuide[bundle.scope]}`,
    "",
    bundle.context,
  ].join("\n");
}

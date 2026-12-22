import "server-only";

import type {
  AiChatContextMode,
  AiChatContextRequest,
} from "@/lib/captain/ai/ai-chat-context-shared";
import { AI_CHAT_DEFAULT_MODE } from "@/lib/captain/ai/ai-chat-context-shared";
import {
  type AiEquityLabels,
  buildAiEquitySnapshotContext,
  EN_AI_EQUITY_LABELS,
} from "@/lib/captain/ai/ai-equity-context-shared";
import { buildBudgetMonthContextBlock } from "@/lib/captain/ai/ai-scoped-budget-context";
import { getBridgeBarStats, getBridgePageData } from "@/lib/captain/bridge";
import { formatCashTreasuryLabel } from "@/lib/captain/bridge/treasury-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import {
  filterBudgetByYearMonth,
  periodLabel,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { getFleetRows } from "@/lib/captain/fleet";
import { applyCachedPricesToUserHoldings } from "@/lib/captain/pricing/price-service";
import { getCaptainProfile } from "@/lib/captain/profile";
import type { CaptainLocale } from "@/lib/i18n/config";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

type ChatMessages = {
  systemIntro?: string;
  rulesLabel?: string;
  neverClaim?: string;
  beConcise?: string;
  ifMissing?: string;
  respondInLanguage?: string;
  oneNextStep?: string;
  contextFocusLabel?: string;
  headings?: Record<string, string>;
  contextLabels?: Record<string, string>;
  equityLabels?: Partial<AiEquityLabels>;
  modeGuide?: Record<string, string>;
  privacyRules?: {
    budgetOrHousehold?: string[];
    equities?: string[];
    bridge?: string[];
  };
};

function equityLabelsFor(locale: CaptainLocale): AiEquityLabels {
  const msgs = getAiChatMessages(locale);
  return { ...EN_AI_EQUITY_LABELS, ...(msgs.equityLabels ?? {}) };
}

function getAiChatMessages(locale: CaptainLocale): ChatMessages {
  const root = (locale === "de" ? deMessages : enMessages) as {
    aiChat?: ChatMessages;
  };
  return root.aiChat ?? (enMessages as { aiChat?: ChatMessages }).aiChat ?? {};
}

function getPrivacyRules(
  locale: CaptainLocale,
  mode: AiChatContextMode,
): string[] {
  const msgs = getAiChatMessages(locale);
  if (mode === "bridge") {
    return (
      msgs.privacyRules?.bridge ?? [
        "Use treasury and household EUR figures from the family overview when discussing cash, savings, and plan vs actual.",
        "For individual equity positions use weight percentages only — never invent quantities or account names.",
        "Never invent currency amounts not present in the context below.",
      ]
    );
  }
  if (mode === "equities") {
    return (
      msgs.privacyRules?.equities ?? [
        "Use ONLY equity/ETF weight percentages and momentum from the snapshot below.",
        "Never invent prices, quantities, AUM, cash, or BTC amounts.",
      ]
    );
  }
  return (
    msgs.privacyRules?.budgetOrHousehold ?? [
      "Use ONLY the household data below for EUR figures.",
      "Never invent categories, amounts, or account names.",
    ]
  );
}

function tChat(
  locale: CaptainLocale,
  path: string,
  vars?: Record<string, string>,
): string {
  const msgs = getAiChatMessages(locale);
  const parts = path.split(".");
  let cur: unknown = msgs;
  for (const p of parts) {
    if (cur && typeof cur === "object") {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      cur = undefined;
    }
    if (cur == null) return path;
  }
  let val = typeof cur === "string" ? cur : path;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      val = val.replace(new RegExp(`\\{${k}\\}`, "g"), v);
    }
  }
  return val;
}

export type AiChatContextBundle = {
  mode: AiChatContextMode;
  periodLabel: string | null;
  context: string;
};

function resolvePeriod(
  year: number | undefined,
  month: number | undefined,
): { year: number; month: number } {
  const now = new Date();
  return {
    year: year ?? now.getFullYear(),
    month: month ?? now.getMonth() + 1,
  };
}

async function buildHouseholdEnvelopeBlock(
  userId: string,
  year: number,
  month: number,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
  currency: string,
): Promise<string> {
  const rows = await getBudgetRows(userId);
  const monthRows = filterBudgetByYearMonth(rows, year, month);
  const cashFlow = summarizeMonthCashFlow(monthRows);
  const bar = await getBridgeBarStats(userId);
  const envelope = computeBudgetEnvelopeSnapshot(
    bar.hasData ? bar.treasury.cashValue : 0,
    rows,
    year,
    month,
  );

  const h = tChat(locale, "headings.householdEnvelope");
  const lbl = (key: string) => tChat(locale, `contextLabels.${key}`);
  const money = (value: number) => formatMoney(value, currency, true);
  return [
    `${h}`,
    `- ${lbl("period")}: ${periodLabel(year, month)}`,
    `- ${lbl("netCashFlowMonth")}: ${money(cashFlow.netActual)} (${lbl("planned")} ${money(cashFlow.netPlanned)})`,
    `- ${lbl("cashOnHand")}: ${bar.hasData ? money(bar.treasury.cashValue) : "—"}`,
    `- ${lbl("readyToAssign")}: ${money(envelope.available)} (${lbl("assigned")} ${money(envelope.assigned)})`,
    envelope.overspent.length
      ? `- ${lbl("overspentEnvelopes")}: ${envelope.overspent.map((o) => o.category).join(", ")}`
      : `- ${lbl("overspentEnvelopes")}: ${lbl("overspentNone")}`,
  ].join("\n");
}

export async function buildAiChatContext(
  userId: string,
  request?: AiChatContextRequest | null,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<AiChatContextBundle> {
  const mode = request?.mode ?? AI_CHAT_DEFAULT_MODE;
  const { year, month } = resolvePeriod(request?.year, request?.month);
  const per = periodLabel(year, month);
  const profile = await getCaptainProfile(userId);
  const currency = profile.baseCurrency;
  const money = (value: number) => formatMoney(value, currency, true);

  if (mode === "equities") {
    await applyCachedPricesToUserHoldings(userId);
    const rows = await getFleetRows(userId);
    const context = buildAiEquitySnapshotContext(rows, {
      heading: tChat(locale, "headings.equitiesSnapshot"),
      maxPositions: 12,
      includeMovers: true,
      maxMovers: 4,
      labels: equityLabelsFor(locale),
    });
    return { mode, periodLabel: per, context };
  }

  if (mode === "household") {
    const context = await buildHouseholdEnvelopeBlock(
      userId,
      year,
      month,
      locale,
      currency,
    );
    return { mode, periodLabel: per, context };
  }

  if (mode === "contracts") {
    const { buildContractsAskSystemBlock } = await import(
      "@/lib/captain/contracts/contracts-ask"
    );
    const context = await buildContractsAskSystemBlock(
      userId,
      { kind: "me" },
      year,
      month,
    );
    if (!context) {
      return { mode: "budget", periodLabel: per, context: "" };
    }
    return { mode, periodLabel: per, context };
  }

  if (mode === "budget") {
    const rows = await getBudgetRows(userId);
    const budgetBlock = buildBudgetMonthContextBlock(rows, year, month, {
      categoryLimit: 8,
      trendMonths: 3,
      heading: tChat(locale, "headings.householdBudget", { period: per }),
      currency,
    });
    const envelopeBlock = await buildHouseholdEnvelopeBlock(
      userId,
      year,
      month,
      locale,
      currency,
    );
    return {
      mode,
      periodLabel: per,
      context: [budgetBlock, "", envelopeBlock].join("\n"),
    };
  }

  const [bridge, rows, bar] = await Promise.all([
    getBridgePageData(userId),
    getBudgetRows(userId),
    getBridgeBarStats(userId),
  ]);
  await applyCachedPricesToUserHoldings(userId);
  const fleetRows = await getFleetRows(userId);

  const tFam = tChat(locale, "headings.familyTreasury");
  const tFamEmpty = tChat(locale, "headings.familyTreasuryEmpty");
  const tNoPort = tChat(locale, "headings.noPortfolio");
  const lbl = (key: string, vars?: Record<string, string>) =>
    tChat(locale, `contextLabels.${key}`, vars);
  const treasuryLines = bridge.hasFleetData
    ? [
        `${tFam}`,
        `- ${locale === "de" ? "Tageswert (Bargeld, Aktien und Bitcoin zu heutigen Kursen)" : "Today's prices (cash, stocks, and Bitcoin)"}: ${money(bridge.marketAum)}`,
        ...(bridge.dayChangePct != null
          ? [`- ${lbl("dayChange")}: ${bridge.dayChangePct.toFixed(2)}%`]
          : []),
        `- ${formatCashTreasuryLabel(bridge.treasury.cashCurrencies, lbl("cash"))}: ${money(bridge.treasury.cashValue)} (${bridge.treasury.cashPct.toFixed(1)}%)`,
        `- ${lbl("equities")}: ${money(bridge.treasury.equitiesValue)} (${bridge.treasury.equitiesPct.toFixed(1)}%)`,
        `- ${lbl("btc")}: ${money(bridge.treasury.btcValue)} (${bridge.btcWeightPct.toFixed(1)}%)`,
      ]
    : [`${tFamEmpty}`, `- ${tNoPort}`];

  const monthRows = filterBudgetByYearMonth(rows, year, month);
  const cashFlow = summarizeMonthCashFlow(monthRows);
  const envelope = computeBudgetEnvelopeSnapshot(
    bar.hasData ? bar.treasury.cashValue : 0,
    rows,
    year,
    month,
  );

  const context = [
    tChat(locale, "headings.overviewIntro"),
    "",
    ...treasuryLines,
    "",
    `- ${lbl("householdNetCashFlow", { period: per })}: ${money(cashFlow.netActual)}`,
    `- ${lbl("readyToAssign")}: ${money(envelope.available)}`,
    envelope.overspent.length
      ? `- ${lbl("overspentEnvelopes")}: ${envelope.overspent.map((o) => o.category).join(", ")}`
      : null,
    "",
    buildAiEquitySnapshotContext(fleetRows, {
      heading: tChat(locale, "headings.equitiesOverview"),
      maxPositions: 6,
      includeMovers: true,
      maxMovers: 3,
      labels: equityLabelsFor(locale),
    }),
  ]
    .filter(Boolean)
    .join("\n");

  return { mode: "bridge", periodLabel: per, context };
}

export function buildAiChatSystemPrompt(
  bundle: AiChatContextBundle,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): string {
  const msgs = getAiChatMessages(locale);
  const guide = msgs.modeGuide?.[bundle.mode] ?? "";
  const intro = tChat(locale, "systemIntro");
  const rules = tChat(locale, "rulesLabel");
  const neverClaim = tChat(locale, "neverClaim");
  const beConcise = tChat(locale, "beConcise");
  const ifMissing = tChat(locale, "ifMissing");
  const respondInLanguage = tChat(locale, "respondInLanguage");
  const oneNextStep = tChat(locale, "oneNextStep");
  const contextFocusLabel = tChat(locale, "contextFocusLabel");
  const privacyRules = getPrivacyRules(locale, bundle.mode);

  return [
    intro,
    `${rules}`,
    ...privacyRules.map((rule) => `- ${rule}`),
    `- ${neverClaim}`,
    `- ${beConcise}`,
    `- ${ifMissing}`,
    `- ${respondInLanguage}`,
    `- ${oneNextStep}`,
    `- ${contextFocusLabel} ${guide}`,
    "",
    bundle.context,
  ].join("\n");
}

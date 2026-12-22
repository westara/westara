/** Detect thin Ask replies and build deterministic Explain fallbacks. */

import { ASK_NUMBER_RE } from "@/lib/captain/ai/ai-answer-markdown-shared";
import type { ExplainKpiToolOutput } from "@/lib/captain/ai/ai-tools-shared";
import type { ExplainKpiPartId } from "@/lib/captain/ai/explain-kpi-shared";
import type { ExplainMyNumbersTopic } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import {
  formatFamilyWealthMessage,
  loadFamilyWealthCopy,
} from "@/lib/captain/core/family-wealth-copy-loader";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
  formatMonthYear,
  formatPctPoints,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

const WORD_RE = /\S+/gu;

function hasSentenceLikeShape(text: string): boolean {
  if (/[.!?…]\s*\S/u.test(text)) return true;
  return /[—–-]\s*\S{2,}/u.test(text);
}

export function isLowQualityAskAnswer(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/^`[^`]+`$/u.test(trimmed)) return true;
  const words = trimmed.match(WORD_RE) ?? [];
  const hasNumberToken = ASK_NUMBER_RE.test(trimmed);
  ASK_NUMBER_RE.lastIndex = 0;
  if (words.length < 5 && !hasSentenceLikeShape(trimmed) && !hasNumberToken) {
    return true;
  }
  const withoutMd = trimmed
    .replace(/\*\*/gu, "")
    .replace(/^[-*+]\s+/gmu, "")
    .trim();
  if (/^[\d\s.,+%€$£\-−+]+$/u.test(withoutMd)) return true;
  return false;
}

const ASK_FORMAT_RETRY_NUDGE: Record<CaptainLocale, string> = {
  de: 'Halte dich am Antwortformat: Management-Kurzfassung mit **Kernzahl und Bedeutung**, dann Abschnitte **Kennzahlen** / **Treiber** / **Einordnung** mit Markdown-"- "-Listen. Kein Code, keine •, ~90 Wörter.',
  en: 'Follow the answer format: management summary with **key figure and meaning**, then **Key figures** / **Drivers** / **Context** sections with markdown "- " lists. No code, no • bullets, ~90 words.',
  es: 'Siga el formato: resumen con **cifra clave y significado**, luego **Cifras clave** / **Impulsores** / **Contexto** con listas "- ". Sin código ni •, ~90 palabras.',
  fr: 'Respectez le format : synthèse avec **chiffre clé et sens**, puis **Chiffres clés** / **Moteurs** / **Mise en perspective** en listes "- ". Pas de code ni •, ~90 mots.',
  it: 'Segua il formato: sintesi con **cifra chiave e significato**, poi **Indicatori** / **Fattori** / **Inquadramento** con elenchi "- ". Niente codice né •, ~90 parole.',
  nl: 'Volg het antwoordformaat: managementsamenvatting met **kerngetal en betekenis**, daarna **Kerncijfers** / **Drivers** / **Duiding** met "- "-lijsten. Geen code of •, ~90 woorden.',
  pt: 'Siga o formato: resumo com **número-chave e significado**, depois **Indicadores** / **Fatores** / **Enquadramento** com listas "- ". Sem código nem •, ~90 palavras.',
  pl: 'Trzymaj się formatu: skrót z **liczbą kluczową i znaczeniem**, potem **Wskaźniki** / **Czynniki** / **Kontekst** z listami "- ". Bez kodu i •, ~90 słów.',
  da: 'Følg svarformatet: resume med **nøgletal og betydning**, derefter **Nøgletal** / **Drivere** / **Indplacering** med "- "-lister. Ingen kode eller •, ~90 ord.',
  el: 'Ακολουθήστε τη μορφή: σύνοψη με **βασικό αριθμό και σημασία**, μετά **Δείκτες** / **Παράγοντες** / **Ερμηνεία** με λίστες "- ". Χωρίς κώδικα ή •, ~90 λέξεις.',
  ru: 'Соблюдайте формат: сводка с **ключевой цифрой и смыслом**, затем **Показатели** / **Факторы** / **Контекст** со списками "- ". Без кода и •, ~90 слов.',
};

export function askAnswerFormatRetryNudge(locale: CaptainLocale): string {
  return ASK_FORMAT_RETRY_NUDGE[locale];
}

function applyAiChatTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(
    /\{(\w+)\}/g,
    (_, key: string) => vars[key] ?? `{${key}}`,
  );
}

const PART_LABEL_KEY: Record<ExplainKpiPartId, keyof FamilyWealthCopy> = {
  investment: "explainSheetPartInvestment",
  income: "explainSheetPartIncome",
  expense: "explainSheetPartExpense",
  valuta: "explainSheetPartValuta",
  coverage: "explainSheetPartCoverage",
  residual: "explainSheetPartResidualCash",
  available: "explainSheetPartAvailable",
  cashOnHand: "explainSheetPartCashOnHand",
  assigned: "explainSheetPartAssigned",
  dayChange: "explainSheetPartDayChange",
  dayChangePct: "explainSheetPartDayChangePct",
  totalAum: "explainSheetPartTotalAum",
  positions: "explainSheetPartPositions",
  uncleared: "explainSheetPartUncleared",
  matches: "explainSheetPartMatches",
  variance: "explainSheetPartVariance",
  planned: "explainSheetPartPlanned",
  count: "explainSheetPartCount",
  consumption: "explainSheetPartConsumption",
  burn: "explainSheetPartBurn",
  savingsRate: "explainSheetPartSavingsRate",
  runwayMonths: "explainSheetPartRunwayMonths",
  gravityPct: "explainSheetPartGravityPct",
  unsettledCash: "explainSheetPartUnsettledCash",
};

const PERCENT_PART_IDS = new Set<ExplainKpiPartId>([
  "savingsRate",
  "gravityPct",
  "dayChangePct",
]);

const COUNT_PART_IDS = new Set<ExplainKpiPartId>([
  "positions",
  "count",
  "uncleared",
  "matches",
]);

/** Balances and totals — never show a leading + (only deltas are signed). */
const LEVEL_MONEY_PART_IDS = new Set<ExplainKpiPartId>([
  "totalAum",
  "cashOnHand",
  "assigned",
  "available",
  "planned",
  "income",
  "consumption",
  "expense",
  "burn",
]);

const TOPIC_TITLE_KEY: Record<ExplainMyNumbersTopic, keyof FamilyWealthCopy> = {
  "savings-rate": "explainSheetPartSavingsRate",
  "cash-runway": "explainSheetPartRunwayMonths",
  "category-gravity": "explainSheetPartGravityPct",
  "month-wealth-change": "explainSheetCitationMonthWealth",
  "ready-to-assign": "explainSheetPartAvailable",
  "household-kpi": "explainSheetCitationHouseholdKpi",
  "total-aum": "explainSheetPartTotalAum",
  "day-change": "explainSheetPartDayChange",
  "reconcile-status": "explainSheetCitationReconcile",
  "forecast-drift": "explainSheetCitationForecastDrift",
  "autopilot-apply": "explainSheetCitationRules",
};

function parsePeriodCitation(
  output: ExplainKpiToolOutput,
): { year: number; month: number } | null {
  const period = output.citations.find((c) => c.kind === "period")?.id;
  if (!period) return null;
  const match = /^(\d{4})-(\d{2})$/u.exec(period);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  return { year, month };
}

function driverCitationLabel(output: ExplainKpiToolOutput): string | null {
  const driver = output.citations.find((c) => c.kind === "driver")?.id?.trim();
  return driver && driver.length > 0 ? driver : null;
}

function isExplainTopic(label: string): label is ExplainMyNumbersTopic {
  return label in TOPIC_TITLE_KEY;
}

function resolveTopicLabel(
  topic: ExplainMyNumbersTopic,
  output: ExplainKpiToolOutput,
  copy: FamilyWealthCopy,
  formatLocale: string,
): string {
  if (topic === "month-wealth-change") {
    const period = parsePeriodCitation(output);
    if (period) {
      return formatFamilyWealthMessage(
        copy.explainMonthWealthChangePeriodLabel,
        {
          period: formatMonthYear(period.year, period.month, formatLocale),
        },
      );
    }
  }
  if (topic === "category-gravity") {
    const driver = driverCitationLabel(output);
    if (driver) return driver;
  }
  return copy[TOPIC_TITLE_KEY[topic]];
}

function resolveTopicShortLabel(
  topic: ExplainMyNumbersTopic,
  copy: FamilyWealthCopy,
): string {
  return copy[TOPIC_TITLE_KEY[topic]];
}

function partLabelForFallback(
  partId: ExplainKpiPartId,
  copy: FamilyWealthCopy,
): string {
  if (partId === "consumption") {
    return copy.explainSheetPartExpense;
  }
  return copy[PART_LABEL_KEY[partId]] ?? partId;
}

function formatPctValue(value: number, formatLocale: string): string {
  const digits = Number.isInteger(value) ? 0 : 1;
  return `${formatPctPoints(value, formatLocale, digits)} %`;
}

function formatMonthsValue(
  months: number,
  copy: FamilyWealthCopy,
  formatLocale: string,
): string {
  const digits = Number.isInteger(months) ? 0 : 1;
  const formatted = formatPctPoints(months, formatLocale, digits);
  return `${formatted} ${copy.explainAskPrefillRunwayUnit}`;
}

function formatHeadlineValue(
  topic: ExplainMyNumbersTopic,
  output: ExplainKpiToolOutput,
  formatLocale: string,
  currency: string,
  copy: FamilyWealthCopy,
): string {
  if (topic === "reconcile-status") {
    if (output.parts.length > 0) {
      return copy.explainSheetCitationReconcile;
    }
    return copy.reconcileAllClear;
  }
  const raw = output.value;
  if (raw == null || raw === "") {
    return copy.explainSheetEmpty;
  }
  if (typeof raw === "string") {
    return raw.trim() || copy.explainSheetEmpty;
  }
  switch (topic) {
    case "savings-rate":
    case "category-gravity":
      return formatPctValue(raw, formatLocale);
    case "cash-runway":
      return formatMonthsValue(raw, copy, formatLocale);
    case "month-wealth-change":
    case "day-change":
    case "forecast-drift":
      return formatSignedMoney(raw, currency, formatLocale);
    case "ready-to-assign":
    case "total-aum":
      return formatMoney(raw, currency, true, formatLocale);
    case "autopilot-apply":
      return String(Math.round(raw));
    default:
      return formatMoney(raw, currency, true, formatLocale);
  }
}

function formatPartAmount(
  partId: ExplainKpiPartId,
  amount: number,
  formatLocale: string,
  currency: string,
  copy: FamilyWealthCopy,
): string {
  if (PERCENT_PART_IDS.has(partId)) {
    return formatPctValue(amount, formatLocale);
  }
  if (partId === "runwayMonths") {
    return formatMonthsValue(amount, copy, formatLocale);
  }
  if (COUNT_PART_IDS.has(partId)) {
    return String(Math.round(amount));
  }
  if (LEVEL_MONEY_PART_IDS.has(partId)) {
    return formatMoney(amount, currency, true, formatLocale);
  }
  return formatSignedMoney(amount, currency, formatLocale);
}

export type ExplainKpiFallbackOptions = {
  formatLocale?: string;
  currency?: string;
  copy?: FamilyWealthCopy;
};

export function buildExplainKpiFallbackAnswer(
  locale: CaptainLocale,
  output: ExplainKpiToolOutput,
  options: ExplainKpiFallbackOptions = {},
): string {
  const formatLocale =
    options.formatLocale ??
    formatLocaleForUiLocale(locale) ??
    DEFAULT_FORMAT_LOCALE;
  const currency = options.currency ?? DEFAULT_PORTFOLIO_BASE;
  const copy =
    options.copy ??
    loadFamilyWealthCopy(productMessagesForLocale(locale).familyWealth);
  const aiChat = productMessagesForLocale(locale).aiChat;

  const topic = isExplainTopic(output.label) ? output.label : "household-kpi";
  const topicLabel = resolveTopicLabel(topic, output, copy, formatLocale);
  const valueStr = formatHeadlineValue(
    topic,
    output,
    formatLocale,
    currency,
    copy,
  );

  const valueEmpty =
    output.value == null ||
    output.value === "" ||
    (typeof output.value === "string" && !output.value.trim());
  const headlineTopic =
    topic === "reconcile-status" || topic === "household-kpi" || valueEmpty
      ? valueStr
      : topic === "cash-runway"
        ? valueStr
        : topic === "month-wealth-change" || topic === "category-gravity"
          ? `${valueStr} ${topicLabel}`.trim()
          : `${valueStr} ${resolveTopicShortLabel(topic, copy)}`.trim();

  const metricLines = output.parts
    .slice(0, 3)
    .map((part) => {
      const label = partLabelForFallback(part.id, copy);
      const amount = formatPartAmount(
        part.id,
        part.amount,
        formatLocale,
        currency,
        copy,
      );
      return `- ${label}: ${amount}`;
    })
    .join("\n");

  const leadLine = applyAiChatTemplate(aiChat.askExplainFallbackLead, {
    headline: headlineTopic,
    meaning: aiChat.askExplainFallbackMeaning,
  });

  const blocks = [leadLine];
  if (metricLines) {
    blocks.push(
      "",
      `**${aiChat.askExplainFallbackSectionMetrics}**`,
      metricLines,
    );
  }
  if (topic === "category-gravity") {
    blocks.push(
      "",
      `**${aiChat.askExplainFallbackSectionDrivers}**`,
      `- ${topicLabel}: ${valueStr}`,
    );
  }
  blocks.push(
    "",
    `**${aiChat.askExplainFallbackSectionContext}**`,
    `- ${aiChat.askExplainFallbackCompare}`,
  );
  return blocks.join("\n");
}
